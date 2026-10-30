import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { EquipeDetalhe } from './EquipeDetalhe'
import { getOperator } from '../../features/team/api/team-api'
import type { TeamMember } from '../../features/team/types/team.types'
import { httpError } from '../../lib/errors/factory'

vi.mock('../../features/auth/context/use-auth', () => ({
  useAuth: () => ({ user: { establishmentId: 'est-1' } }),
}))
vi.mock('../../features/team/api/team-api', () => ({
  getOperator: vi.fn(),
  updateOperator: vi.fn(),
}))
vi.mock('../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const member = (extra: Partial<TeamMember> = {}): TeamMember => ({
  id: 'u1',
  name: 'Ana Lima',
  login: 'ana@loja.com',
  email: 'ana@loja.com',
  pendingEmail: null,
  emailVerified: true,
  phone: '+5511987654321',
  profile: { name: 'PARTNER_OPERATOR', label: 'Operador' },
  active: true,
  appAccessEnabled: true,
  ...extra,
})

function renderPage(path = '/parceiro/equipe/u1') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/parceiro/equipe/:id" element={<EquipeDetalhe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getOperator).mockResolvedValue(member())
})

describe('EquipeDetalhe (PP-729)', () => {
  it('carrega por GET por id, sem depender do objeto da lista', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { name: 'Ana Lima' })).toBeInTheDocument()
    expect(getOperator).toHaveBeenCalledWith('est-1', 'u1')
    const data = screen.getByRole('region', { name: 'Dados do operador' })
    expect(within(data).getByText('ana@loja.com')).toBeInTheDocument()
    expect(within(data).getByTestId('email-verified-badge')).toHaveTextContent('Validado')
    expect(within(data).getByText('(11) 98765-4321')).toBeInTheDocument()
    expect(within(data).getByText('Operador', { selector: 'dd' })).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Acesso ao aplicativo móvel' })).toBeInTheDocument()
  })

  it('mostra o e-mail pendente e os selos', async () => {
    vi.mocked(getOperator).mockResolvedValue(
      member({ pendingEmail: 'novo@loja.com', appAccessEnabled: false }),
    )
    renderPage()
    expect(await screen.findByTestId('pending-email-notice')).toHaveTextContent('novo@loja.com')
    expect(screen.getByText('Sem acesso ao aplicativo móvel')).toBeInTheDocument()
  })

  it('sem e-mail: "Sem e-mail" e o nome cai no fallback', async () => {
    vi.mocked(getOperator).mockResolvedValue(member({ name: null, email: null, phone: null }))
    renderPage()
    expect((await screen.findAllByText('Sem e-mail')).length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: 'Operador' })).toBeInTheDocument()
    expect(screen.getByText('Não informado')).toBeInTheDocument()
  })

  it('404: "Operador não encontrado" com link para a lista', async () => {
    vi.mocked(getOperator).mockRejectedValue(httpError('team.get', 404, { technicalMessage: 'nf' }))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Operador não encontrado.')
    expect(screen.getByRole('link', { name: 'Voltar para a equipe' })).toHaveAttribute(
      'href',
      '/parceiro/equipe',
    )
    expect(screen.queryByRole('switch')).not.toBeInTheDocument()
  })

  it('403 TARGET_NOT_OPERATOR tem mensagem própria, com "Tentar novamente"', async () => {
    vi.mocked(getOperator).mockRejectedValueOnce(
      httpError('team.get', 403, { technicalMessage: 'x', code: 'TARGET_NOT_OPERATOR' }),
    )
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Esta conta de usuário não é um operador do estabelecimento.',
    )
    expect(screen.getByRole('button', { name: 'Tentar novamente' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Voltar para a equipe' })).toBeInTheDocument()
  })

  it('PP-732: o botão do e-mail é "Trocar e-mail" com e-mail e "Cadastrar e-mail" sem', async () => {
    const { unmount } = renderPage()
    expect(await screen.findByRole('button', { name: 'Trocar e-mail' })).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Cancelar troca pendente' }),
    ).not.toBeInTheDocument()
    unmount()

    vi.mocked(getOperator).mockResolvedValue(member({ email: null }))
    renderPage()
    // Um no cartão de dados e o atalho do bloco de senha.
    expect(await screen.findAllByRole('button', { name: 'Cadastrar e-mail' })).toHaveLength(2)
  })

  it('PP-732: com troca pendente aparece "Cancelar troca pendente"', async () => {
    vi.mocked(getOperator).mockResolvedValue(member({ pendingEmail: 'novo@loja.com' }))
    renderPage()
    expect(
      await screen.findByRole('button', { name: 'Cancelar troca pendente' }),
    ).toBeInTheDocument()
  })

  it('PP-734: com e-mail, as duas ações de senha estão liberadas e abrem a confirmação', async () => {
    const user = userEvent.setup()
    renderPage()
    const require = await screen.findByRole('button', { name: 'Exigir nova senha' })
    const temporary = screen.getByRole('button', { name: 'Gerar senha temporária' })
    expect(require).toBeEnabled()
    expect(temporary).toBeEnabled()
    await user.click(require)
    expect(screen.getByRole('dialog')).toHaveTextContent('Exigir nova senha?')
  })

  it('conta inativa: "Gerar senha temporária" fica bloqueado (409 USER_INACTIVE) e "Exigir nova senha" não', async () => {
    vi.mocked(getOperator).mockResolvedValue(member({ active: false }))
    renderPage()
    const generate = await screen.findByRole('button', { name: 'Gerar senha temporária' })
    expect(generate).toBeDisabled()
    expect(generate).toHaveAttribute('title', 'Ative a conta antes de gerar uma senha temporária.')
    expect(screen.getByRole('button', { name: 'Exigir nova senha' })).toBeEnabled()
  })

  it('PP-734: sem e-mail as duas ações ficam bloqueadas, com orientação e atalho para o e-mail', async () => {
    vi.mocked(getOperator).mockResolvedValue(member({ email: null }))
    const user = userEvent.setup()
    renderPage()
    expect(
      await screen.findByText('Cadastre um e-mail de acesso antes de mexer na senha.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exigir nova senha' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Gerar senha temporária' })).toBeDisabled()

    const section = screen.getByRole('region', { name: 'Senha do operador' })
    await user.click(within(section).getByRole('button', { name: 'Cadastrar e-mail' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('Cadastrar e-mail')
  })
})
