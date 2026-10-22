import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useLocation, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from '../../routes'
import type { User } from '../../features/auth/types/auth.types'
import { listBeneficiaries } from '../../features/beneficiaries/api/beneficiaries-api'
import { paganaUser, renderWithProviders } from '../../test/renderWithProviders'

vi.mock('../../features/beneficiaries/api/beneficiaries-api', () => ({
  listBeneficiaries: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 10, offset: 0 })),
  getBeneficiary: vi.fn(),
  createBeneficiary: vi.fn(),
  updateBeneficiary: vi.fn(),
}))

// Vouchers é visível para a conta sem canManageMasterData: nada de rede.
vi.mock('../../features/vouchers/api/vouchers-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../features/vouchers/api/vouchers-api')>()
  return {
    ...actual,
    listVouchers: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 10, offset: 0 })),
  }
})

vi.mock('../../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 })),
  getEstablishment: vi.fn(),
}))

vi.mock('../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function renderApp(path: string, user: User) {
  return renderWithProviders(<MainRoutes />, { user, initialEntries: [path] })
}

// Conta central: só emite e lista voucher, não mexe em cadastro.
// `canIssueVouchers` sozinha não abre a LISTA (`/vouchers` exige
// `canReadQrCodeAndCode`, ver `route-permissions.ts`) — sem ela,
// `getFirstAllowedRoute` não teria nenhuma rota pra cair.
const semMasterData = () =>
  paganaUser({ pagana: false, permissions: ['canIssueVouchers', 'canReadQrCodeAndCode'] })

const menu = () => screen.getByRole('navigation', { name: 'Menu principal' })

describe('rotas de Brindes (PP-100)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it.each([
    ['/brindes/pj', 'Prestadores PJ', { kind: 'COMPANY', classification: ['PARTNER', 'UNKNOWN'] }],
    ['/brindes/casais', 'Casais', { kind: 'COUPLE' }],
    ['/brindes/funcionarios', 'Funcionários', { kind: 'COMPANY', classification: ['EMPLOYEE'] }],
  ])('%s abre a página certa', async (path, title, preset) => {
    renderApp(path, paganaUser())
    expect(
      await screen.findByRole('heading', { level: 1, name: new RegExp(`^${title}`) }),
    ).toBeInTheDocument()
    // A página consulta com o preset dela, e só com ele.
    await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
    expect(vi.mocked(listBeneficiaries).mock.calls.at(-1)![0]).toMatchObject(preset)
  })

  it.each([
    ['/brindes/pj', 'PJ'],
    ['/brindes/casais', 'Casais'],
    ['/brindes/funcionarios', 'Funcionários'],
  ])('%s mostra a trilha Início › Brindes › %s (PP-98)', async (path, crumb) => {
    renderApp(path, paganaUser())
    await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
    const trilha = screen.getByRole('navigation', { name: 'Trilha' })
    expect(within(trilha).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
    expect(within(trilha).getByText('Brindes').tagName).toBe('SPAN')
    expect(within(trilha).getByText(crumb)).toHaveAttribute('aria-current', 'page')
  })

  describe('/beneficiaries legado', () => {
    it.each([
      // Sem kind nem classification (o link "nu", que a lista antiga abria
      // em "Todos"): cai em PJ, a fila mais acionável agora que a lista não
      // é mais única — nunca em Casais, só porque é o default do `if`.
      [
        '/beneficiaries',
        /^Prestadores PJ/,
        { kind: 'COMPANY', classification: ['PARTNER', 'UNKNOWN'] },
      ],
      ['/beneficiaries?kind=COUPLE', /^Casais/, { kind: 'COUPLE' }],
      [
        '/beneficiaries?kind=COMPANY&classification=EMPLOYEE',
        /^Funcionários/,
        { kind: 'COMPANY', classification: ['EMPLOYEE'] },
      ],
      [
        '/beneficiaries?kind=COMPANY',
        /^Prestadores PJ/,
        { kind: 'COMPANY', classification: ['PARTNER', 'UNKNOWN'] },
      ],
      [
        '/beneficiaries?kind=COMPANY&classification=PARTNER',
        /^Prestadores PJ/,
        { kind: 'COMPANY', classification: ['PARTNER'] },
      ],
      [
        '/beneficiaries?kind=COMPANY&classification=UNKNOWN',
        /^Prestadores PJ/,
        { kind: 'COMPANY', classification: ['UNKNOWN'] },
      ],
      // Sem `kind`: o filtro de classificação da lista antiga só casava PJ,
      // então a presença dele já diz que o link era de PJ.
      [
        '/beneficiaries?classification=EMPLOYEE',
        /^Funcionários/,
        { kind: 'COMPANY', classification: ['EMPLOYEE'] },
      ],
      [
        '/beneficiaries?classification=PARTNER',
        /^Prestadores PJ/,
        { kind: 'COMPANY', classification: ['PARTNER'] },
      ],
      [
        '/beneficiaries?classification=UNKNOWN',
        /^Prestadores PJ/,
        { kind: 'COMPANY', classification: ['UNKNOWN'] },
      ],
    ])('%s cai na página certa', async (path, title, preset) => {
      renderApp(path, paganaUser())
      expect(await screen.findByRole('heading', { level: 1, name: title })).toBeInTheDocument()
      await waitFor(() =>
        expect(vi.mocked(listBeneficiaries).mock.calls.at(-1)![0]).toMatchObject(preset),
      )
    })

    it('preserva a busca (q) e os demais parâmetros da lista', async () => {
      renderApp(
        '/beneficiaries?kind=COMPANY&classification=EMPLOYEE&q=padaria&sort=-name&limit=20',
        paganaUser(),
      )
      await screen.findByRole('heading', { level: 1, name: /^Funcionários/ })
      expect(screen.getByPlaceholderText('Pesquisar por nome, e-mail ou telefone...')).toHaveValue(
        'padaria',
      )
      await waitFor(() =>
        expect(vi.mocked(listBeneficiaries).mock.calls.at(-1)![0]).toMatchObject({
          kind: 'COMPANY',
          classification: ['EMPLOYEE'],
          search: 'padaria',
          sort: '-name',
          limit: 20,
        }),
      )
    })

    it('descarta `page`: a paginação da lista antiga não corresponde a nada na de destino', async () => {
      renderApp('/beneficiaries?kind=COMPANY&classification=EMPLOYEE&page=12', paganaUser())
      await screen.findByRole('heading', { level: 1, name: /^Funcionários/ })
      await waitFor(() =>
        expect(vi.mocked(listBeneficiaries).mock.calls.at(-1)![0]).toMatchObject({
          kind: 'COMPANY',
          classification: ['EMPLOYEE'],
          offset: 0,
        }),
      )
    })
  })

  it('sem canManageMasterData: não vê os itens de menu e a URL redireciona', async () => {
    renderApp('/brindes/pj', semMasterData())
    // Sem permissão, a rota cai em Início, não na lista de PJ.
    expect(await screen.findByRole('heading', { level: 1, name: 'Início' })).toBeInTheDocument()
    expect(
      screen.queryByRole('heading', { level: 1, name: /^Prestadores PJ/ }),
    ).not.toBeInTheDocument()
    // Nem o grupo Brindes no menu, nem link algum para as páginas de Brindes.
    expect(within(menu()).queryByRole('button', { name: /Brindes/ })).not.toBeInTheDocument()
    for (const path of ['/brindes/pj', '/brindes/casais', '/brindes/funcionarios']) {
      expect(document.querySelector(`a[href="${path}"]`)).toBeNull()
    }
    expect(listBeneficiaries).not.toHaveBeenCalled()
  })

  it('menu mostra os três itens de Brindes e não mostra "Beneficiários"', async () => {
    renderApp('/brindes/casais', paganaUser())
    await screen.findByRole('heading', { level: 1, name: /^Casais/ })
    expect(within(menu()).getByRole('button', { name: /Brindes/ })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    for (const [label, path] of [
      ['PJ', '/brindes/pj'],
      ['Casais', '/brindes/casais'],
      ['Funcionários', '/brindes/funcionarios'],
    ]) {
      expect(within(menu()).getByRole('link', { name: label })).toHaveAttribute('href', path)
    }
    expect(screen.queryByText('Beneficiários')).not.toBeInTheDocument()
  })

  it('navegar pelo menu troca a página e o preset da consulta', async () => {
    const user = userEvent.setup()
    renderApp('/brindes/casais', paganaUser())
    await screen.findByRole('heading', { level: 1, name: /^Casais/ })

    await user.click(within(menu()).getByRole('link', { name: 'Funcionários' }))
    expect(
      await screen.findByRole('heading', { level: 1, name: /^Funcionários/ }),
    ).toBeInTheDocument()
    await waitFor(() =>
      expect(vi.mocked(listBeneficiaries).mock.calls.at(-1)![0]).toMatchObject({
        kind: 'COMPANY',
        classification: ['EMPLOYEE'],
      }),
    )
  })

  it('trocar de página zera o estado da lista (remonta por preset)', async () => {
    const user = userEvent.setup()
    renderApp('/brindes/pj?q=padaria', paganaUser())
    const busca = await screen.findByPlaceholderText('Pesquisar por nome, e-mail ou telefone...')
    expect(busca).toHaveValue('padaria')

    await user.click(within(menu()).getByRole('link', { name: 'Funcionários' }))
    await screen.findByRole('heading', { level: 1, name: /^Funcionários/ })
    expect(screen.getByPlaceholderText('Pesquisar por nome, e-mail ou telefone...')).toHaveValue('')
  })
})

// C1 (PP-98 PR3): a busca global leva um beneficiário para /brindes/pj?q=…
// estando já em /brindes/pj — a página não remonta e precisa seguir o `q`.
describe('Brindes PJ — navegação externa com ?q novo na mesma rota (C1)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('de /brindes/pj?q=AAA para /brindes/pj?q=BBB: campo mostra BBB e a lista busca BBB', async () => {
    function GoTo() {
      const navigate = useNavigate()
      return (
        <button type="button" onClick={() => navigate('/brindes/pj?q=BBB')}>
          ir
        </button>
      )
    }
    function LocationSearch() {
      return <output data-testid="location-search">{useLocation().search}</output>
    }

    renderWithProviders(
      <>
        <GoTo />
        <LocationSearch />
        <MainRoutes />
      </>,
      { user: paganaUser(), initialEntries: ['/brindes/pj?q=AAA'] },
    )
    await waitFor(() =>
      expect(listBeneficiaries).toHaveBeenCalledWith(expect.objectContaining({ search: 'AAA' })),
    )

    await userEvent.click(screen.getByRole('button', { name: 'ir' }))

    const input = screen.getByPlaceholderText(/Pesquisar por nome/)
    await waitFor(() => expect(input).toHaveValue('BBB'))
    await waitFor(() =>
      expect(vi.mocked(listBeneficiaries).mock.calls.at(-1)![0]).toMatchObject({ search: 'BBB' }),
    )
    await new Promise((resolve) => setTimeout(resolve, 450))
    expect(new URLSearchParams(screen.getByTestId('location-search').textContent!).get('q')).toBe(
      'BBB',
    )
    expect(input).toHaveValue('BBB')
  })
})
