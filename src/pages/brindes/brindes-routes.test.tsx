import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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

// Destino do usuário sem canManageMasterData (/vouchers): nada de rede.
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
    // Cai no destino padrão da conta (Vouchers), não na lista de PJ.
    expect(await screen.findByText('Vouchers', { selector: 'span' })).toBeInTheDocument()
    await waitFor(() =>
      expect(
        screen.queryByRole('heading', { level: 1, name: /^Prestadores PJ/ }),
      ).not.toBeInTheDocument(),
    )
    for (const label of ['Brindes · PJ', 'Brindes · Casais', 'Brindes · Funcionários']) {
      expect(screen.queryByText(label)).not.toBeInTheDocument()
    }
    expect(listBeneficiaries).not.toHaveBeenCalled()
  })

  it('menu mostra os três itens de Brindes e não mostra "Beneficiários"', async () => {
    renderApp('/brindes/casais', paganaUser())
    for (const label of ['Brindes · PJ', 'Brindes · Casais', 'Brindes · Funcionários']) {
      expect(await screen.findByText(label)).toBeInTheDocument()
    }
    expect(screen.queryByText('Beneficiários')).not.toBeInTheDocument()
  })

  it('navegar pelo menu troca a página e o preset da consulta', async () => {
    const user = userEvent.setup()
    renderApp('/brindes/casais', paganaUser())
    await screen.findByRole('heading', { level: 1, name: /^Casais/ })

    await user.click(screen.getByText('Brindes · Funcionários'))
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

    await user.click(screen.getByText('Brindes · Funcionários'))
    await screen.findByRole('heading', { level: 1, name: /^Funcionários/ })
    expect(screen.getByPlaceholderText('Pesquisar por nome, e-mail ou telefone...')).toHaveValue('')
  })
})
