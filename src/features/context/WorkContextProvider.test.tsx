import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { QueryClient, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notify } from '../../components/@core/CustomToast'
import { renderWithProviders } from '../../test/renderWithProviders'
import type { Membership, User } from '../auth/types/auth.types'
import { listCompanies, listCompanyUnits } from '../companies/api/companies-api'
import type { BusinessUnit, Company } from '../companies/types/company.types'
import { contextSupportFor, HOME_CONTEXT_REQUIREMENT } from './context-support'
import { useWorkContext } from './use-work-context'
import type { WorkContext } from './use-work-context'
import { WorkContextProvider } from './WorkContextProvider'
import { COMPANY_STORAGE_KEY } from './work-context-storage'

vi.mock('../companies/api/companies-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../companies/api/companies-api')>()
  return { ...actual, listCompanies: vi.fn(), listCompanyUnits: vi.fn() }
})

// Nenhuma tela filtra por sala até a PP-105 (`supports.unit` é sempre
// `false`), então a busca de salas só roda com o suporte ligado aqui.
const support = vi.hoisted(() => ({ unit: false }))
vi.mock('./context-support', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./context-support')>()
  return {
    ...actual,
    contextSupportFor: (...args: Parameters<typeof actual.contextSupportFor>) => {
      const real = actual.contextSupportFor(...args)
      return support.unit ? { ...real, unit: true } : real
    },
  }
})

vi.mock('../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const PAR: Membership = {
  company: { id: 'c-par', name: 'Pagana PAR' },
  allUnits: false,
  units: [
    { id: 'u-1', name: 'Sala Centro' },
    { id: 'u-2', name: 'Sala Norte' },
  ],
}
const SUL: Membership = {
  company: { id: 'c-sul', name: 'Pagana Sul' },
  allUnits: false,
  units: [{ id: 'u-9', name: 'Sala Sul' }],
}

/** Pagana sem vínculo, com a permissão que `GET /companies` exige. */
function paganaSemVinculo(overrides: Partial<User> = {}): User {
  return user({
    pagana: true,
    memberships: [],
    permissions: ['canViewCompanyStructure'],
    ...overrides,
  })
}

function user(overrides: Partial<User> = {}): User {
  return {
    id: 'u1',
    tenant: 'gav',
    establishmentId: null,
    permissions: [],
    pagana: false,
    memberships: [PAR],
    ...overrides,
  }
}

function company(id: string, name: string): Company {
  return { id, name } as Company
}

function unit(id: string, name: string): BusinessUnit {
  return { id, name, companyId: 'c-par' } as BusinessUnit
}

// O último contexto renderizado, para os testes chamarem os setters, e o
// histórico de (empresa, URL) de cada render, para flagrar estados de passagem.
let current: WorkContext
// O QueryClient do render, para os testes forçarem um refetch.
let client: QueryClient
let history: { company: string | null; search: string }[] = []

function Probe({
  onRender,
}: {
  onRender: (ctx: WorkContext, search: string, queryClient: QueryClient) => void
}) {
  const ctx = useWorkContext()
  const location = useLocation()
  const queryClient = useQueryClient()
  useEffect(
    () => onRender(ctx, location.search, queryClient),
    [ctx, location.search, queryClient, onRender],
  )
  return (
    <>
      <output data-testid="mode">{ctx.mode}</output>
      <output data-testid="company">{ctx.companyId ?? 'null'}</output>
      <output data-testid="companies">{ctx.companies.map((c) => c.id).join(',')}</output>
      <output data-testid="units">{ctx.units.map((u) => u.id).join(',')}</output>
      <output data-testid="unit-ids">{ctx.unitIds.join(',')}</output>
      <output data-testid="period">{ctx.period ?? 'null'}</output>
      <output data-testid="search">{location.search}</output>
    </>
  )
}

// Fica de pé (não é um `<Route>`) durante toda a navegação, como o resto da
// árvore do app de verdade: representa um link que NÃO preserva `?empresa`
// (breadcrumb, atalho da Início, um `navigate()` qualquer) — a lacuna do I2.
function NavigateAway() {
  const navigate = useNavigate()
  return (
    <>
      <button type="button" onClick={() => navigate('/outra-pagina')}>
        nav-sem-empresa
      </button>
      <button type="button" onClick={() => navigate(-1)}>
        voltar
      </button>
      <button type="button" onClick={() => navigate(1)}>
        avançar
      </button>
    </>
  )
}

function renderContext(u: User | null, route = '/') {
  return renderWithProviders(
    <WorkContextProvider>
      <Probe
        onRender={(ctx, search, queryClient) => {
          current = ctx
          client = queryClient
          history.push({ company: ctx.companyId, search })
        }}
      />
      <NavigateAway />
    </WorkContextProvider>,
    { user: u, initialEntries: [route] },
  )
}

const text = (id: string) => screen.getByTestId(id).textContent
const searchParams = () => new URLSearchParams(text('search') ?? '')

beforeEach(() => {
  support.unit = false
  history = []
  localStorage.clear()
  vi.mocked(listCompanies).mockReset()
  vi.mocked(listCompanyUnits).mockReset()
  vi.mocked(notify.warning).mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('WorkContextProvider: modo e empresa', () => {
  it('1 vínculo: modo fixed, com a empresa dele', () => {
    renderContext(user())

    expect(text('mode')).toBe('fixed')
    expect(text('company')).toBe('c-par')
    expect(text('companies')).toBe('c-par')
  })

  it('1 vínculo: resolve a empresa sem forçar ?empresa na URL (sem escolha, tela não suporta empresa)', async () => {
    renderContext(user())

    expect(text('company')).toBe('c-par')
    // Nenhuma tela filtra por empresa ainda (até a PP-105), e modo `fixed`
    // não tem seletor — nunca há uma escolha explícita para gravar.
    // Escrever `?empresa` em toda navegação custaria uma navegação extra
    // (e a janela de corrida com efeitos de filhos) por um parâmetro sem
    // nenhum efeito.
    await act(async () => {})
    expect(searchParams().get('empresa')).toBeNull()
  })

  it('2 vínculos, sem ?empresa e sem storage: choice, na primeira', () => {
    renderContext(user({ memberships: [PAR, SUL] }))

    expect(text('mode')).toBe('choice')
    expect(text('company')).toBe('c-par')
    expect(text('companies')).toBe('c-par,c-sul')
  })

  it('2 vínculos com ?empresa da segunda: fica na segunda', () => {
    renderContext(user({ memberships: [PAR, SUL] }), '/?empresa=c-sul')

    expect(text('company')).toBe('c-sul')
    expect(notify.warning).not.toHaveBeenCalled()
  })

  it('?empresa fora das opções: cai na primeira, avisa e corrige a URL preservando o resto', async () => {
    renderContext(user({ memberships: [PAR, SUL] }), '/?empresa=c-outra&q=abc&periodo=2026-09')

    expect(text('company')).toBe('c-par')
    await waitFor(() => expect(searchParams().get('empresa')).toBe('c-par'))
    expect(searchParams().get('q')).toBe('abc')
    expect(searchParams().get('periodo')).toBe('2026-09')
    expect(notify.warning).toHaveBeenCalledTimes(1)
    expect(notify.warning).toHaveBeenCalledWith(
      'Empresa indisponível',
      'Você não tem acesso a essa empresa; mostrando Pagana PAR.',
    )
  })

  it('storage com a segunda e URL sem empresa: usa a segunda, mas não força ?empresa (não é escolha explícita nesta sessão)', async () => {
    localStorage.setItem(COMPANY_STORAGE_KEY, 'c-sul')

    renderContext(user({ memberships: [PAR, SUL] }))

    expect(text('company')).toBe('c-sul')
    // Nenhuma tela filtra por empresa ainda (até a PP-105): resolver da
    // guardada, sem um `setCompanyId`/`?empresa` desta sessão, não é uma
    // escolha explícita — só grava a URL quando é.
    await act(async () => {})
    expect(searchParams().get('empresa')).toBeNull()
    expect(notify.warning).not.toHaveBeenCalled()
  })

  it('storage com empresa que não é mais permitida: ignora sem avisar', () => {
    localStorage.setItem(COMPANY_STORAGE_KEY, 'c-antiga')

    renderContext(user({ memberships: [PAR, SUL] }))

    expect(text('company')).toBe('c-par')
    expect(notify.warning).not.toHaveBeenCalled()
  })

  it('localStorage lançando: não quebra e usa URL / primeira', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('indisponível')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('indisponível')
    })
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('indisponível')
    })

    const { unmount } = renderContext(user({ memberships: [PAR, SUL] }), '/?empresa=c-sul')
    expect(text('company')).toBe('c-sul')
    unmount()

    renderContext(user({ memberships: [PAR, SUL] }))
    expect(text('company')).toBe('c-par')

    act(() => current.setCompanyId('c-sul'))
    await waitFor(() => expect(text('company')).toBe('c-sul'))
  })

  it('Pagana sem vínculo: all-allowed, empresas do catálogo e "Todas as empresas" por padrão', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company('c-a', 'Alfa'), company('c-b', 'Beta')],
      total: 2,
      limit: 200,
      offset: 0,
    })

    renderContext(paganaSemVinculo())

    expect(text('mode')).toBe('all-allowed')
    await waitFor(() => expect(text('companies')).toBe('c-a,c-b'))
    expect(text('company')).toBe('null')
    expect(searchParams().has('empresa')).toBe(false)
    expect(text('units')).toBe('')
    expect(listCompanyUnits).not.toHaveBeenCalled()

    act(() => current.setCompanyId('c-b'))
    await waitFor(() => expect(text('company')).toBe('c-b'))

    // Voltar para "Todas as empresas": valor próprio na URL.
    act(() => current.setCompanyId(null))
    await waitFor(() => expect(text('company')).toBe('null'))
    expect(searchParams().get('empresa')).toBe('todas')
  })

  // Achado da revisão da PR #86: sem valor na URL para "Todas", voltar no
  // histórico caía numa URL sem ?empresa, lida como a empresa da sessão, e o
  // efeito reescrevia por cima — o usuário não voltava à visão sem filtro.
  it('"Todas as empresas" sobrevive a Voltar/Avançar no histórico', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company('c-a', 'Alfa'), company('c-b', 'Beta')],
      total: 2,
      limit: 200,
      offset: 0,
    })

    renderContext(paganaSemVinculo(), '/?empresa=c-a')
    await waitFor(() => expect(text('company')).toBe('c-a'))

    act(() => current.setCompanyId(null))
    await waitFor(() => expect(searchParams().get('empresa')).toBe('todas'))
    act(() => current.setCompanyId('c-b'))
    await waitFor(() => expect(text('company')).toBe('c-b'))

    fireEvent.click(screen.getByRole('button', { name: 'voltar' }))
    await waitFor(() => expect(text('company')).toBe('null'))
    await act(async () => {})
    expect(text('company')).toBe('null')
    expect(searchParams().get('empresa')).toBe('todas')

    fireEvent.click(screen.getByRole('button', { name: 'avançar' }))
    await waitFor(() => expect(text('company')).toBe('c-b'))
    expect(searchParams().get('empresa')).toBe('c-b')

    fireEvent.click(screen.getByRole('button', { name: 'voltar' }))
    fireEvent.click(screen.getByRole('button', { name: 'voltar' }))
    await waitFor(() => expect(text('company')).toBe('c-a'))
    expect(searchParams().get('empresa')).toBe('c-a')
  })

  it('"Todas" escolhida vale numa navegação sem ?empresa, mesmo com outra empresa guardada', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company('c-a', 'Alfa')],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderContext(paganaSemVinculo(), '/?empresa=c-a')
    await waitFor(() => expect(text('company')).toBe('c-a'))
    act(() => current.setCompanyId(null))
    await waitFor(() => expect(searchParams().get('empresa')).toBe('todas'))
    // Outra aba gravou uma empresa depois.
    localStorage.setItem(COMPANY_STORAGE_KEY, 'c-a')

    fireEvent.click(screen.getByRole('button', { name: 'nav-sem-empresa' }))

    await waitFor(() => expect(searchParams().get('empresa')).toBe('todas'))
    expect(text('company')).toBe('null')
  })

  it('?empresa=todas fora do all-allowed é recusado como qualquer outra empresa', async () => {
    renderContext(user({ memberships: [PAR, SUL] }), '/?empresa=todas')

    expect(text('company')).toBe('c-par')
    await waitFor(() => expect(searchParams().get('empresa')).toBe('c-par'))
  })

  // T6 (achado do ledger de minors, PR2): um refetch do catálogo que falhe
  // (staleTime vencido, foco na janela) não pode derrubar a empresa já
  // validada para "Todas as empresas" enquanto o catálogo antigo (`data`)
  // continua bom.
  it('catálogo carregado, troca de empresa e o refetch seguinte falha: empresa validada não muda', async () => {
    vi.mocked(listCompanies)
      .mockResolvedValueOnce({
        items: [company('c-a', 'Alfa'), company('c-b', 'Beta')],
        total: 2,
        limit: 200,
        offset: 0,
      })
      .mockRejectedValueOnce(new Error('falhou'))

    renderContext(paganaSemVinculo())
    await waitFor(() => expect(text('companies')).toBe('c-a,c-b'))

    act(() => current.setCompanyId('c-b'))
    await waitFor(() => expect(text('company')).toBe('c-b'))

    // O catálogo refaz a consulta — e desta vez ela falha.
    await act(async () => {
      await client.refetchQueries({ queryKey: ['companies', 'list'] })
    })
    expect(listCompanies).toHaveBeenCalledTimes(2)
    await act(async () => {})
    expect(text('company')).toBe('c-b')
  })

  it('Pagana sem vínculo com ?empresa fora do catálogo: volta para "Todas" e avisa', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company('c-a', 'Alfa')],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderContext(paganaSemVinculo(), '/?empresa=c-x')

    await waitFor(() => expect(searchParams().has('empresa')).toBe(false))
    expect(text('company')).toBe('null')
    expect(notify.warning).toHaveBeenCalledWith(
      'Empresa indisponível',
      'Você não tem acesso a essa empresa; mostrando Todas as empresas.',
    )
  })

  it('Pagana, catálogo carregando: companyId null, sem chamar salas nem mexer na URL', async () => {
    localStorage.setItem(COMPANY_STORAGE_KEY, 'c-a')
    vi.mocked(listCompanies).mockReturnValue(new Promise(() => {}))

    renderContext(paganaSemVinculo(), '/?empresa=c-a&sala=u-1')

    expect(text('company')).toBe('null')
    await waitFor(() => expect(listCompanies).toHaveBeenCalled())
    expect(text('company')).toBe('null')
    expect(listCompanyUnits).not.toHaveBeenCalled()
    expect(searchParams().get('empresa')).toBe('c-a')
    expect(searchParams().getAll('sala')).toEqual(['u-1'])
    expect(notify.warning).not.toHaveBeenCalled()
    expect(history.every((h) => h.company === null)).toBe(true)
  })

  it('Pagana, catálogo com erro: companyId null, sem chamar salas', async () => {
    localStorage.setItem(COMPANY_STORAGE_KEY, 'c-a')
    vi.mocked(listCompanies).mockRejectedValue(new Error('falhou'))

    renderContext(paganaSemVinculo(), '/?empresa=c-a')

    await waitFor(() => expect(listCompanies).toHaveBeenCalled())
    await act(async () => {})
    expect(text('company')).toBe('null')
    expect(text('companies')).toBe('')
    expect(listCompanyUnits).not.toHaveBeenCalled()
    expect(history.every((h) => h.company === null)).toBe(true)
  })

  it('Pagana sem vínculo e sem canViewCompanyStructure: não pede o catálogo, só "Todas", e recusa ?empresa', async () => {
    renderContext(paganaSemVinculo({ permissions: [] }), '/?empresa=c-a&q=x')

    expect(text('mode')).toBe('all-allowed')
    await waitFor(() => expect(searchParams().has('empresa')).toBe(false))
    expect(searchParams().get('q')).toBe('x')
    expect(text('company')).toBe('null')
    expect(text('companies')).toBe('')
    expect(listCompanies).not.toHaveBeenCalled()
    expect(notify.warning).toHaveBeenCalledWith(
      'Empresa indisponível',
      'Você não tem acesso a essa empresa; mostrando Todas as empresas.',
    )
  })

  it('Pagana, catálogo carregado com ?empresa válido: vale a empresa e busca as salas dela', async () => {
    support.unit = true
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company('c-a', 'Alfa'), company('c-b', 'Beta')],
      total: 2,
      limit: 200,
      offset: 0,
    })
    vi.mocked(listCompanyUnits).mockResolvedValue({
      items: [unit('u-b', 'Sala B')],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderContext(paganaSemVinculo(), '/?empresa=c-b')

    await waitFor(() => expect(text('company')).toBe('c-b'))
    await waitFor(() => expect(text('units')).toBe('u-b'))
    expect(vi.mocked(listCompanyUnits).mock.calls.map((c) => c[0])).toEqual(['c-b'])
    expect(notify.warning).not.toHaveBeenCalled()
  })

  it("id forjado ('../x') na URL ou no storage nunca chega a listCompanyUnits", async () => {
    localStorage.setItem(COMPANY_STORAGE_KEY, '../y')
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company('c-a', 'Alfa')],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderContext(paganaSemVinculo(), `/?empresa=${encodeURIComponent('../x')}`)

    await waitFor(() => expect(searchParams().has('empresa')).toBe(false))
    expect(text('company')).toBe('null')
    expect(history.every((h) => h.company === null)).toBe(true)
    expect(listCompanyUnits).not.toHaveBeenCalled()
  })

  it('Pagana, ?empresa recusado com storage válido: vai direto para a guardada, um aviso com o nome dela', async () => {
    localStorage.setItem(COMPANY_STORAGE_KEY, 'c-a')
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company('c-a', 'Alfa'), company('c-b', 'Beta')],
      total: 2,
      limit: 200,
      offset: 0,
    })

    renderContext(paganaSemVinculo(), '/?empresa=c-x')

    await waitFor(() => expect(searchParams().get('empresa')).toBe('c-a'))
    expect(text('company')).toBe('c-a')
    expect(notify.warning).toHaveBeenCalledTimes(1)
    expect(notify.warning).toHaveBeenCalledWith(
      'Empresa indisponível',
      'Você não tem acesso a essa empresa; mostrando Alfa.',
    )
    // Sem passagem por "Todas": a URL vai de c-x direto para c-a, e depois de
    // virar c-a a empresa não volta a null.
    const empresas = history.map((h) => new URLSearchParams(h.search).get('empresa'))
    expect([...new Set(empresas)]).toEqual(['c-x', 'c-a'])
    const firstA = history.findIndex((h) => h.company === 'c-a')
    expect(history.slice(firstA).every((h) => h.company === 'c-a')).toBe(true)
  })

  it('setCompanyId ignora id fora das opções e null fora do all-allowed', () => {
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries')

    renderContext(user({ memberships: [PAR, SUL] }), '/?empresa=c-par&sala=u-1')
    act(() => current.setCompanyId('c-nope'))
    act(() => current.setCompanyId(null))

    expect(text('company')).toBe('c-par')
    expect(searchParams().get('empresa')).toBe('c-par')
    expect(searchParams().getAll('sala')).toEqual(['u-1'])
    expect(localStorage.getItem(COMPANY_STORAGE_KEY)).toBeNull()
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('establishmentId presente: modo establishment, sem empresas', () => {
    renderContext(user({ establishmentId: 'e-1', memberships: [] }))

    expect(text('mode')).toBe('establishment')
    expect(text('companies')).toBe('')
    expect(text('company')).toBe('null')
  })

  it('não-Pagana sem vínculo (nem deveria chegar aqui): fixed sem empresa, sem quebrar', () => {
    renderContext(user({ memberships: [] }))

    expect(text('mode')).toBe('fixed')
    expect(text('company')).toBe('null')
    expect(text('companies')).toBe('')
  })

  it('sem usuário: fixed sem empresa, sem quebrar', () => {
    renderContext(null)

    expect(text('mode')).toBe('fixed')
    expect(text('company')).toBe('null')
  })

  it('setCompanyId limpa sala, grava storage e NÃO invalida nada (nenhuma API lê companyId até a PP-105)', async () => {
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries')

    renderContext(user({ memberships: [PAR, SUL] }), '/?empresa=c-par&sala=u-1&sala=u-2&q=x')
    expect(text('unit-ids')).toBe('u-1,u-2')

    act(() => current.setCompanyId('c-sul'))

    await waitFor(() => expect(text('company')).toBe('c-sul'))
    expect(searchParams().getAll('sala')).toEqual([])
    expect(searchParams().get('q')).toBe('x')
    expect(localStorage.getItem(COMPANY_STORAGE_KEY)).toBe('c-sul')
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('trocar de empresa não refaz o catálogo de empresas (nada nele depende da escolha)', async () => {
    vi.mocked(listCompanies).mockResolvedValue({
      items: [company('c-a', 'Alfa'), company('c-b', 'Beta')],
      total: 2,
      limit: 200,
      offset: 0,
    })

    renderContext(paganaSemVinculo())
    await waitFor(() => expect(text('companies')).toBe('c-a,c-b'))

    act(() => current.setCompanyId('c-b'))
    await waitFor(() => expect(text('company')).toBe('c-b'))
    await act(async () => {})

    expect(listCompanies).toHaveBeenCalledTimes(1)
  })

  it('setCompanyId para a mesma empresa não invalida nada', () => {
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries')

    renderContext(user({ memberships: [PAR, SUL] }), '/?empresa=c-par')
    act(() => current.setCompanyId('c-par'))

    expect(invalidate).not.toHaveBeenCalled()
  })

  // I2: uma empresa vinda da URL não pode se perder na primeira navegação
  // sem sidebar (breadcrumb, atalho da Início, `navigate()`,
  // `RequirePermission`), mesmo com o storage apontando para outra.
  it('?empresa validada da URL sobrevive a uma navegação sem ?empresa, mesmo com storage diferente', async () => {
    localStorage.setItem(COMPANY_STORAGE_KEY, 'c-par')

    renderContext(user({ memberships: [PAR, SUL] }), '/?empresa=c-sul')
    expect(text('company')).toBe('c-sul')

    fireEvent.click(screen.getByRole('button', { name: 'nav-sem-empresa' }))

    await waitFor(() => expect(text('company')).toBe('c-sul'))
    await waitFor(() => expect(searchParams().get('empresa')).toBe('c-sul'))
    expect(notify.warning).not.toHaveBeenCalled()
  })
})

describe('WorkContextProvider: salas', () => {
  beforeEach(() => {
    support.unit = true
  })

  it('vínculo com salas nomeadas: usa as do vínculo, sem chamar a API', () => {
    renderContext(user())

    expect(text('units')).toBe('u-1,u-2')
    expect(listCompanyUnits).not.toHaveBeenCalled()
  })

  it('vínculo allUnits: busca as salas ativas da empresa', async () => {
    vi.mocked(listCompanyUnits).mockResolvedValue({
      items: [unit('u-a', 'Sala A'), unit('u-b', 'Sala B')],
      total: 2,
      limit: 200,
      offset: 0,
    })

    renderContext(user({ memberships: [{ ...PAR, allUnits: true, units: [] }] }))

    await waitFor(() => expect(text('units')).toBe('u-a,u-b'))
    expect(listCompanyUnits).toHaveBeenCalledWith(
      'c-par',
      expect.objectContaining({ active: true }),
    )
  })

  it('?sala repetido vira unitIds; setUnitIds reescreve só as salas', async () => {
    renderContext(user(), '/?sala=u-1&periodo=2026-09')

    expect(text('unit-ids')).toBe('u-1')

    act(() => current.setUnitIds(['u-1', 'u-2']))
    await waitFor(() => expect(text('unit-ids')).toBe('u-1,u-2'))
    expect(searchParams().getAll('sala')).toEqual(['u-1', 'u-2'])
    expect(searchParams().get('periodo')).toBe('2026-09')

    act(() => current.setUnitIds([]))
    await waitFor(() => expect(text('unit-ids')).toBe(''))
    expect(searchParams().has('sala')).toBe(false)
  })

  it('?sala que não é da empresa atual fica de fora e sai da URL', async () => {
    renderContext(user(), '/?sala=u-9&sala=u-2&periodo=2026-09')

    expect(text('unit-ids')).toBe('u-2')
    await waitFor(() => expect(searchParams().getAll('sala')).toEqual(['u-2']))
    expect(searchParams().get('periodo')).toBe('2026-09')
  })

  it('salas carregando: unitIds vazio e ?sala intocado até saber quais valem', async () => {
    vi.mocked(listCompanyUnits).mockReturnValue(new Promise(() => {}))

    renderContext(user({ memberships: [{ ...PAR, allUnits: true, units: [] }] }), '/?sala=u-a')

    await waitFor(() => expect(listCompanyUnits).toHaveBeenCalled())
    expect(text('unit-ids')).toBe('')
    expect(searchParams().getAll('sala')).toEqual(['u-a'])
  })

  it('salas da API carregadas: mantém as válidas na URL', async () => {
    vi.mocked(listCompanyUnits).mockResolvedValue({
      items: [unit('u-a', 'Sala A')],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderContext(
      user({ memberships: [{ ...PAR, allUnits: true, units: [] }] }),
      '/?sala=u-a&sala=u-x',
    )

    await waitFor(() => expect(text('unit-ids')).toBe('u-a'))
    await waitFor(() => expect(searchParams().getAll('sala')).toEqual(['u-a']))
  })

  // Mesma regra do `useIssueScope`: vínculo que nomeia salas, mas com todas
  // desativadas (`units` vazio), busca as ativas na API em vez de ficar sem sala.
  it('vínculo com todas as salas desativadas (units vazio): busca as ativas na API', async () => {
    vi.mocked(listCompanyUnits).mockResolvedValue({
      items: [unit('u-a', 'Sala A')],
      total: 1,
      limit: 200,
      offset: 0,
    })

    renderContext(user({ memberships: [{ ...PAR, allUnits: false, units: [] }] }), '/?sala=u-a')

    await waitFor(() => expect(text('units')).toBe('u-a'))
    expect(text('unit-ids')).toBe('u-a')
    expect(searchParams().getAll('sala')).toEqual(['u-a'])
  })

  it('tela sem suporte a sala: não busca as salas e deixa ?sala como está', async () => {
    support.unit = false

    renderContext(user({ memberships: [{ ...PAR, allUnits: true, units: [] }] }), '/?sala=u-a')

    await act(async () => {})
    expect(listCompanyUnits).not.toHaveBeenCalled()
    expect(text('unit-ids')).toBe('')
    expect(searchParams().getAll('sala')).toEqual(['u-a'])
  })

  it('refetch das salas que falha mantém as salas já carregadas e o ?sala', async () => {
    vi.mocked(listCompanyUnits)
      .mockResolvedValueOnce({ items: [unit('u-a', 'Sala A')], total: 1, limit: 200, offset: 0 })
      .mockRejectedValueOnce(new Error('falhou'))

    renderContext(user({ memberships: [{ ...PAR, allUnits: true, units: [] }] }), '/?sala=u-a')
    await waitFor(() => expect(text('unit-ids')).toBe('u-a'))

    await act(async () => {
      await client.refetchQueries({ queryKey: ['companies', 'units'] })
    })

    expect(listCompanyUnits).toHaveBeenCalledTimes(2)
    await waitFor(() =>
      expect(
        client.getQueryState(['companies', 'units', 'c-par', { active: true, limit: 200 }])?.status,
      ).toBe('error'),
    )
    await act(async () => {})
    expect(text('unit-ids')).toBe('u-a')
    expect(searchParams().getAll('sala')).toEqual(['u-a'])
  })
})

describe('WorkContextProvider: período', () => {
  it('?periodo=2026-09 é aceito', () => {
    renderContext(user(), '/?periodo=2026-09')

    expect(text('period')).toBe('2026-09')
  })

  it('?periodo=2026-13 é removido da URL', async () => {
    renderContext(user(), '/?periodo=2026-13&q=abc')

    expect(text('period')).toBe('null')
    await waitFor(() => expect(searchParams().has('periodo')).toBe(false))
    expect(searchParams().get('q')).toBe('abc')
  })

  it('?periodo com ano implausível (0202-03) é removido da URL', async () => {
    renderContext(user(), '/?periodo=0202-03')

    expect(text('period')).toBe('null')
    await waitFor(() => expect(searchParams().has('periodo')).toBe(false))
  })

  it('setPeriod substitui a entrada do histórico em vez de empilhar', async () => {
    renderContext(user(), '/?periodo=2026-01')

    act(() => current.setPeriod('2026-03'))
    await waitFor(() => expect(text('period')).toBe('2026-03'))

    // Sem entrada anterior (a de 2026-01 foi substituída), voltar não muda nada.
    fireEvent.click(screen.getByRole('button', { name: 'voltar' }))
    await act(async () => {})
    expect(text('period')).toBe('2026-03')
  })

  it('setPeriod com ano implausível não grava o valor na URL', async () => {
    renderContext(user(), '/?periodo=2026-01')

    act(() => current.setPeriod('0002-01'))
    await waitFor(() => expect(text('period')).toBe('null'))
  })

  it('setPeriod grava e limpa ?periodo', async () => {
    renderContext(user())

    act(() => current.setPeriod('2026-03'))
    await waitFor(() => expect(text('period')).toBe('2026-03'))
    expect(searchParams().get('periodo')).toBe('2026-03')

    act(() => current.setPeriod(null))
    await waitFor(() => expect(text('period')).toBe('null'))
    expect(searchParams().has('periodo')).toBe(false)
  })
})

// Um filho que limpa um parâmetro da URL ao montar, como o `BeneficiaryList`
// tirando um `?classification=` inválido: o efeito dele roda ANTES do efeito
// de correção do provider, na mesma passada.
function ClearsOnMount({ param }: { param: string }) {
  const [, setSearchParams] = useSearchParams()
  // Só na montagem, como o efeito do `BeneficiaryList` (deps que não mudam):
  // sem segunda tentativa, o que o provider desfizer fica desfeito.
  useEffect(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        next.delete(param)
        return next
      },
      { replace: true },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return null
}

describe('WorkContextProvider: correção da URL junto com a escrita de um filho (review do #86)', () => {
  it('não desfaz o parâmetro que um filho limpou na mesma passada de efeitos', async () => {
    renderWithProviders(
      <WorkContextProvider>
        <ClearsOnMount param="classification" />
        <Probe onRender={() => {}} />
      </WorkContextProvider>,
      { user: user(), initialEntries: ['/vouchers?classification=INVALIDA&periodo=lixo'] },
    )

    await waitFor(() => expect(searchParams().has('periodo')).toBe(false))
    await waitFor(() => expect(searchParams().has('classification')).toBe(false))
  })
})

describe('WorkContextProvider: o que o provider escreve não vira escolha (review do #86)', () => {
  it('o padrão gravado no lugar de um ?empresa recusado não é promovido a escolha da sessão', async () => {
    renderContext(user({ memberships: [PAR, SUL] }), '/vouchers?empresa=c-sem-acesso')

    // Recusado: a URL é corrigida para o padrão (a primeira empresa).
    await waitFor(() => expect(searchParams().get('empresa')).toBe('c-par'))
    expect(current.companyExplicit).toBe(false)

    // Uma navegação sem ?empresa não ganha correção: ninguém escolheu c-par.
    fireEvent.click(screen.getByRole('button', { name: 'nav-sem-empresa' }))
    await waitFor(() => expect(text('search')).toBe(''))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(text('search')).toBe('')
    expect(text('company')).toBe('c-par')
  })

  it('um ?empresa válido vindo de um link é escolha explícita', async () => {
    renderContext(user({ memberships: [PAR, SUL] }), '/vouchers?empresa=c-sul')

    await waitFor(() => expect(text('company')).toBe('c-sul'))
    expect(current.companyExplicit).toBe(true)
  })
})

describe('WorkContextProvider: ?period= legado em /vouchers (review do #86)', () => {
  it('traduz para ?periodo= na mesma correção que limpa um ?periodo= inválido', async () => {
    renderContext(user(), '/vouchers?period=2026-01&periodo=lixo')

    await waitFor(() => expect(searchParams().get('periodo')).toBe('2026-01'))
    expect(searchParams().has('period')).toBe(false)
    expect(text('period')).toBe('2026-01')
  })

  it('um ?periodo= válido vence o legado, que só sai da URL', async () => {
    renderContext(user(), '/vouchers?period=2026-01&periodo=2026-05')

    await waitFor(() => expect(searchParams().has('period')).toBe(false))
    expect(searchParams().get('periodo')).toBe('2026-05')
  })

  it('não toca o ?period= de outras telas, onde ele é o filtro da própria página', async () => {
    renderContext(user(), '/financeiro/fechamento?period=2026-01')

    await screen.findByTestId('search')
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(searchParams().get('period')).toBe('2026-01')
    expect(searchParams().has('periodo')).toBe(false)
  })
})

describe('contextSupportFor', () => {
  it('vouchers filtram por período; relatórios por empresa e sala (período é da página, PP-106)', () => {
    expect(contextSupportFor('/vouchers')).toEqual({
      company: false,
      unit: false,
      period: true,
      periodDefaultsToCurrentMonth: false,
    })
    expect(contextSupportFor('/relatorios')).toEqual({
      company: true,
      unit: true,
      period: false,
      periodDefaultsToCurrentMonth: false,
    })
    expect(contextSupportFor('/relatorios/')).toEqual({
      company: true,
      unit: true,
      period: false,
      periodDefaultsToCurrentMonth: false,
    })
  })

  // I3 (decisão do dono, PP-98 PR3): o resumo do Início segue o período —
  // mas só ele usa o período no Início, então o seletor só aparece para quem
  // vê o resumo (canManageUsers + canViewMonthlyHistory, achado da PR #87).
  // PP-106 AC1: os números do Início seguem empresa, sala e período.
  it('"/" (Início, só a raiz exata) suporta empresa, sala e período para quem tem número no Início', () => {
    const can = (r: unknown) => JSON.stringify(r) === JSON.stringify(HOME_CONTEXT_REQUIREMENT)
    expect(contextSupportFor('/', can)).toEqual({
      company: true,
      unit: true,
      period: true,
      periodDefaultsToCurrentMonth: true,
    })
  })

  it('"/" sem o resumo do mês (ou sem saber as permissões) não suporta período', () => {
    const nothing = {
      company: false,
      unit: false,
      period: false,
      periodDefaultsToCurrentMonth: false,
    }
    expect(contextSupportFor('/', () => false)).toEqual(nothing)
    expect(contextSupportFor('/')).toEqual(nothing)
  })

  // PP-102 (revisão #92): só a Visão geral do parceiro (a aba índice,
  // `/parceiros/:id` sem mais nada depois) usa o período, para os KPIs do
  // período (Repasse, Pendentes de pagamento, Uso/exceções). A LISTA
  // (`/parceiros`) e as OUTRAS abas (financeiro/benefícios/usuários/
  // configurações) não filtram por período — mostrar o seletor nelas violaria
  // "na dúvida, não mostrar um filtro que não filtra" (revisão de 2ª rodada).
  it('"/parceiros/:id" (Visão geral) suporta período com mês atual por padrão, igual a Relatórios', () => {
    expect(contextSupportFor('/parceiros/est-1')).toEqual({
      company: false,
      unit: false,
      period: true,
      periodDefaultsToCurrentMonth: true,
    })
    expect(contextSupportFor('/parceiros/est-1/')).toEqual({
      company: false,
      unit: false,
      period: true,
      periodDefaultsToCurrentMonth: true,
    })
  })

  it('"/parceiros" (lista) e as outras abas do parceiro não suportam período', () => {
    const nothing = {
      company: false,
      unit: false,
      period: false,
      periodDefaultsToCurrentMonth: false,
    }
    expect(contextSupportFor('/parceiros')).toEqual(nothing)
    expect(contextSupportFor('/parceiros/est-1/financeiro')).toEqual(nothing)
    expect(contextSupportFor('/parceiros/est-1/beneficios')).toEqual(nothing)
    expect(contextSupportFor('/parceiros/est-1/usuarios')).toEqual(nothing)
    expect(contextSupportFor('/parceiros/est-1/configuracoes')).toEqual(nothing)
  })

  it('o resto não suporta nada', () => {
    for (const path of ['/consultar', '/brindes/pj', '/vouchersx', '/usuarios']) {
      expect(contextSupportFor(path)).toEqual({
        company: false,
        unit: false,
        period: false,
        periodDefaultsToCurrentMonth: false,
      })
    }
  })
})
