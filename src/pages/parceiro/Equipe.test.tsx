import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Equipe } from './Equipe'
import { listTeam } from '../../features/team/api/team-api'
import type { TeamMember } from '../../features/team/types/team.types'

const session = vi.hoisted(() => ({ user: { establishmentId: 'est-1' as string | null } }))
vi.mock('../../features/auth/context/use-auth', () => ({
  useAuth: () => ({ user: session.user }),
}))
vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({ can: () => true, isPermissionsCatalogLoading: false }),
}))
vi.mock('../../features/team/api/team-api', () => ({ listTeam: vi.fn() }))

const member = (n: number, extra: Partial<TeamMember> = {}): TeamMember => ({
  id: `u${n}`,
  name: `Operador ${n}`,
  login: `op${n}@loja.com`,
  email: `op${n}@loja.com`,
  phone: null,
  profile: { name: 'PARTNER_OPERATOR', label: 'Operador' },
  active: true,
  appAccessEnabled: true,
  ...extra,
})

function renderPage(path = '/parceiro/equipe') {
  sessionStorage.clear()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Equipe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

const lastParams = () => vi.mocked(listTeam).mock.calls.at(-1)![1]

beforeEach(() => {
  vi.resetAllMocks()
  session.user = { establishmentId: 'est-1' }
  vi.mocked(listTeam).mockResolvedValue({
    items: [member(1), member(2, { active: false })],
    total: 2,
    limit: 10,
    offset: 0,
  })
})
afterEach(() => vi.useRealTimers())

describe('Equipe (PP-646)', () => {
  it('sem estabelecimento na sessão não fica em "Carregando": avisa e não chama a API', async () => {
    session.user = { establishmentId: null }
    renderPage()
    expect(
      await screen.findByText('Sua conta não está vinculada a um estabelecimento.'),
    ).toBeInTheDocument()
    expect(listTeam).not.toHaveBeenCalled()
  })

  it('lista os operadores do estabelecimento com selos e o botão "Novo operador"', async () => {
    renderPage()
    expect(await screen.findByText('Operador 1')).toBeInTheDocument()
    expect(listTeam).toHaveBeenCalledWith('est-1', { limit: 10, offset: 0 })
    expect(screen.getByText('Inativo')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Novo operador/ })).toHaveAttribute(
      'href',
      '/parceiro/equipe/novo',
    )
    expect(screen.getByRole('link', { name: /Operador 1/ })).toHaveAttribute(
      'href',
      '/parceiro/equipe/u1',
    )
  })

  it('busca vai como search, só depois de 300 ms', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    renderPage()
    await screen.findByText('Operador 1')
    vi.mocked(listTeam).mockClear()

    await user.type(screen.getByPlaceholderText('Buscar por nome ou e-mail'), 'ana')
    vi.advanceTimersByTime(299)
    expect(listTeam).not.toHaveBeenCalled()
    vi.advanceTimersByTime(2)
    await waitFor(() => expect(lastParams()).toMatchObject({ search: 'ana', offset: 0 }))
  })

  it('o filtro Situação vai como active=true/false', async () => {
    const user = userEvent.setup()
    renderPage('/parceiro/equipe?active=false')
    await screen.findByText('Operador 1')
    expect(lastParams()).toMatchObject({ active: false })
    await user.click(screen.getByRole('button', { name: /Filtros/ }))
    expect(screen.getAllByText('Situação').length).toBeGreaterThan(0)
  })

  it('a página vem da URL (limit/offset)', async () => {
    vi.mocked(listTeam).mockResolvedValue({
      items: [member(11)],
      total: 25,
      limit: 10,
      offset: 10,
    })
    renderPage('/parceiro/equipe?page=2')
    await screen.findByText('Operador 11')
    expect(lastParams()).toMatchObject({ limit: 10, offset: 10 })
  })

  it('vazio sem filtro: "Nenhum operador cadastrado."', async () => {
    vi.mocked(listTeam).mockResolvedValue({ items: [], total: 0, limit: 10, offset: 0 })
    renderPage()
    expect(await screen.findByText('Nenhum operador cadastrado.')).toBeInTheDocument()
  })

  it('vazio com filtro: "Nenhum operador encontrado."', async () => {
    vi.mocked(listTeam).mockResolvedValue({ items: [], total: 0, limit: 10, offset: 0 })
    renderPage('/parceiro/equipe?active=true')
    expect(await screen.findByText('Nenhum operador encontrado.')).toBeInTheDocument()
    expect(screen.queryByText('Nenhum operador cadastrado.')).not.toBeInTheDocument()
  })

  it('erro: "Tentar novamente" consulta de novo', async () => {
    vi.mocked(listTeam).mockRejectedValueOnce(new Error('falhou'))
    const user = userEvent.setup()
    renderPage()
    const retry = await screen.findByRole('button', { name: /Tentar novamente/ })
    await user.click(retry)
    expect(await screen.findByText('Operador 1')).toBeInTheDocument()
    expect(listTeam).toHaveBeenCalledTimes(2)
  })

  it('cada selo reflete o DTO na linha', async () => {
    vi.mocked(listTeam).mockResolvedValue({
      items: [
        member(1, { appAccessEnabled: false, pendingEmail: 'novo@loja.com', emailVerified: false }),
      ],
      total: 1,
      limit: 10,
      offset: 0,
    })
    renderPage()
    const row = (await screen.findByText('Operador 1')).closest('tr')!
    for (const label of [
      'Ativo',
      'Sem acesso ao aplicativo móvel',
      'E-mail pendente',
      'E-mail não validado',
    ]) {
      expect(within(row).getByText(label)).toBeInTheDocument()
    }
  })
})
