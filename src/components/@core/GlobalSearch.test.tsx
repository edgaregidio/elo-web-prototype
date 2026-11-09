import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GlobalSearch } from './GlobalSearch'
import { ApiError } from '../../lib/api/api-error'
import { queryKeys } from '../../lib/query/query-keys'
import type { Voucher } from '../../features/vouchers/types/voucher.types'
import type { Establishment } from '../../features/establishments/types/establishment.types'
import type { Beneficiary } from '../../features/beneficiaries/types/beneficiary.types'

// Cobre todos os três grupos por padrão (`canManageMasterData` libera
// parceiros e beneficiários, como o backend exige); testes de permissão
// restrita sobrescrevem.
let currentFlags: string[] = ['canReadQrCodeAndCode', 'canManageMasterData']

function canFromFlags(requirement: unknown): boolean {
  const flags = currentFlags
  if (typeof requirement === 'string') return flags.includes(requirement)
  if (requirement && typeof requirement === 'object' && 'any' in requirement) {
    return (requirement as { any: string[] }).any.some((f) => flags.includes(f))
  }
  if (requirement && typeof requirement === 'object' && 'all' in requirement) {
    return (requirement as { all: string[] }).all.every((f) => flags.includes(f))
  }
  return false
}

vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({ can: (requirement: unknown) => canFromFlags(requirement) }),
}))

// O contexto de trabalho validado (o provider de verdade vive no
// DefaultLayout): a busca lê a empresa daqui, nunca da query crua.
const workContext = vi.hoisted(() => ({
  companyId: null as string | null,
  companyExplicit: false,
}))
vi.mock('../../features/context/use-work-context', () => ({
  useWorkContext: () => ({
    companyId: workContext.companyId,
    companyExplicit: workContext.companyExplicit,
  }),
}))

const getVoucher = vi.fn()
const listVouchers = vi.fn()
vi.mock('../../features/vouchers/api/vouchers-api', () => ({
  getVoucher: (...args: unknown[]) => getVoucher(...args),
  listVouchers: (...args: unknown[]) => listVouchers(...args),
}))

const listEstablishments = vi.fn()
vi.mock('../../features/establishments/api/establishments-api', () => ({
  listEstablishments: (...args: unknown[]) => listEstablishments(...args),
}))

const listBeneficiaries = vi.fn()
vi.mock('../../features/beneficiaries/api/beneficiaries-api', () => ({
  listBeneficiaries: (...args: unknown[]) => listBeneficiaries(...args),
}))

function voucherFixture(overrides: Partial<Voucher> = {}): Voucher {
  return {
    id: 'v1',
    code: 'ABC123',
    status: 'ISSUED',
    valueSnapshotCents: 1000,
    issuedAt: '2026-01-01T00:00:00Z',
    expiresAt: '2026-02-01T00:00:00Z',
    ...overrides,
  }
}

function establishmentFixture(overrides: Partial<Establishment> = {}): Establishment {
  return {
    id: 'e1',
    name: 'Bar Carauba',
    document: '12345678900',
    city: 'Goiânia',
    segment: 'Bar',
    active: true,
    invoicePaymentTermDays: null,
    billingCompany: null,
    statementClosingDay: null,
    statementClosingDayEffectiveFrom: null,
    nextStatementCloseAt: '2026-11-01T00:00:00.000Z',
    companies: [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function beneficiaryFixture(overrides: Partial<Beneficiary> = {}): Beneficiary {
  return {
    id: 'b1',
    kind: 'COUPLE',
    name: 'Carauba Casal',
    phone: null,
    email: null,
    source: 'INTERNAL',
    sync: { status: null, requestedAt: null, error: null },
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    ...overrides,
  }
}

function pageResult<T>(items: T[]) {
  return { items, total: items.length, limit: 5, offset: 0 }
}

function LocationProbe() {
  const location = useLocation()
  return <div data-testid="location">{location.pathname + location.search}</div>
}

/**
 * Espiona `element.focus()` e devolve um array que recebe, a cada chamada, o
 * valor de `data-expanded` do `searchSlot` NO MOMENTO do `.focus()` — não
 * depois. É o que torna o teste de foco significativo: o jsdom nunca aplica
 * `display:none` de verdade (a classe Tailwind é só uma string pra ele), então
 * `toHaveFocus()` sozinho passaria mesmo se o `.focus()` rodasse cedo demais,
 * antes do commit que tira o campo do `hidden` — exatamente o bug da rodada
 * anterior. Registrando o estado no instante da chamada, o teste prova a
 * ORDEM (expandir primeiro, focar depois), não só o resultado final.
 */
function spyOnFocusOrder(element: HTMLElement, searchSlot: HTMLElement): string[] {
  const seenExpandedAtFocus: string[] = []
  const originalFocus = element.focus.bind(element)
  // `defineProperty`, não atribuição: no jsdom atual `focus` chega como
  // acessor só de leitura, e `element.focus = …` lança TypeError.
  Object.defineProperty(element, 'focus', {
    configurable: true,
    value: (...args: Parameters<typeof element.focus>) => {
      seenExpandedAtFocus.push(searchSlot.getAttribute('data-expanded') ?? '')
      return originalFocus(...args)
    },
  })
  return seenExpandedAtFocus
}

function renderGlobalSearch(
  route = '/',
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  }),
) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>
        <GlobalSearch />
        <LocationProbe />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('GlobalSearch', () => {
  beforeEach(() => {
    currentFlags = ['canReadQrCodeAndCode', 'canManageMasterData']
    workContext.companyId = null
    workContext.companyExplicit = false
    getVoucher.mockReset()
    listVouchers.mockReset().mockResolvedValue(pageResult([]))
    listEstablishments.mockReset().mockResolvedValue(pageResult([]))
    listBeneficiaries.mockReset().mockResolvedValue(pageResult([]))
  })

  it('código de 6 caracteres + Enter busca o voucher e navega para /vouchers?q=<CODE>&status=ALL', async () => {
    const user = userEvent.setup()
    getVoucher.mockResolvedValue(voucherFixture({ code: '8583G2' }))
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, '8583g2{Enter}')

    await waitFor(() => expect(getVoucher).toHaveBeenCalledWith('8583G2'))
    // I1: status=ALL (o sentinela da aba "Todos" de Vouchers) — sem ele a
    // lista abre em Disponível e um voucher consumido parece não existir.
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/vouchers\?q=8583G2&status=ALL$/),
    )
  })

  it('código sem correspondência (404) mostra "Nenhum voucher com esse código" e não navega', async () => {
    const user = userEvent.setup()
    getVoucher.mockRejectedValue(new ApiError({ message: 'not found', status: 404 }))
    renderGlobalSearch('/inicio')

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, '8583g2{Enter}')

    expect(await screen.findByText('Nenhum voucher com esse código')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/inicio')
  })

  describe('consulta do código em andamento', () => {
    function deferred<T>() {
      let resolve!: (value: T) => void
      let reject!: (reason: unknown) => void
      const promise = new Promise<T>((res, rej) => {
        resolve = res
        reject = rej
      })
      return { promise, resolve, reject }
    }

    it('Enter repetido não dispara uma segunda consulta', async () => {
      const user = userEvent.setup()
      const pending = deferred<Voucher>()
      getVoucher.mockReturnValue(pending.promise)
      renderGlobalSearch('/inicio')

      const input = screen.getByRole('combobox', { name: 'Buscar' })
      await user.type(input, '8583g2{Enter}{Enter}')
      expect(getVoucher).toHaveBeenCalledTimes(1)

      await act(async () => pending.resolve(voucherFixture({ code: '8583G2' })))
      await waitFor(() =>
        expect(screen.getByTestId('location')).toHaveTextContent('/vouchers?q=8583G2&status=ALL'),
      )
    })

    it('um 404 que chega depois de o texto mudar não aparece sob o texto novo', async () => {
      const user = userEvent.setup()
      const pending = deferred<Voucher>()
      getVoucher.mockReturnValue(pending.promise)
      renderGlobalSearch('/inicio')

      const input = screen.getByRole('combobox', { name: 'Buscar' })
      await user.type(input, '8583g2{Enter}')
      await user.type(input, '{Backspace}3')

      await act(async () => pending.reject(new ApiError({ message: 'not found', status: 404 })))

      expect(screen.queryByText('Nenhum voucher com esse código')).not.toBeInTheDocument()
      expect(screen.getByText('Pressione Enter para abrir o voucher 8583G3')).toBeInTheDocument()
    })

    it('um sucesso que chega depois de o texto mudar não navega nem apaga a busca nova', async () => {
      const user = userEvent.setup()
      const pending = deferred<Voucher>()
      getVoucher.mockReturnValue(pending.promise)
      renderGlobalSearch('/inicio')

      const input = screen.getByRole('combobox', { name: 'Buscar' })
      await user.type(input, '8583g2{Enter}')
      await user.type(input, '{Backspace}3')

      await act(async () => pending.resolve(voucherFixture({ code: '8583G2' })))

      expect(screen.getByTestId('location')).toHaveTextContent('/inicio')
      expect(input).toHaveValue('8583g3')
    })

    it('um 404 que chega depois do blur não reabre o painel', async () => {
      const user = userEvent.setup()
      const pending = deferred<Voucher>()
      getVoucher.mockReturnValue(pending.promise)
      renderGlobalSearch('/inicio')

      const input = screen.getByRole('combobox', { name: 'Buscar' })
      await user.type(input, '8583g2{Enter}')
      input.blur()

      await act(async () => pending.reject(new ApiError({ message: 'not found', status: 404 })))

      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })
  })

  it('sem canReadQrCodeAndCode, um código de 6 caracteres vira busca livre (não chama getVoucher, sem dica)', async () => {
    currentFlags = ['canManageMasterData']
    const user = userEvent.setup()
    listEstablishments.mockResolvedValue(pageResult([establishmentFixture({ name: 'Bar 8583G2' })]))
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, '8583g2')

    await waitFor(() =>
      expect(listEstablishments).toHaveBeenCalledWith({ search: '8583g2', limit: 5 }),
    )
    expect(listBeneficiaries).toHaveBeenCalledWith({ search: '8583g2', limit: 5 })
    expect(getVoucher).not.toHaveBeenCalled()
    expect(screen.queryByText(/Pressione Enter para abrir o voucher/)).not.toBeInTheDocument()
  })

  // I5 (PP-98 PR3): o alfabeto real do código é
  // 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789' (sem I, O, 0, 1). Um nome como
  // RAQUEL cabe nele, então texto com forma de código TAMBÉM roda a busca
  // por nome — o Enter tenta o voucher, e um 404 não é beco sem saída.
  it('texto com forma de código (RAQUEL) mostra a dica do Enter E roda a busca por nome', async () => {
    const user = userEvent.setup()
    listBeneficiaries.mockResolvedValue(pageResult([beneficiaryFixture({ name: 'Raquel Souza' })]))
    renderGlobalSearch()

    await user.type(screen.getByRole('combobox', { name: 'Buscar' }), 'raquel')

    expect(screen.getByText('Pressione Enter para abrir o voucher RAQUEL')).toBeInTheDocument()
    await waitFor(() =>
      expect(listBeneficiaries).toHaveBeenCalledWith({ search: 'raquel', limit: 5 }),
    )
    expect(listVouchers).toHaveBeenCalledWith({ search: 'raquel', limit: 5 })
    expect(listEstablishments).toHaveBeenCalledWith({ search: 'raquel', limit: 5 })
    expect(await screen.findByText('Raquel Souza')).toBeInTheDocument()
    expect(getVoucher).not.toHaveBeenCalled()
  })

  it('Enter em RAQUEL tenta o voucher; no 404 os resultados por nome continuam na tela e clicáveis', async () => {
    const user = userEvent.setup()
    getVoucher.mockRejectedValue(new ApiError({ message: 'not found', status: 404 }))
    listBeneficiaries.mockResolvedValue(
      pageResult([beneficiaryFixture({ id: 'b7', name: 'Raquel Souza' })]),
    )
    renderGlobalSearch('/inicio')

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'raquel')
    await screen.findByText('Raquel Souza')
    await user.keyboard('{Enter}')

    await waitFor(() => expect(getVoucher).toHaveBeenCalledWith('RAQUEL'))
    expect(await screen.findByText('Nenhum voucher com esse código')).toBeInTheDocument()
    expect(screen.getByText('Raquel Souza')).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent('/inicio')

    await user.click(screen.getByText('Raquel Souza'))
    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/brindes/casais?q=Raquel'),
    )
  })

  it('com um resultado destacado, Enter em texto com forma de código abre o resultado, não o voucher', async () => {
    const user = userEvent.setup()
    listBeneficiaries.mockResolvedValue(
      pageResult([beneficiaryFixture({ id: 'b7', name: 'Raquel Souza' })]),
    )
    renderGlobalSearch()

    await user.type(screen.getByRole('combobox', { name: 'Buscar' }), 'raquel')
    await screen.findByText('Raquel Souza')
    await user.keyboard('{ArrowDown}{Enter}')

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/brindes/casais?q=Raquel'),
    )
    expect(getVoucher).not.toHaveBeenCalled()
  })

  it.each(['SILVIO', 'MARIO1', 'AB0CD1'])(
    '%s tem letra fora do alfabeto do código (I, O, 0, 1): sem dica e Enter não chama getVoucher',
    async (text) => {
      const user = userEvent.setup()
      renderGlobalSearch()

      await user.type(screen.getByRole('combobox', { name: 'Buscar' }), `${text}{Enter}`)

      await waitFor(() => expect(listVouchers).toHaveBeenCalledWith({ search: text, limit: 5 }))
      expect(screen.queryByText(/Pressione Enter para abrir o voucher/)).not.toBeInTheDocument()
      expect(getVoucher).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['casal', { kind: 'COUPLE' as const, profile: null }, '/brindes/casais?q=ACME'],
    [
      'PJ funcionário',
      { kind: 'COMPANY' as const, profile: { classification: 'EMPLOYEE' } },
      '/brindes/funcionarios?q=ACME',
    ],
    [
      'PJ parceiro',
      { kind: 'COMPANY' as const, profile: { classification: 'PARTNER' } },
      '/brindes/pj?q=ACME',
    ],
    // Linha legada sem perfil: continua PJ (classificação cai em UNKNOWN),
    // não vai para Casais, onde a lista filtrada não a mostraria.
    ['PJ legada sem perfil', { kind: 'COMPANY' as const, profile: null }, '/brindes/pj?q=ACME'],
    ['PJ legada sem a chave profile', { kind: 'COMPANY' as const }, '/brindes/pj?q=ACME'],
  ])('beneficiário %s abre a tela do seu tipo', async (_label, overrides, destination) => {
    const user = userEvent.setup()
    const fixture = beneficiaryFixture({
      id: 'b9',
      name: 'ACME',
      ...overrides,
    } as Partial<Beneficiary>)
    if (!('profile' in overrides)) delete (fixture as { profile?: unknown }).profile
    listBeneficiaries.mockResolvedValue(pageResult([fixture]))
    renderGlobalSearch()

    await user.type(screen.getByRole('combobox', { name: 'Buscar' }), 'acme')
    await user.click(await screen.findByText('ACME'))

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(destination))
  })

  it('aria-controls só aparece quando a listbox está montada', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ code: 'CARA01' })]))
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    expect(input).not.toHaveAttribute('aria-controls')

    await user.type(input, 'carauba')
    await screen.findByText('CARA01')

    expect(input).toHaveAttribute('aria-controls', 'global-search-listbox')
  })

  it('texto "carauba" busca vouchers, parceiros e beneficiários em paralelo com limit 5', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ code: 'CARA01' })]))
    listEstablishments.mockResolvedValue(
      pageResult([establishmentFixture({ name: 'Bar Carauba' })]),
    )
    listBeneficiaries.mockResolvedValue(pageResult([beneficiaryFixture({ name: 'Carauba Casal' })]))
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'carauba')

    await waitFor(() => expect(listVouchers).toHaveBeenCalledWith({ search: 'carauba', limit: 5 }))
    expect(listEstablishments).toHaveBeenCalledWith({ search: 'carauba', limit: 5 })
    expect(listBeneficiaries).toHaveBeenCalledWith({ search: 'carauba', limit: 5 })

    expect(await screen.findByText('CARA01')).toBeInTheDocument()
    expect(screen.getByText('Bar Carauba')).toBeInTheDocument()
    expect(screen.getByText('Carauba Casal')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Vouchers' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Parceiros' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Beneficiários' })).toBeInTheDocument()
  })

  it('usuário só com canValidateVouchers: nenhuma das três chamadas acontece', async () => {
    currentFlags = ['canValidateVouchers']
    const user = userEvent.setup()
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'carauba')

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400))
    })

    expect(listVouchers).not.toHaveBeenCalled()
    expect(listEstablishments).not.toHaveBeenCalled()
    expect(listBeneficiaries).not.toHaveBeenCalled()
  })

  // C2 (PP-98 PR3): o backend protege TODO /establishments com
  // canManageMasterData (guard no nível da classe do controller). Financeiro
  // (canReviewStatements + canViewPartnerStatementPage) e parceiro admin
  // enxergam a área Parceiros no menu, mas a busca não pode chamar a API.
  it.each([
    ['Financeiro', ['canReadQrCodeAndCode', 'canReviewStatements', 'canViewPartnerStatementPage']],
    ['parceiro admin', ['canReadQrCodeAndCode', 'canViewPartnerStatementPage']],
  ])('%s sem canManageMasterData: listEstablishments nunca é chamado', async (_, flags) => {
    currentFlags = flags
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ code: 'CARA01' })]))
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'carauba')

    expect(await screen.findByText('CARA01')).toBeInTheDocument()
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400))
    })
    expect(listEstablishments).not.toHaveBeenCalled()
    expect(screen.queryByRole('group', { name: 'Parceiros' })).not.toBeInTheDocument()
  })

  it('1 caractere: nenhuma chamada é feita', async () => {
    const user = userEvent.setup()
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'a')

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400))
    })

    expect(listVouchers).not.toHaveBeenCalled()
    expect(listEstablishments).not.toHaveBeenCalled()
    expect(listBeneficiaries).not.toHaveBeenCalled()
  })

  it('erro no grupo Parceiros mostra "Falha ao buscar" e não derruba os outros grupos', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ code: 'CARA01' })]))
    listEstablishments.mockRejectedValue(new Error('boom'))
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'carauba')

    expect(await screen.findByText('Falha ao buscar')).toBeInTheDocument()
    expect(screen.getByText('CARA01')).toBeInTheDocument()
  })

  it('erro 403 (ApiError) no grupo Parceiros também mostra só "Falha ao buscar", sem vazar detalhes, e Vouchers segue', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ code: 'CARA01' })]))
    listEstablishments.mockRejectedValue(new ApiError({ message: 'forbidden', status: 403 }))
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'carauba')

    expect(await screen.findByText('Falha ao buscar')).toBeInTheDocument()
    expect(screen.queryByText('forbidden')).not.toBeInTheDocument()
    expect(screen.getByText('CARA01')).toBeInTheDocument()
  })

  // Um refetch em segundo plano que falha mantém o `data` em cache: o grupo
  // mostra "Falha ao buscar", e as setas não podem andar pelos itens que não
  // estão na tela (nem o Enter abrir um resultado que o usuário não viu).
  it('setas ignoram os itens de um grupo com erro, mesmo com dados velhos em cache', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
    queryClient.setQueryData(
      queryKeys.establishments.list({ search: 'carauba', limit: 5 }),
      pageResult([establishmentFixture({ id: 'e9', name: 'Bar Carauba' })]),
    )
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ id: 'v1', code: 'CARA01' })]))
    listEstablishments.mockRejectedValue(new Error('boom'))
    renderGlobalSearch('/inicio', queryClient)

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'carauba')
    await screen.findByText('CARA01')
    expect(await screen.findByText('Falha ao buscar')).toBeInTheDocument()
    expect(screen.queryByText('Bar Carauba')).not.toBeInTheDocument()

    // Só o voucher é navegável: duas setas voltam a ele, nunca ao parceiro.
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(input).toHaveAttribute('aria-activedescendant', 'vouchers-v1')
    await user.keyboard('{Enter}')

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/vouchers?q=CARA01&status=ALL'),
    )
  })

  it('apagar até um texto mais curto trata os grupos como pendentes até o debounce alcançar o texto atual', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ id: 'v1', code: 'CARA01' })]))
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'carauba')
    await screen.findByText('CARA01')

    // Volta pra "car": o debounce ainda não alcançou o texto novo, então os
    // resultados de "carauba" (ainda em cache) não podem aparecer nem ser
    // escolhidos pelas setas.
    await user.type(input, '{Backspace}{Backspace}{Backspace}{Backspace}')
    expect(screen.queryByText('CARA01')).not.toBeInTheDocument()
    expect(screen.getAllByText('Buscando...').length).toBeGreaterThan(0)

    await user.keyboard('{ArrowDown}{Enter}')
    expect(screen.getByTestId('location').textContent).toBe('/')

    // Depois que o debounce alcança "car", a busca segue normal.
    await screen.findByText('CARA01')
  })

  it('setas + Enter navegam para o segundo resultado', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ id: 'v1', code: 'CARA01' })]))
    listEstablishments.mockResolvedValue(
      pageResult([establishmentFixture({ id: 'e9', name: 'Bar Carauba' })]),
    )
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'carauba')

    await screen.findByText('CARA01')
    await screen.findByText('Bar Carauba')

    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}')

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/parceiros/e9'))
  })

  it('um grupo que resolve depois não deixa o destaque apontar para outro item', async () => {
    const user = userEvent.setup()
    let resolvePartners!: (value: ReturnType<typeof pageResult>) => void
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ id: 'v1', code: 'CARA01' })]))
    listEstablishments.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePartners = resolve
        }),
    )
    renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'carauba')
    await screen.findByText('CARA01')

    // Parceiros ainda "Buscando...": só o voucher está em `flatItems` agora.
    await user.keyboard('{ArrowDown}')
    expect(input).toHaveAttribute('aria-activedescendant', 'vouchers-v1')

    // Parceiros resolve: `flatItems` cresce sem nenhuma tecla ter sido
    // apertada. O destaque não pode migrar para o item que entrou na lista.
    await act(async () =>
      resolvePartners(pageResult([establishmentFixture({ id: 'e9', name: 'Bar Carauba' })])),
    )
    await screen.findByText('Bar Carauba')

    expect(input).not.toHaveAttribute('aria-activedescendant')
  })

  it('clicar num voucher encontrado por texto leva a /vouchers?q=<CODE>&status=ALL (I1)', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(
      pageResult([voucherFixture({ code: 'CARA01', status: 'CONSUMED' })]),
    )
    renderGlobalSearch()

    await user.type(screen.getByRole('combobox', { name: 'Buscar' }), 'carauba')
    await user.click(await screen.findByText('CARA01'))

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(/^\/vouchers\?q=CARA01&status=ALL$/),
    )
  })

  // I2 (PP-98 PR3): abaixo de sm o painel se ancora nas bordas da tela
  // (fixed, 1rem de cada lado, logo abaixo do cabeçalho h-20) em vez de na
  // borda direita do campo, que deixava 58 px dele fora da tela a 360 px.
  it('painel de resultados: fixo nas bordas da tela no celular, ancorado no campo em sm+', async () => {
    const user = userEvent.setup()
    renderGlobalSearch()

    await user.type(screen.getByRole('combobox', { name: 'Buscar' }), 'ca')
    const listbox = await screen.findByRole('listbox')

    expect(listbox).toHaveClass('fixed', 'left-4', 'right-4', 'top-20')
    expect(listbox).toHaveClass(
      'sm:absolute',
      'sm:left-auto',
      'sm:right-0',
      'sm:top-auto',
      'sm:w-80',
    )
    expect(listbox).not.toHaveClass('w-72')
  })

  it('expandido, o campo ocupa a largura disponível no celular (flex-1 / w-full)', async () => {
    const user = userEvent.setup()
    const { container } = renderGlobalSearch()
    const searchSlot = container.querySelector('[data-slot="search"]') as HTMLElement
    const input = screen.getByRole('combobox', { name: 'Buscar' })
    expect(searchSlot).not.toHaveClass('flex-1')

    const toggle = screen.getByRole('button', { name: 'Buscar' })
    expect(toggle).toHaveClass('inline-flex')
    await user.click(toggle)

    expect(searchSlot).toHaveClass('flex-1', 'min-w-0', 'sm:flex-none')
    expect(input.parentElement).toHaveClass('w-full', 'sm:w-52')
    // O botão recolhido some de verdade: `hidden` sem `inline-flex` junto
    // (com as duas, o Tailwind v4 deixava o botão visível sobre o campo).
    expect(toggle).toHaveClass('hidden')
    expect(toggle).not.toHaveClass('inline-flex')
  })

  it('avisa o cabeçalho quando expande e quando recolhe (onExpandedChange)', async () => {
    const user = userEvent.setup()
    const onExpandedChange = vi.fn()
    const queryClient = new QueryClient()
    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter>
          <GlobalSearch onExpandedChange={onExpandedChange} />
        </MemoryRouter>
      </QueryClientProvider>,
    )

    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(onExpandedChange).toHaveBeenLastCalledWith(true)
    await user.keyboard('{Escape}')
    expect(onExpandedChange).toHaveBeenLastCalledWith(false)
  })

  it('navegar para um resultado recolhe o campo no celular', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ code: 'CARA01' })]))
    const { container } = renderGlobalSearch()
    const searchSlot = container.querySelector('[data-slot="search"]') as HTMLElement

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'carauba')
    await screen.findByText('CARA01')
    expect(searchSlot).toHaveAttribute('data-expanded', 'true')

    await user.click(screen.getByText('CARA01'))

    expect(searchSlot).toHaveAttribute('data-expanded', 'false')
  })

  it('Ctrl+K só foca o campo DEPOIS do estado expandido commitado (não antes, como um navegador de verdade exige)', async () => {
    const { container } = renderGlobalSearch()
    const input = screen.getByRole('combobox', { name: 'Buscar' })
    const searchSlot = container.querySelector('[data-slot="search"]') as HTMLElement
    const focusOrder = spyOnFocusOrder(input, searchSlot)
    expect(input).not.toHaveFocus()
    expect(searchSlot).toHaveAttribute('data-expanded', 'false')

    const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })
    act(() => {
      window.dispatchEvent(event)
    })

    // A única chamada a `.focus()` viu `data-expanded="true"` — prova que o
    // commit que revela o campo (o que um navegador de verdade precisa pra
    // aceitar o foco) já tinha acontecido quando `.focus()` rodou.
    expect(focusOrder).toEqual(['true'])
    expect(input).toHaveFocus()
    expect(searchSlot).toHaveAttribute('data-expanded', 'true')
  })

  it('Ctrl+K com o campo já aberto e com texto foca SÍNCRONO, sem passar pelo caminho adiado', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
    // Sair do campo sempre o recolhe (achado da PR #87), então o ramo
    // imediato de `expandAndFocus` só é alcançado com o campo aberto E focado
    // (Ctrl+K de novo enquanto digita): nenhum `setState`, só o `.focus()`.
    const { container } = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/']}>
          <GlobalSearch />
          <LocationProbe />
        </MemoryRouter>
      </QueryClientProvider>,
    )
    const input = screen.getByRole('combobox', { name: 'Buscar' })
    const searchSlot = container.querySelector('[data-slot="search"]') as HTMLElement

    await user.click(input)
    await user.type(input, 'a')

    // Expandido — o estado de partida que o ramo imediato de
    // `expandAndFocus` (`if (isFieldOpen) { ...focus... }`) precisa encontrar.
    expect(searchSlot).toHaveAttribute('data-expanded', 'true')

    const focusOrder = spyOnFocusOrder(input, searchSlot)
    const event = new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true })

    // O ramo imediato não chama `setState` nenhum — só `inputRef.current
    // ?.focus()` e retorna. Por isso não há commit nenhum pra esperar: o
    // `.focus()` roda SÍNCRONO dentro do próprio `dispatchEvent` (que também é
    // síncrono para eventos comuns do DOM). Conferir logo depois do dispatch,
    // sem nenhum `await` no meio, é o que prova essa sincronia — se o código
    // regredisse pro caminho adiado (`focusOnOpenRef` + `useLayoutEffect`),
    // `setIsFieldOpen(true)` seria chamado com o MESMO valor que já está lá
    // (`true`), o React descartaria a atualização sem re-renderizar (bail-out
    // por `Object.is`), o efeito de layout correspondente NUNCA rodaria de
    // novo, e o campo simplesmente não focaria — é a falha que a próxima
    // seção do fix report reproduz manualmente.
    window.dispatchEvent(event)

    expect(focusOrder).toEqual(['true'])
    expect(input).toHaveFocus()
  })

  it('abaixo de sm o campo aparece recolhido num botão "Buscar"; clicar expande e SÓ ENTÃO foca', async () => {
    const user = userEvent.setup()
    const { container } = renderGlobalSearch()
    const searchSlot = container.querySelector('[data-slot="search"]') as HTMLElement
    const input = screen.getByRole('combobox', { name: 'Buscar' })
    const focusOrder = spyOnFocusOrder(input, searchSlot)
    expect(searchSlot).toHaveAttribute('data-expanded', 'false')

    const toggle = screen.getByRole('button', { name: 'Buscar' })
    await user.click(toggle)

    expect(focusOrder).toEqual(['true'])
    expect(searchSlot).toHaveAttribute('data-expanded', 'true')
    expect(input).toHaveFocus()
  })

  // Celular não tem Escape: com texto, o campo ficava expandido depois de
  // sair dele, e o cabeçalho mantinha o ContextBar escondido.
  it('blur recolhe o campo com ou sem texto; reabrir restaura o texto digitado', async () => {
    const user = userEvent.setup()
    const { container } = renderGlobalSearch()
    const searchSlot = container.querySelector('[data-slot="search"]') as HTMLElement
    const input = screen.getByRole('combobox', { name: 'Buscar' })

    await user.click(input)
    expect(searchSlot).toHaveAttribute('data-expanded', 'true')
    await user.tab()
    expect(searchSlot).toHaveAttribute('data-expanded', 'false')

    await user.click(input)
    await user.type(input, 'mar')
    await user.tab()
    expect(searchSlot).toHaveAttribute('data-expanded', 'false')

    await user.click(screen.getByRole('button', { name: 'Buscar' }))
    expect(searchSlot).toHaveAttribute('data-expanded', 'true')
    expect(input).toHaveValue('mar')
  })

  it('clique fora fecha o painel e recolhe o campo, mantendo o texto', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ code: 'CARA01' })]))
    const { container } = renderGlobalSearch()
    const searchSlot = container.querySelector('[data-slot="search"]') as HTMLElement
    const input = screen.getByRole('combobox', { name: 'Buscar' })

    await user.type(input, 'carauba')
    await screen.findByText('CARA01')
    await user.click(screen.getByTestId('location'))

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(searchSlot).toHaveAttribute('data-expanded', 'false')
    expect(input).toHaveValue('carauba')
  })

  it('Escape limpa o texto, fecha o painel e recolhe o campo', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ code: 'CARA01' })]))
    const { container } = renderGlobalSearch()

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, 'carauba')
    await screen.findByText('CARA01')

    await user.keyboard('{Escape}')

    expect(input).toHaveValue('')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(container.querySelector('[data-slot="search"]')).toHaveAttribute(
      'data-expanded',
      'false',
    )
  })

  it('digitar depois de Escape reabre o painel sem precisar sair e voltar ao campo', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ code: 'CARA01' })]))
    renderGlobalSearch()
    const input = screen.getByRole('combobox', { name: 'Buscar' })

    await user.type(input, 'carauba')
    await screen.findByText('CARA01')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

    await user.type(input, 'carauba')

    expect(await screen.findByRole('listbox')).toBeInTheDocument()
    await screen.findByText('CARA01')
  })

  it('blur fecha o painel, não só recolhe o campo no celular (Tab no desktop, teclado virtual no mobile)', async () => {
    const user = userEvent.setup()
    listVouchers.mockResolvedValue(pageResult([voucherFixture({ code: 'CARA01' })]))
    renderGlobalSearch()
    const input = screen.getByRole('combobox', { name: 'Buscar' })

    await user.type(input, 'carauba')
    await screen.findByText('CARA01')
    await user.tab()

    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    expect(input).toHaveValue('carauba')
  })

  it('leva a empresa validada do contexto ao navegar para o voucher pelo código', async () => {
    const user = userEvent.setup()
    workContext.companyId = 'c1'
    workContext.companyExplicit = true
    getVoucher.mockResolvedValue(voucherFixture({ code: '8583G2' }))
    renderGlobalSearch('/inicio?empresa=c1')

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, '8583g2{Enter}')

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent(
        '/vouchers?q=8583G2&status=ALL&empresa=c1',
      ),
    )
  })

  // Review do #87: a empresa que veio só do padrão (1 vínculo) ou da guardada
  // não vai na URL — na volta, o provider a capturaria como escolha.
  it('não leva a empresa que não é escolha desta sessão', async () => {
    const user = userEvent.setup()
    workContext.companyId = 'c1'
    workContext.companyExplicit = false
    getVoucher.mockResolvedValue(voucherFixture({ code: '8583G2' }))
    renderGlobalSearch('/inicio')

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, '8583g2{Enter}')

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/vouchers?q=8583G2&status=ALL'),
    )
    expect(screen.getByTestId('location')).not.toHaveTextContent('empresa=')
  })

  it('não repassa um ?empresa cru que o contexto não validou', async () => {
    const user = userEvent.setup()
    getVoucher.mockResolvedValue(voucherFixture({ code: '8583G2' }))
    renderGlobalSearch('/inicio?empresa=intrusa')

    const input = screen.getByRole('combobox', { name: 'Buscar' })
    await user.type(input, '8583g2{Enter}')

    await waitFor(() =>
      expect(screen.getByTestId('location')).toHaveTextContent('/vouchers?q=8583G2&status=ALL'),
    )
    expect(screen.getByTestId('location')).not.toHaveTextContent('empresa')
  })
})
