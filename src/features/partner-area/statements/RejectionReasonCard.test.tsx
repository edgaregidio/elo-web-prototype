import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { NO_REJECTION_REASON, RejectionReasonCard } from './RejectionReasonCard'
import { STATEMENT_STATUSES, type StatementStatus } from '../../statements/types/statement.types'

const detail = (status: StatementStatus, reason?: string | null) => ({
  status,
  reason,
  statusChangedAt: '2026-11-02T13:30:00.000Z',
})

describe('RejectionReasonCard', () => {
  it('em REJECTED mostra o motivo da GAV e a data da recusa', () => {
    render(<RejectionReasonCard detail={detail('REJECTED', 'NF com CNPJ errado')} />)
    expect(screen.getByText('Motivo da recusa')).toBeInTheDocument()
    expect(screen.getByText('NF com CNPJ errado')).toBeInTheDocument()
    expect(screen.getByText(/Recusado em 02\/11\/2026/)).toBeInTheDocument()
  })

  it.each([undefined, null, '   '])('reason %j mostra o aviso sem esconder o bloco', (reason) => {
    render(<RejectionReasonCard detail={detail('REJECTED', reason)} />)
    expect(screen.getByText('Motivo da recusa')).toBeInTheDocument()
    expect(screen.getByText(NO_REJECTION_REASON)).toBeInTheDocument()
  })

  it('usa rejectionReason quando reason não vem', () => {
    render(
      <RejectionReasonCard
        detail={{ ...detail('REJECTED'), rejectionReason: 'Valor divergente' }}
      />,
    )
    expect(screen.getByText('Valor divergente')).toBeInTheDocument()
  })

  it('exibe um motivo de 1000 caracteres inteiro, sem truncar', () => {
    const long = 'a'.repeat(1000)
    render(<RejectionReasonCard detail={detail('REJECTED', long)} />)
    expect(screen.getByText(long).textContent).toHaveLength(1000)
  })

  it.each(STATEMENT_STATUSES.filter((s) => s !== 'REJECTED'))(
    'em %s nada do bloco aparece',
    (status) => {
      const { container } = render(<RejectionReasonCard detail={detail(status, 'sobrou')} />)
      expect(container).toBeEmptyDOMElement()
    },
  )
})
