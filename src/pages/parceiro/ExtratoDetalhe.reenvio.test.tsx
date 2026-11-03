import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ExtratoDetalhe } from './ExtratoDetalhe'
import {
  attachStatementDocument,
  getStatementDetail,
  transitionStatement,
} from '../../features/statements/api/statements-api'
import { presignUpload, uploadFileToPresignedUrl } from '../../features/uploads/api/uploads-api'
import type { StatementDetail } from '../../features/statements/types/statement.types'

vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({ can: (p: string) => p === 'canAttachFilesToGav' }),
}))
vi.mock('../../features/auth/context/use-auth', () => ({
  useAuth: () => ({ user: { establishmentId: null } }),
}))
vi.mock('../../features/statements/api/statements-api', () => ({
  getStatementDetail: vi.fn(),
  attachStatementDocument: vi.fn(),
  transitionStatement: vi.fn(),
}))
vi.mock('../../features/uploads/api/uploads-api', () => ({
  presignUpload: vi.fn(),
  uploadFileToPresignedUrl: vi.fn(),
}))
vi.mock('../../components/@core/CustomToast', () => ({ notify: { success: vi.fn() } }))

const base = {
  id: 's1',
  period: '2026-10',
  consumedCount: 4,
  consumedTotalCents: 1000,
  exceptionsApprovedCount: 0,
  exceptionsTotalCents: 0,
  totalDueCents: 1000,
  statusChangedAt: '2026-11-02T13:30:00.000Z',
}
const rejected = {
  ...base,
  status: 'REJECTED',
  reason: 'CNPJ errado na nota',
  attachment: { key: 'old', status: 'PRESENT', url: 'https://storage.example/velha.pdf' },
} as StatementDetail
const resubmitted = {
  ...base,
  status: 'SUBMITTED',
  reason: null,
  attachment: { key: 'new', status: 'PRESENT', url: 'https://storage.example/nova.pdf' },
} as StatementDetail

describe('ExtratoDetalhe · reenvio após recusa (PP-576)', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    vi.mocked(getStatementDetail).mockResolvedValue(rejected)
    vi.mocked(presignUpload).mockResolvedValue({ key: 'new', url: 'https://s/u', expiresAt: 'x' })
    vi.mocked(uploadFileToPresignedUrl).mockResolvedValue(undefined)
    vi.mocked(attachStatementDocument).mockResolvedValue(rejected)
    vi.mocked(transitionStatement).mockResolvedValue(resubmitted)
  })

  it('o motivo e o anexo antigo ficam até concluir; depois vira Enviado, sem bloco de recusa e com o link novo', async () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
    render(
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={['/parceiro/extratos/s1']}>
          <Routes>
            <Route path="/parceiro/extratos/:id" element={<ExtratoDetalhe />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    expect(await screen.findByText('CNPJ errado na nota')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver nota fiscal enviada' })).toHaveAttribute(
      'href',
      'https://storage.example/velha.pdf',
    )

    fireEvent.change(screen.getByLabelText(/Arquivo da nota fiscal/), {
      target: { files: [new File([new Uint8Array(10)], 'nf.pdf', { type: 'application/pdf' })] },
    })
    // Antes da confirmação nada mudou: o motivo continua legível.
    fireEvent.click(screen.getByRole('button', { name: 'Corrigir e enviar' }))
    expect(screen.getByText('CNPJ errado na nota')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar envio' }))

    await waitFor(() => expect(screen.queryByText('Motivo da recusa')).not.toBeInTheDocument())
    expect(screen.getByText('Enviado')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ver nota fiscal enviada' })).toHaveAttribute(
      'href',
      'https://storage.example/nova.pdf',
    )
    expect(screen.queryByRole('button', { name: 'Corrigir e enviar' })).not.toBeInTheDocument()
  })
})
