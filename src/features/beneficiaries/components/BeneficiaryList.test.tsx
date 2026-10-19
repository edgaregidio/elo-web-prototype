import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  paganaUser,
  renderWithProviders,
  withCapabilities,
} from '../../../test/renderWithProviders'
import type { Membership, User } from '../../auth/types/auth.types'
import { BeneficiaryList } from './BeneficiaryList'
import {
  BENEFICIARY_LIST_PRESETS,
  queryParamsFor,
  type BeneficiaryListPreset,
} from './beneficiary-list-presets'
import type { Beneficiary } from '../types/beneficiary.types'
import type { Benefit } from '../../benefits/types/benefit.types'
import type { Voucher } from '../../vouchers/types/voucher.types'
import { listBeneficiaries, updateBeneficiary } from '../api/beneficiaries-api'
import { listBenefits } from '../../benefits/api/benefits-api'
import { listCompanies, listCompanyUnits } from '../../companies/api/companies-api'
import { issueVoucher, sendVoucherEmail } from '../../vouchers/api/vouchers-api'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'
import { useListPreferences } from '../../../hooks/use-list-preferences'

// Mesma razão dos `pages/*.test.tsx` (PP-469, Task 8): mocka o hook inteiro
// (default 'table') pra ter um ponto único de onde forçar 'cards'. Nenhum
// teste deste arquivo interage com o seletor de colunas (isso é coberto nos
// testes das abas que o têm), então mockar o módulo inteiro aqui não afeta
// nenhum outro `it`.
vi.mock('../../../hooks/use-list-preferences', () => ({
  useListPreferences: vi.fn(() => ({
    columnOrder: undefined,
    hiddenColumns: [],
    viewMode: 'table',
    setPreference: vi.fn(),
    resetToDefault: vi.fn(),
    isLoading: false,
  })),
}))

function beneficiary(overrides: Partial<Beneficiary>): Beneficiary {
  return {
    id: 'ben-1',
    kind: 'COUPLE',
    name: 'Maria e João',
    phone: null,
    email: 'maria@example.com',
    profile: { partnerOneName: 'Maria', partnerTwoName: 'João' },
    source: 'TSE',
    sync: { status: 'SYNCED', requestedAt: null, error: null },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

const pendingBeneficiary = beneficiary({
  id: 'ben-pending',
  name: 'Ana e Pedro',
  sync: { status: 'PENDING', requestedAt: '2026-01-01T00:00:00.000Z', error: null },
})

// PJ em CONFLICT: sem kill switch de capability, ao contrário do casal — o
// editor de PJ é da Spec B e não passa pelo write-through.
const companyConflictBeneficiary = beneficiary({
  id: 'ben-company-conflict',
  kind: 'COMPANY',
  name: 'Padaria Bela Vista',
  profile: { classification: 'UNKNOWN', document: null, legalName: null },
  sync: {
    status: 'CONFLICT',
    requestedAt: '2026-01-01T00:00:00.000Z',
    error: 'ALGUM_ERRO_PJ',
  },
})

// Casal em CONFLICT: o selo sempre aparece (o operador precisa SABER que
// falhou); o botão "Tentar de novo" fica atrás do gate `coupleWriteThrough`
// — ver os dois testes logo abaixo, um para cada lado do gate.
const coupleConflictBeneficiary = beneficiary({
  id: 'ben-couple-conflict',
  name: 'Carla e Bruno',
  sync: {
    status: 'CONFLICT',
    requestedAt: '2026-01-01T00:00:00.000Z',
    error: 'COUPLE_PHONE_NOT_BRAZILIAN',
  },
})

const syncedBeneficiary = beneficiary({
  id: 'ben-synced',
  name: 'Rita e Tiago',
})

// Casal nascido no Elo, não espelhado do TSE: `sync.status` é null (nunca
// passou pelo ingest) e o write-through não se aplica a ele.
const internalCoupleBeneficiary = beneficiary({
  id: 'ben-couple-internal',
  name: 'Sonia e Vitor',
  source: 'INTERNAL',
  sync: { status: null, requestedAt: null, error: null },
})

// PJ sem e-mail cadastrado: a emissão tem que se comportar igual à do
// beneficiário com e-mail (esta tela não envia e-mail — PP-172).
const companyNoEmailBeneficiary = beneficiary({
  id: 'ben-company-no-email',
  kind: 'COMPANY',
  name: 'Mercearia do Zé',
  email: null,
  profile: { classification: 'PARTNER', document: null, legalName: null },
})

// PJ classificado como funcionário: só aparece em listas montadas com
// `listaSo`, para não mudar as contagens da lista mista.
const employeeBeneficiary = beneficiary({
  id: 'ben-employee',
  kind: 'COMPANY',
  name: 'Joana Funcionária',
  profile: { classification: 'EMPLOYEE', document: '123.456.789-00', legalName: null },
})

const issuableBenefit: Benefit = {
  id: 'benefit-1',
  name: 'Jantar Executivo',
  valueTierCents: 5000,
  establishment: { id: 'est-1', name: 'Restaurante Central' },
  establishmentId: 'est-1',
  defaultValidityDays: 30,
  eligibleKinds: ['COUPLE', 'COMPANY'],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const issuedVoucher: Voucher = {
  id: 'voucher-1',
  code: 'K7M2QX',
  status: 'ISSUED',
  valueSnapshotCents: 5000,
  issuedAt: '2026-01-01T00:00:00.000Z',
  expiresAt: '2026-02-01T00:00:00.000Z',
}

// A lista mockada é MISTA de propósito: o componente não filtra no cliente —
// quem filtra é a API, pelos parâmetros do preset (testados em "presets").
function listaMista() {
  return Promise.resolve({
    items: [
      pendingBeneficiary,
      companyConflictBeneficiary,
      coupleConflictBeneficiary,
      syncedBeneficiary,
      internalCoupleBeneficiary,
      companyNoEmailBeneficiary,
    ],
    total: 6,
    limit: 10,
    offset: 0,
  })
}

vi.mock('../api/beneficiaries-api', () => ({
  listBeneficiaries: vi.fn(() => listaMista()),
  createBeneficiary: vi.fn(),
  updateBeneficiary: vi.fn(),
}))

vi.mock('../../benefits/api/benefits-api', () => ({
  listBenefits: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
  getBenefit: vi.fn(),
}))

vi.mock('../../vouchers/api/vouchers-api', () => ({
  issueVoucher: vi.fn(),
  sendVoucherEmail: vi.fn(),
}))

vi.mock('../../companies/api/companies-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../companies/api/companies-api')>()
  return { ...actual, listCompanies: vi.fn(), listCompanyUnits: vi.fn() }
})

const PAR = { id: 'c-par', name: 'PORTO ALTO RESORT' }
const GRAMADO = ['DIA', 'NOITE', 'CASA LUGANO', 'HORTÊNSIAS', 'LUGUITO'].map((n) => ({
  id: `u-${n.toLowerCase().replace(' ', '-')}`,
  name: `GRAMADO - ${n}`,
}))
const UMA_SALA: Membership[] = [{ company: PAR, allUnits: false, units: [GRAMADO[0]] }]
const CINCO_SALAS: Membership[] = [{ company: PAR, allUnits: false, units: GRAMADO }]

// Conta central NÃO-Pagana com `canIssueVouchers`: só emite para PJ.
function central(memberships: Membership[]): User {
  return {
    ...paganaUser({ capabilities: withCapabilities() }),
    id: 'u-central',
    pagana: false,
    permissions: ['canIssueVouchers'],
    memberships,
  }
}

function paganaIssuer(overrides: Partial<User> = {}): User {
  return paganaUser({
    ...overrides,
    permissions: overrides.permissions ?? ['canIssueVouchers', 'canGenerateCorporateGifts'],
  })
}

function mockCatalogoDeEmpresas() {
  const empresa = (id: string, name: string, acronym: string | null) => ({
    id,
    name,
    acronym,
    document: null,
    tseId: null,
    policy: { status: 'ACTIVE', syncVouchers: true, sendIssuedEmail: false, syncFrom: null },
    policyRow: null,
    scopeEntry: { included: false, wholeCompany: false, syncFrom: null },
    createdAt: '',
    updatedAt: '',
  })
  vi.mocked(listCompanies).mockResolvedValue({
    items: [empresa(PAR.id, PAR.name, 'PAR'), empresa('c-gts', 'GAV TIMESHARE', null)],
    total: 2,
    limit: 200,
    offset: 0,
  })
}

// Uma única sala ativa na empresa: para casal, `useIssueScope` a escolhe em
// silêncio e o modal não pergunta "Sala de vendas".
function mockUmaSalaAtivaNoCatalogo() {
  vi.mocked(listCompanyUnits).mockResolvedValue({
    items: [
      {
        ...GRAMADO[0],
        companyId: PAR.id,
        address: null,
        cityText: 'Gramado',
        cityId: null,
        city: null,
        active: true,
        activatable: true,
        policy: { status: 'ACTIVE', syncVouchers: true, sendIssuedEmail: false, syncFrom: null },
        tseId: null,
        policyRow: null,
        scopeEntry: { included: false, syncFrom: null, syncFromInherited: false },
        createdAt: '',
        updatedAt: '',
      },
    ],
    total: 1,
    limit: 200,
    offset: 0,
  })
}

// A página não monta o <Toaster/> do sonner nestes testes, então
// `notify.*` é mockado direto — o jeito de verificar "disparou o toast" sem
// depender de portal nenhum estar de pé.
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

// Abre o editor da linha cujo nome é `nome`, clicando no botão "Editar
// Beneficiário" DENTRO daquela linha — necessário porque PJ e casal em
// CONFLICT também têm um botão com o mesmo aria-label em suas linhas.
async function abrirEditor(nome: string) {
  const nomeCell = await screen.findByText(nome)
  const linha = nomeCell.closest('tr')
  if (!linha) throw new Error('linha da tabela não encontrada')
  fireEvent.click(within(linha).getByLabelText('Editar Beneficiário'))
  await screen.findByRole('heading', { name: TITULO_EDITOR })
}

// Título do modal de edição, que agora é por página: "Editar PJ",
// "Editar casal", "Editar funcionário".
const TITULO_EDITOR = /^Editar (PJ|casal|funcionário)$/

// Abre o modal de emissão da linha `nome` e deixa o único benefício que o
// picker devolve pronto para ser escolhido.
async function abrirEmissao(nome: string) {
  vi.mocked(listBenefits).mockResolvedValue({
    items: [issuableBenefit],
    total: 1,
    limit: 10,
    offset: 0,
  })

  const nomeCell = await screen.findByText(nome)
  const linha = nomeCell.closest('tr')
  if (!linha) throw new Error('linha da tabela não encontrada')
  fireEvent.click(within(linha).getByLabelText('Emitir Voucher (QR Code)'))
  await screen.findByRole('heading', { name: 'Emitir Voucher' })
}

async function escolherOpcao(
  user: ReturnType<typeof userEvent.setup>,
  campo: string,
  opcao: RegExp,
) {
  const input = screen.getByLabelText(campo)
  // Reclica até ESTE combobox abrir: logo depois de escolher o benefício, o
  // combobox dele (`immediate`) pode reabrir ao receber o foco de volta, e o
  // clique seguinte no próximo campo só fecha aquela lista em vez de abrir
  // esta — era a origem da intermitência dos testes de emissão.
  await waitFor(async () => {
    if (input.getAttribute('aria-expanded') !== 'true') await user.click(input)
    expect(input).toHaveAttribute('aria-expanded', 'true')
  })
  await user.click(await screen.findByRole('option', { name: opcao }))
}

const botaoEmitir = () => screen.getByRole('button', { name: 'Emitir Voucher' })

// Abre o modal de emissão da linha `nome`, escolhe o único benefício que o
// picker devolve e clica em "Emitir Voucher". O `paganaUser` de fábrica não
// tem vínculo — como a conta Pagana real de staging —, então o modal pergunta
// a empresa no catálogo e o helper escolhe uma; para casal, a única sala
// ativa dela vai sozinha.
async function emitirVoucher(nome: string) {
  const user = userEvent.setup()
  mockCatalogoDeEmpresas()
  mockUmaSalaAtivaNoCatalogo()
  await abrirEmissao(nome)

  // A toolbar da lista também tem comboboxes; o do modal é o de benefício.
  await escolherOpcao(user, 'Selecione o Benefício', /Jantar Executivo/)
  await escolherOpcao(user, 'Empresa', /PORTO ALTO RESORT/)
  await user.click(botaoEmitir())
}

// Troca a lista mockada por exatamente estas linhas (o `beforeEach` volta
// para a lista mista no teste seguinte).
function listaSo(...items: Beneficiary[]) {
  vi.mocked(listBeneficiaries).mockImplementation(() =>
    Promise.resolve({ items, total: items.length, limit: 10, offset: 0 }),
  )
}

describe('BeneficiaryList', () => {
  beforeEach(() => {
    // Testes de preset trocam a implementação; `clearAllMocks` não a desfaz.
    vi.mocked(listBeneficiaries).mockImplementation(listaMista)
    // Um `mock*Once` não consumido por um teste que falhou vazaria para o
    // seguinte: `clearAllMocks` não esvazia essa fila.
    vi.mocked(updateBeneficiary).mockReset()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('emissão de voucher', () => {
    // O bug de 17/09: o modal da linha mandava só beneficiário + benefício, e a
    // API respondia 422 ISSUER_COMPANY_REQUIRED para a conta Pagana sem vínculo
    // — sem nenhum lugar no modal para escolher a empresa. É o MESMO modal de
    // "Novo Voucher", com as mesmas perguntas.
    it('Pagana sem vínculo, PJ da linha: pergunta "Empresa" no catálogo e manda issuerCompanyId', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValueOnce(issuedVoucher)
      mockCatalogoDeEmpresas()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaIssuer(),
      })

      await abrirEmissao(companyNoEmailBeneficiary.name)
      await escolherOpcao(user, 'Selecione o Benefício', /Jantar Executivo/)

      expect(await screen.findByLabelText('Empresa')).toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Empresa', /GAV TIMESHARE/)
      expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(vi.mocked(issueVoucher).mock.calls[0][0]).toEqual({
        beneficiaryId: companyNoEmailBeneficiary.id,
        benefitId: issuableBenefit.id,
        origin: 'INTERNAL',
        issuerCompanyId: 'c-gts',
      })
      expect(listCompanyUnits).not.toHaveBeenCalled()
    })

    it('Pagana com 5 salas, casal da linha: exige "Sala de vendas" e manda salesUnitId', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValueOnce(issuedVoucher)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaIssuer({ memberships: CINCO_SALAS }),
      })

      await abrirEmissao(syncedBeneficiary.name)
      await escolherOpcao(user, 'Selecione o Benefício', /Jantar Executivo/)

      expect(screen.queryByLabelText(/Empresa/)).not.toBeInTheDocument()
      expect(await screen.findByLabelText('Sala de vendas')).toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Sala de vendas', /LUGUITO/)
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(vi.mocked(issueVoucher).mock.calls[0][0]).toEqual({
        beneficiaryId: syncedBeneficiary.id,
        benefitId: issuableBenefit.id,
        origin: 'INTERNAL',
        salesUnitId: 'u-luguito',
      })
    })

    it('Pagana com 1 sala, casal da linha: nada é perguntado e salesUnitId vai sozinho', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValueOnce(issuedVoucher)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaIssuer({ memberships: UMA_SALA }),
      })

      await abrirEmissao(syncedBeneficiary.name)
      await escolherOpcao(user, 'Selecione o Benefício', /Jantar Executivo/)

      expect(screen.queryByLabelText(/Empresa/)).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(vi.mocked(issueVoucher).mock.calls[0][0]).toMatchObject({ salesUnitId: 'u-dia' })
    })

    it('botão "Emitir Voucher (QR Code)" só aparece para quem emite diretamente', async () => {
      // Central SEM canIssueVouchers: o botão não existe — antes aparecia para
      // qualquer conta e a recusa só vinha da API (403), depois de escolher
      // o benefício.
      const { unmount } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />,
        {
          user: { ...central(UMA_SALA), permissions: ['canManageMasterData'] },
        },
      )
      await screen.findByText(syncedBeneficiary.name)
      expect(screen.queryByLabelText('Emitir Voucher (QR Code)')).not.toBeInTheDocument()
      unmount()

      // Conta de PARCEIRO com a permissão: o fluxo dela é outro (D11).
      const { unmount: unmount2 } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />,
        {
          user: { ...central(UMA_SALA), establishmentId: 'est-1' },
        },
      )
      await screen.findByText(syncedBeneficiary.name)
      expect(screen.queryByLabelText('Emitir Voucher (QR Code)')).not.toBeInTheDocument()
      unmount2()

      // Pagana: um botão por linha, casal incluído.
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaIssuer(),
      })
      await screen.findByText(syncedBeneficiary.name)
      expect(screen.getAllByLabelText('Emitir Voucher (QR Code)')).toHaveLength(6)
    })

    it('conta não-Pagana: linhas de casal não ganham o botão — só a Pagana emite casal', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: {
          ...central(UMA_SALA),
          permissions: ['canIssueVouchers', 'canGenerateCorporateGifts'],
        },
      })

      await screen.findByText(syncedBeneficiary.name)
      // 6 linhas na lista, 2 PJ: só elas têm o botão.
      const botoes = screen.getAllByLabelText('Emitir Voucher (QR Code)')
      expect(botoes).toHaveLength(2)
      for (const botao of botoes) {
        const linha = botao.closest('tr')
        expect(linha).toHaveTextContent(/Padaria Bela Vista|Mercearia do Zé/)
      }
    })

    // PP-172 (decisão de 24/09): esta tela não manda e-mail nem fala de
    // e-mail — só confirma a emissão. O ticket vai por e-mail pelo envelope
    // da tela de Vouchers ou pelo envio automático; orientar o envelope aqui
    // induziria um reenvio quando o automático estiver ligado.
    it('beneficiário SEM e-mail: não chama send-email e o único toast confirma a emissão sem falar de e-mail', async () => {
      vi.mocked(issueVoucher).mockResolvedValueOnce(issuedVoucher)

      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaIssuer({ capabilities: withCapabilities() }),
      })

      await emitirVoucher(companyNoEmailBeneficiary.name)

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith(
          'Voucher emitido com sucesso!',
          'Voucher #K7M2QX gerado para ' + companyNoEmailBeneficiary.name + '.',
        ),
      )
      expect(notify.success).toHaveBeenCalledTimes(1)
      // A operação deu certo: nenhum toast negativo, nem por falta de e-mail
      // cadastrado — o `<Toaster expand={false}>` só deixa o mais recente
      // legível, e um warning por cima do sucesso leria como falha.
      expect(notify.warning).not.toHaveBeenCalled()
      expect(notify.error).not.toHaveBeenCalled()
      expect(sendVoucherEmail).not.toHaveBeenCalled()
      await waitFor(() =>
        expect(screen.queryByRole('heading', { name: 'Emitir Voucher' })).not.toBeInTheDocument(),
      )
    })

    it('beneficiário COM e-mail: não chama send-email e o único toast confirma a emissão sem falar de e-mail', async () => {
      vi.mocked(issueVoucher).mockResolvedValueOnce(issuedVoucher)

      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaIssuer({ capabilities: withCapabilities() }),
      })

      await emitirVoucher(syncedBeneficiary.name)

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith(
          'Voucher emitido com sucesso!',
          'Voucher #K7M2QX gerado para ' + syncedBeneficiary.name + '.',
        ),
      )
      // Nem "E-mail enfileirado!" nem aviso de falha de envio: o único toast
      // é o da emissão, com o texto exato acima (sem e-mail nem envelope).
      expect(notify.success).toHaveBeenCalledTimes(1)
      expect(notify.warning).not.toHaveBeenCalled()
      expect(notify.error).not.toHaveBeenCalled()
      expect(sendVoucherEmail).not.toHaveBeenCalled()
      await waitFor(() =>
        expect(screen.queryByRole('heading', { name: 'Emitir Voucher' })).not.toBeInTheDocument(),
      )
    })

    it('422 BENEFIT_NOT_ELIGIBLE_FOR_KIND vira "Benefício não elegível" nomeando o tipo', async () => {
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({
          message: 'A API respondeu com status 422',
          status: 422,
          code: 'BENEFIT_NOT_ELIGIBLE_FOR_KIND',
        }),
      )

      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaIssuer({ capabilities: withCapabilities() }),
      })

      await emitirVoucher(companyNoEmailBeneficiary.name)

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Benefício não elegível',
          expect.stringContaining('PJ'),
        ),
      )
      expect(notify.success).not.toHaveBeenCalled()
      // O modal fica aberto para o operador trocar o benefício.
      expect(screen.getByRole('heading', { name: 'Emitir Voucher' })).toBeInTheDocument()
    })

    it('erro sem código nunca mostra "A API respondeu com status N" ao operador', async () => {
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({ message: 'A API respondeu com status 500', status: 500 }),
      )

      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaIssuer({ capabilities: withCapabilities() }),
      })

      await emitirVoucher(companyNoEmailBeneficiary.name)

      await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
      const [, description] = vi.mocked(notify.error).mock.calls[0]
      expect(description).not.toMatch(/A API respondeu/)
    })
  })

  it('mostra "Sincronizando com o TSE" para uma linha PENDING', async () => {
    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText('Sincronizando com o TSE')).toBeInTheDocument()
  })

  it('PJ em CONFLICT mostra "Falhou: <erro>" e "Tentar de novo" abre o editor PJ', async () => {
    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText('Falhou: ALGUM_ERRO_PJ')).toBeInTheDocument()

    const botao = screen.getByRole('button', { name: /tentar de novo/i })
    fireEvent.click(botao)

    // Confirma que abriu o ramo PJ do editor, não só "algum modal" — é o
    // campo PJ-shaped que pegaria a regressão se o guard de `kind` sumisse.
    expect(await screen.findByRole('heading', { name: TITULO_EDITOR })).toBeInTheDocument()
    // Escopo no formulário: a lista PJ também tem a coluna "Classificação".
    const editor = screen.getByRole('button', { name: 'Salvar' }).closest('form')
    if (!editor) throw new Error('formulário do editor não encontrado')
    expect(within(editor).getByText('Razão social')).toBeInTheDocument()
    expect(within(editor).getByText('Classificação')).toBeInTheDocument()
  })

  it('casal em CONFLICT mostra "Falhou: <erro>" mas SEM "Tentar de novo" sem coupleWriteThrough', async () => {
    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    const selo = await screen.findByText('Falhou: COUPLE_PHONE_NOT_BRAZILIAN')
    const linha = selo.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')

    // Sem a capability, o mesmo gate do "Editar" de casal esconde o retry:
    // reabrir um editor cujo "Salvar" está escondido não ajuda o operador.
    expect(within(linha).queryByRole('button', { name: /tentar de novo/i })).not.toBeInTheDocument()
  })

  it('casal em CONFLICT mostra "Tentar de novo" com coupleWriteThrough, e reabre o editor de casal', async () => {
    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    const selo = await screen.findByText('Falhou: COUPLE_PHONE_NOT_BRAZILIAN')
    const linha = selo.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')

    fireEvent.click(within(linha).getByRole('button', { name: /tentar de novo/i }))

    // Confirma que abriu o ramo de CASAL do editor (Parceiro 1/2), não o PJ.
    expect(await screen.findByRole('heading', { name: TITULO_EDITOR })).toBeInTheDocument()
    expect(screen.getByText('Parceiro 1')).toBeInTheDocument()
    expect(screen.getByText('Parceiro 2')).toBeInTheDocument()
  })

  it('botão "Editar" de casal só aparece com a capability coupleWriteThrough', async () => {
    const { unmount } = renderWithProviders(
      <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />,
      {
        user: paganaUser({ capabilities: withCapabilities() }),
      },
    )
    const nomeCellSemCapability = await screen.findByText(syncedBeneficiary.name)
    const linhaSemCapability = nomeCellSemCapability.closest('tr')
    if (!linhaSemCapability) throw new Error('linha da tabela não encontrada')
    expect(
      within(linhaSemCapability).queryByLabelText('Editar Beneficiário'),
    ).not.toBeInTheDocument()
    unmount()

    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })
    const nomeCellComCapability = await screen.findByText(syncedBeneficiary.name)
    const linhaComCapability = nomeCellComCapability.closest('tr')
    if (!linhaComCapability) throw new Error('linha da tabela não encontrada')
    expect(within(linhaComCapability).getByLabelText('Editar Beneficiário')).toBeInTheDocument()
  })

  it('casal INTERNAL não ganha "Editar" nem com coupleWriteThrough ligado', async () => {
    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    // Um casal nascido no Elo não tem caminho de escrita: o backend só entra
    // no write-through quando a proveniência é TSE, e o casal INTERNAL cai no
    // `assertOnlyEloOwnedFields` com lista VAZIA de campos do Elo — todo save
    // seria 409 aparecendo como "Não foi possível atualizar o beneficiário".
    const nomeCell = await screen.findByText(internalCoupleBeneficiary.name)
    const linha = nomeCell.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')
    expect(within(linha).queryByLabelText('Editar Beneficiário')).not.toBeInTheDocument()
  })

  it('editor de PJ continua acessível independente de coupleWriteThrough (comportamento intocado)', async () => {
    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
      // Só `coupleWriteThrough`, de propósito: se o Editar de PJ passasse a
      // depender de alguma capability nova por engano, este teste pegaria.
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })
    const nomeCell = await screen.findByText(companyConflictBeneficiary.name)
    const linha = nomeCell.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')
    expect(within(linha).getByLabelText('Editar Beneficiário')).toBeInTheDocument()
  })

  it('editor de casal mostra "Nome" desabilitado e os campos de parceiro', async () => {
    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    await abrirEditor(syncedBeneficiary.name)

    const nomeInput = screen.getByLabelText('Nome') as HTMLInputElement
    expect(nomeInput).toBeDisabled()
    expect(nomeInput.value).toBe(syncedBeneficiary.name)
    expect(screen.getByText('Parceiro 1')).toBeInTheDocument()
    expect(screen.getByText('Parceiro 2')).toBeInTheDocument()
  })

  it('salvar o editor de casal dispara o toast de write-through, fecha o modal e não manda "name" no PATCH', async () => {
    vi.mocked(updateBeneficiary).mockResolvedValueOnce({
      ...syncedBeneficiary,
      sync: { status: 'PENDING', requestedAt: '2026-01-01T00:00:00.000Z', error: null },
    })

    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    await abrirEditor(syncedBeneficiary.name)
    fireEvent.change(screen.getByPlaceholderText('(62) 99999-0000'), {
      target: { value: '(62) 99999-0000' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() => expect(updateBeneficiary).toHaveBeenCalledTimes(1))
    const [, body] = vi.mocked(updateBeneficiary).mock.calls[0]
    // A asserção que de fato protege contra o 400 COUPLE_NAME_IS_DERIVED:
    // `name` nunca pode ir no corpo, mesmo sem o operador ter mudado nada.
    expect(body).not.toHaveProperty('name')
    expect(body.phone).toBe('+5562999990000')
    // Só o telefone foi tocado: e-mail e nomes de parceiro têm que ficar
    // AUSENTES, não `null` — no PATCH parcial do elo-api ausente é "não
    // mexe" e `null` é "apaga a coluna no TSE".
    expect(body).not.toHaveProperty('email')
    expect(body).not.toHaveProperty('coupleProfile')

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith('Enviado ao TSE, aguardando confirmação'),
    )
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: TITULO_EDITOR })).not.toBeInTheDocument(),
    )

    // A tese da branch: o valor digitado NÃO vira verdade na tela. Não há
    // update otimista — a linha continua mostrando o que o Elo espelha hoje
    // (telefone ainda nulo, logo "—") até o TSE devolver o valor novo.
    const linha = (await screen.findByText(syncedBeneficiary.name)).closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')
    expect(within(linha).queryByText('+5562999990000')).not.toBeInTheDocument()
    expect(within(linha).queryByText('(62) 99999-0000')).not.toBeInTheDocument()
    expect(within(linha).getByText('—')).toBeInTheDocument()
  })

  it('salvar sem ter mudado nada não dispara PATCH nenhum — só fecha o editor', async () => {
    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    await abrirEditor(syncedBeneficiary.name)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    // Um PATCH aqui mandaria `phone: null` (o campo nasce vazio porque o Elo
    // ainda não tem o celular) e ZERARIA as duas colunas de celular no TSE.
    await waitFor(() =>
      expect(notify.warning).toHaveBeenCalledWith('Nada a atualizar', expect.any(String)),
    )
    expect(updateBeneficiary).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.queryByRole('heading', { name: TITULO_EDITOR })).not.toBeInTheDocument(),
    )
  })

  // As recusas do write-through de casal têm código e ação corretiva
  // própria (`couple-write-through.service.ts`); antes todas viravam o mesmo
  // "Não foi possível atualizar o beneficiário".
  describe('editor de casal — recusas do TSE', () => {
    async function salvarComErro(err: ApiError) {
      vi.mocked(updateBeneficiary).mockRejectedValueOnce(err)

      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
      })

      await abrirEditor(syncedBeneficiary.name)
      fireEvent.change(screen.getByPlaceholderText('(62) 99999-0000'), {
        target: { value: '(62) 99999-0000' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
      await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
      return vi.mocked(notify.error).mock.calls[0]
    }

    it('503 TSE_WRITE_UNAVAILABLE diz que nada foi gravado e que é para tentar de novo', async () => {
      const [title, description] = await salvarComErro(
        new ApiError({
          message: 'A API respondeu com status 503',
          status: 503,
          code: 'TSE_WRITE_UNAVAILABLE',
        }),
      )

      expect(title).toBe('TSE indisponível')
      expect(description).toMatch(/tente (de novo|novamente)/i)
      // O editor continua aberto: repetir é a ação correta.
      expect(screen.getByRole('heading', { name: TITULO_EDITOR })).toBeInTheDocument()
    })

    it('502 TSE_WRITE_REJECTED carrega o detalhe que o gav-tse devolveu', async () => {
      const [title, description] = await salvarComErro(
        new ApiError({
          message: 'A API respondeu com status 502',
          status: 502,
          code: 'TSE_WRITE_REJECTED',
          serverMessage: 'gav-tse: casal não encontrado',
        }),
      )

      expect(title).toBe('TSE recusou a alteração')
      expect(description).toContain('gav-tse: casal não encontrado')
    })

    it('400 COUPLE_PHONE_NOT_BRAZILIAN aponta o telefone', async () => {
      const [, description] = await salvarComErro(
        new ApiError({
          message: 'A API respondeu com status 400',
          status: 400,
          code: 'COUPLE_PHONE_NOT_BRAZILIAN',
        }),
      )

      expect(description).toMatch(/telefone/i)
    })

    it('409 TSE_OWNED_RESOURCE_READ_ONLY explica que a edição local está desligada', async () => {
      const [, description] = await salvarComErro(
        new ApiError({
          message: 'A API respondeu com status 409',
          status: 409,
          code: 'TSE_OWNED_RESOURCE_READ_ONLY',
        }),
      )

      expect(description).toMatch(/edição local está desligada/i)
    })
  })

  it('telefone inválido no editor de casal é rejeitado antes de qualquer request', async () => {
    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    await abrirEditor(syncedBeneficiary.name)
    fireEvent.change(screen.getByPlaceholderText('(62) 99999-0000'), {
      target: { value: '123' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith('Telefone inválido', expect.any(String)),
    )
    expect(updateBeneficiary).not.toHaveBeenCalled()
  })

  it('não mostra selo novo nem botão para uma linha SYNCED', async () => {
    renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    // A tela tem outras linhas PENDING/CONFLICT também, então a ausência
    // precisa ser verificada DENTRO da linha SYNCED, não na página inteira.
    const nomeCell = await screen.findByText(syncedBeneficiary.name)
    const linha = nomeCell.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')

    expect(within(linha).queryByText('Sincronizando com o TSE')).not.toBeInTheDocument()
    expect(within(linha).queryByText(/^Falhou/)).not.toBeInTheDocument()
    expect(within(linha).queryByRole('button', { name: /tentar de novo/i })).not.toBeInTheDocument()
  })

  describe('presets (PP-100)', () => {
    const ultimaConsulta = () => vi.mocked(listBeneficiaries).mock.calls.at(-1)![0]!

    const cabecalhos = () => screen.getAllByRole('columnheader').map((th) => th.textContent?.trim())

    it('PJ envia kind=COMPANY e classification PARTNER+UNKNOWN', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
      expect(ultimaConsulta()).toMatchObject({
        kind: 'COMPANY',
        classification: ['PARTNER', 'UNKNOWN'],
      })
    })

    it('funcionários envia classification EMPLOYEE', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />, {
        user: paganaUser(),
      })
      await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
      expect(ultimaConsulta()).toMatchObject({ kind: 'COMPANY', classification: ['EMPLOYEE'] })
    })

    it('casais envia só kind=COUPLE, sem classification', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaUser(),
      })
      await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
      expect(ultimaConsulta()).toMatchObject({ kind: 'COUPLE' })
      expect(ultimaConsulta().classification).toBeUndefined()
    })

    it('filtro "A classificar" na URL substitui a lista do preset', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
        initialEntries: ['/brindes/pj?classification=UNKNOWN'],
      })
      await waitFor(() =>
        expect(ultimaConsulta()).toMatchObject({ kind: 'COMPANY', classification: ['UNKNOWN'] }),
      )
      // O filtro opcional aparece como chip (é da URL); o preset não.
      expect(
        screen.getByRole('button', { name: 'Remover filtro Classificação' }),
      ).toBeInTheDocument()
    })

    it('classification fora do preset na URL é ignorada', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
        initialEntries: ['/brindes/pj?classification=EMPLOYEE'],
      })
      await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
      // Nenhuma consulta, nem a primeira, saiu com o valor da URL.
      for (const [p] of vi.mocked(listBeneficiaries).mock.calls) {
        expect(p?.classification).toEqual(['PARTNER', 'UNKNOWN'])
      }
    })

    it('classification fora do preset na URL não vira chip', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
        initialEntries: ['/brindes/pj?classification=EMPLOYEE'],
      })
      await screen.findByText(companyNoEmailBeneficiary.name)
      // O chip existe por um instante (o router aplica a limpeza da URL numa
      // transição) e some quando o effect remove o parâmetro.
      await waitFor(() =>
        expect(
          screen.queryByRole('button', { name: 'Remover filtro Classificação' }),
        ).not.toBeInTheDocument(),
      )
      expect(screen.queryByText(/Classificação: /)).not.toBeInTheDocument()
      expect(screen.queryByText('EMPLOYEE')).not.toBeInTheDocument()
    })

    it('limpar a classification fora do preset não muda a página do link', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
        initialEntries: ['/brindes/pj?classification=EMPLOYEE&page=3'],
      })
      await screen.findByText(companyNoEmailBeneficiary.name)
      await waitFor(() =>
        expect(
          screen.queryByRole('button', { name: 'Remover filtro Classificação' }),
        ).not.toBeInTheDocument(),
      )
      // Toda consulta, antes e depois da limpeza, é da página 3.
      for (const [p] of vi.mocked(listBeneficiaries).mock.calls) {
        expect(p).toMatchObject({ offset: 20 })
      }
    })

    it('kind da URL é ignorado: vale o do preset', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaUser(),
        initialEntries: ['/brindes/casais?kind=COMPANY&classification=PARTNER'],
      })
      await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
      expect(ultimaConsulta()).toMatchObject({ kind: 'COUPLE' })
      expect(ultimaConsulta().classification).toBeUndefined()
    })

    // A busca vive na URL como `q` (useListState) e sai para a API como
    // `search`.
    it('busca da URL é enviada e aparece no campo', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaUser(),
        initialEntries: ['/brindes/casais?q=maria'],
      })
      await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
      expect(ultimaConsulta()).toMatchObject({ kind: 'COUPLE', search: 'maria' })
      expect(screen.getByPlaceholderText('Pesquisar por nome, e-mail ou telefone...')).toHaveValue(
        'maria',
      )
    })

    it('preset não vira chip removível', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaUser(),
      })
      await screen.findByText(syncedBeneficiary.name)
      expect(screen.queryByRole('button', { name: /remover filtro/i })).not.toBeInTheDocument()
      // Sem filtro opcional em casais: nem o botão "Filtros" aparece.
      expect(screen.queryByRole('button', { name: /filtros/i })).not.toBeInTheDocument()
      // As abas de tipo antigas (Todos / Casal / PJ) sumiram. O único botão
      // "Casal" que sobra é o de ordenação no cabeçalho da coluna.
      for (const aba of ['Todos', 'Casal', 'PJ', 'COUPLE']) {
        const foraDoCabecalho = screen
          .queryAllByRole('button', { name: aba })
          .filter((botao) => !botao.closest('th'))
        expect(foraDoCabecalho).toHaveLength(0)
      }
      expect(screen.queryByText('COUPLE')).not.toBeInTheDocument()
    })

    it('PJ sem filtro na URL também não mostra chip do preset', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      await screen.findByText(companyNoEmailBeneficiary.name)
      expect(screen.queryByRole('button', { name: /remover filtro/i })).not.toBeInTheDocument()
    })

    it('título mostra o total formatado', async () => {
      vi.mocked(listBeneficiaries).mockImplementation(() =>
        Promise.resolve({ items: [syncedBeneficiary], total: 1284, limit: 10, offset: 0 }),
      )
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaUser(),
      })
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Casais (1.284)' }),
      ).toBeInTheDocument()
      expect(screen.getByText('Casais sincronizados do TSE.')).toBeInTheDocument()
      // Casais mantém o selo de origem.
      expect(screen.getByText('Sincronizado do TSE')).toBeInTheDocument()
    })

    it('título sem total enquanto carrega', async () => {
      vi.mocked(listBeneficiaries).mockImplementation(() => new Promise(() => {}))
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaUser(),
      })
      await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Casais$/)
    })

    it('PJ e funcionários: título do preset e sem o selo "Sincronizado do TSE"', async () => {
      const { unmount } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />,
        { user: paganaUser() },
      )
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Prestadores PJ (6)' }),
      ).toBeInTheDocument()
      expect(screen.queryByText('Sincronizado do TSE')).not.toBeInTheDocument()
      unmount()

      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />, {
        user: paganaUser(),
      })
      expect(
        await screen.findByRole('heading', { level: 1, name: 'Funcionários (6)' }),
      ).toBeInTheDocument()
      expect(screen.getByText('Funcionários da GAV que recebem brinde.')).toBeInTheDocument()
      expect(screen.queryByText('Sincronizado do TSE')).not.toBeInTheDocument()
    })

    it('colunas seguem o preset, na ordem do preset', async () => {
      listaSo(companyNoEmailBeneficiary)
      const { unmount } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />,
        { user: paganaUser() },
      )
      await screen.findByText(companyNoEmailBeneficiary.name)
      expect(cabecalhos()).toEqual([
        'Nome',
        'CNPJ',
        'Classificação',
        'Telefone',
        'Sincronização',
        'Ações',
      ])
      unmount()

      listaSo(syncedBeneficiary)
      const { unmount: unmount2 } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />,
        { user: paganaUser() },
      )
      await screen.findByText(syncedBeneficiary.name)
      expect(cabecalhos()).toEqual(['Casal', 'Telefone', 'Sincronização', 'Ações'])
      unmount2()

      listaSo(employeeBeneficiary)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />, {
        user: paganaUser(),
      })
      await screen.findByText(employeeBeneficiary.name)
      expect(cabecalhos()).toEqual(['Nome', 'Documento', 'Sincronização', 'Ações'])
      const linha = screen.getByText(employeeBeneficiary.name).closest('tr')
      if (!linha) throw new Error('linha da tabela não encontrada')
      expect(within(linha).getByText('123.456.789-00')).toBeInTheDocument()
    })

    it('coluna Classificação: "A classificar" para UNKNOWN e "Parceiro" para PARTNER', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      const linhaUnknown = (await screen.findByText(companyConflictBeneficiary.name)).closest('tr')
      const linhaPartner = screen.getByText(companyNoEmailBeneficiary.name).closest('tr')
      if (!linhaUnknown || !linhaPartner) throw new Error('linha da tabela não encontrada')
      expect(within(linhaUnknown).getByText('A classificar')).toBeInTheDocument()
      expect(within(linhaPartner).getByText('Parceiro')).toBeInTheDocument()
      // Sem documento cadastrado, a coluna CNPJ mostra "—".
      expect(within(linhaPartner).getAllByText('—').length).toBeGreaterThan(0)
    })

    it('filtro opcional de classificação só existe em PJ, com Parceiro / A classificar', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      await screen.findByText(companyNoEmailBeneficiary.name)
      await user.click(screen.getByRole('button', { name: /filtros/i }))
      await user.click(screen.getByLabelText('Classificação'))
      expect(await screen.findByRole('option', { name: 'Parceiro' })).toBeInTheDocument()
      expect(screen.getByRole('option', { name: 'A classificar' })).toBeInTheDocument()
      expect(screen.queryByRole('option', { name: /funcionário/i })).not.toBeInTheDocument()
    })

    it('casais não tem botão "Novo"', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaUser({ capabilities: withCapabilities('beneficiaryWrites') }),
      })
      await screen.findByText(syncedBeneficiary.name)
      // `^`: o "Tentar de novo" das linhas em CONFLICT não conta.
      expect(screen.queryByRole('button', { name: /^novo/i })).not.toBeInTheDocument()
    })

    it('PJ tem "Novo PJ" e o formulário não oferece escolher casal', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser({ capabilities: withCapabilities('beneficiaryWrites') }),
      })
      await screen.findByText(companyNoEmailBeneficiary.name)
      fireEvent.click(screen.getByRole('button', { name: /novo pj/i }))

      const form = (await screen.findByRole('button', { name: 'Salvar' })).closest('form')
      if (!form) throw new Error('formulário não encontrado')
      expect(within(form).queryByRole('button', { name: 'Casal' })).not.toBeInTheDocument()
      expect(within(form).queryByText('Tipo')).not.toBeInTheDocument()
      expect(within(form).queryByText('Primeiro nome do casal')).not.toBeInTheDocument()
      // Só o formulário PJ, com a classificação do preset pré-preenchida.
      expect(within(form).getByText('CNPJ / CPF')).toBeInTheDocument()
      expect(within(form).getByText('Razão social')).toBeInTheDocument()
      // UNKNOWN pré-preenchido, com o mesmo rótulo do selo e do filtro.
      expect(within(form).getByDisplayValue('A classificar')).toBeInTheDocument()
    })

    it('"Novo funcionário" cria COMPANY com classification EMPLOYEE', async () => {
      const { createBeneficiary } = await import('../api/beneficiaries-api')
      vi.mocked(createBeneficiary).mockResolvedValueOnce(employeeBeneficiary)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />, {
        user: paganaUser({ capabilities: withCapabilities('beneficiaryWrites') }),
      })
      await screen.findByText(companyNoEmailBeneficiary.name)
      fireEvent.click(screen.getByRole('button', { name: /novo funcionário/i }))

      fireEvent.change(await screen.findByPlaceholderText('Nome do beneficiário'), {
        target: { value: 'Joana Funcionária' },
      })
      fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))

      await waitFor(() => expect(createBeneficiary).toHaveBeenCalledTimes(1))
      expect(vi.mocked(createBeneficiary).mock.calls[0][0]).toEqual({
        kind: 'COMPANY',
        name: 'Joana Funcionária',
        email: undefined,
        phone: undefined,
        companyProfile: { document: null, legalName: null, classification: 'EMPLOYEE' },
      })
      // O toast nomeia a lista ("Funcionário"), não o genérico "Beneficiário"
      // que a UI deixou de usar neste preset.
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith(
          'Funcionário cadastrado',
          'O cadastro foi adicionado com sucesso.',
        ),
      )
    })

    it('emitir voucher de casal só para Pagana; em PJ aparece para conta central com canIssueVouchers', async () => {
      // Casais, conta central: nenhuma linha ganha o botão.
      listaSo(syncedBeneficiary)
      const { unmount } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />,
        { user: central(UMA_SALA) },
      )
      await screen.findByText(syncedBeneficiary.name)
      expect(screen.queryByLabelText('Emitir Voucher (QR Code)')).not.toBeInTheDocument()
      unmount()

      // Casais, Pagana: o botão aparece.
      const { unmount: unmount2 } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />,
        { user: paganaIssuer() },
      )
      await screen.findByText(syncedBeneficiary.name)
      expect(screen.getAllByLabelText('Emitir Voucher (QR Code)')).toHaveLength(1)
      unmount2()

      // PJ, conta central com canIssueVouchers + canGenerateCorporateGifts
      // (COMPANY exige a segunda flag também): o botão aparece.
      listaSo(companyNoEmailBeneficiary)
      const { unmount: unmount3 } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />,
        {
          user: {
            ...central(UMA_SALA),
            permissions: ['canIssueVouchers', 'canGenerateCorporateGifts'],
          },
        },
      )
      await screen.findByText(companyNoEmailBeneficiary.name)
      expect(screen.getAllByLabelText('Emitir Voucher (QR Code)')).toHaveLength(1)
      unmount3()

      // Funcionários, conta central com as mesmas duas flags: também (é COMPANY).
      listaSo(employeeBeneficiary)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />, {
        user: {
          ...central(UMA_SALA),
          permissions: ['canIssueVouchers', 'canGenerateCorporateGifts'],
        },
      })
      await screen.findByText(employeeBeneficiary.name)
      expect(screen.getAllByLabelText('Emitir Voucher (QR Code)')).toHaveLength(1)
    })
  })

  describe('rótulo de classificação no formulário', () => {
    it('editor de PJ mostra UNKNOWN como "A classificar", igual ao selo', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      await abrirEditor(companyConflictBeneficiary.name)
      const form = screen.getByRole('button', { name: 'Salvar' }).closest('form')
      if (!form) throw new Error('formulário não encontrado')
      const combo = within(form).getByDisplayValue('A classificar')
      expect(within(form).queryByDisplayValue('Não informado')).not.toBeInTheDocument()

      await user.click(combo)
      expect(await screen.findByRole('option', { name: 'A classificar' })).toBeInTheDocument()
      expect(screen.getByRole('option', { name: 'Parceiro' })).toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'Não informado' })).not.toBeInTheDocument()
    })

    // Uma classificação de fora do preset tiraria a linha desta lista sem os
    // cuidados do "Classificar como …" (voltar a página, toast com o destino):
    // o formulário só oferece as classes do preset.
    it('editor de PJ não oferece "Funcionário"', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      await abrirEditor(companyConflictBeneficiary.name)
      const form = screen.getByRole('button', { name: 'Salvar' }).closest('form')
      if (!form) throw new Error('formulário não encontrado')
      await user.click(within(form).getByDisplayValue('A classificar'))
      expect(await screen.findByRole('option', { name: 'Parceiro' })).toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'Funcionário' })).not.toBeInTheDocument()
    })

    it('editor de funcionário só oferece "Funcionário"', async () => {
      const user = userEvent.setup()
      listaSo(employeeBeneficiary)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />, {
        user: paganaUser(),
      })
      await abrirEditor(employeeBeneficiary.name)
      const form = screen.getByRole('button', { name: 'Salvar' }).closest('form')
      if (!form) throw new Error('formulário não encontrado')
      await user.click(within(form).getByDisplayValue('Funcionário'))
      expect(await screen.findByRole('option', { name: 'Funcionário' })).toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'Parceiro' })).not.toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'A classificar' })).not.toBeInTheDocument()
    })

    it('"Novo PJ" oferece só Parceiro / A classificar', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser({ capabilities: withCapabilities('beneficiaryWrites') }),
      })
      await screen.findByText(companyNoEmailBeneficiary.name)
      fireEvent.click(screen.getByRole('button', { name: /novo pj/i }))
      const form = (await screen.findByRole('button', { name: 'Salvar' })).closest('form')
      if (!form) throw new Error('formulário não encontrado')
      await user.click(within(form).getByDisplayValue('A classificar'))
      expect(await screen.findByRole('option', { name: 'Parceiro' })).toBeInTheDocument()
      expect(screen.getByRole('option', { name: 'A classificar' })).toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'Funcionário' })).not.toBeInTheDocument()
    })

    it('"Novo funcionário" oferece só "Funcionário"', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />, {
        user: paganaUser({ capabilities: withCapabilities('beneficiaryWrites') }),
      })
      await screen.findByText(companyNoEmailBeneficiary.name)
      fireEvent.click(screen.getByRole('button', { name: /novo funcionário/i }))
      const form = (await screen.findByRole('button', { name: 'Salvar' })).closest('form')
      if (!form) throw new Error('formulário não encontrado')
      await user.click(within(form).getByDisplayValue('Funcionário'))
      expect(await screen.findByRole('option', { name: 'Funcionário' })).toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'Parceiro' })).not.toBeInTheDocument()
      expect(screen.queryByRole('option', { name: 'A classificar' })).not.toBeInTheDocument()
    })

    it('"Novo funcionário" pré-preenche "Funcionário"', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />, {
        user: paganaUser({ capabilities: withCapabilities('beneficiaryWrites') }),
      })
      await screen.findByText(companyNoEmailBeneficiary.name)
      fireEvent.click(screen.getByRole('button', { name: /novo funcionário/i }))
      const form = (await screen.findByRole('button', { name: 'Salvar' })).closest('form')
      if (!form) throw new Error('formulário não encontrado')
      expect(within(form).getByDisplayValue('Funcionário')).toBeInTheDocument()
    })
  })

  describe('reclassificar (PP-100)', () => {
    const reclassifiedMercearia: Beneficiary = {
      ...companyNoEmailBeneficiary,
      profile: { classification: 'EMPLOYEE', document: null, legalName: null },
    }

    async function abrirReclassificar(
      user: ReturnType<typeof userEvent.setup>,
      nome: string,
      item: string,
    ) {
      const linha = (await screen.findByText(nome)).closest('tr')
      if (!linha) throw new Error('linha da tabela não encontrada')
      await user.click(within(linha).getByRole('button', { name: 'Mais ações', hidden: true }))
      await user.click(screen.getByRole('menuitem', { name: item }))
    }

    it('confirma e envia PATCH só com a classificação; a lista é consultada de novo', async () => {
      const user = userEvent.setup()
      vi.mocked(updateBeneficiary).mockResolvedValueOnce(reclassifiedMercearia)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })

      await abrirReclassificar(user, 'Mercearia do Zé', 'Classificar como funcionário')

      const dialog = screen.getByRole('dialog')
      expect(dialog).toHaveAttribute('aria-modal', 'true')
      expect(dialog).toHaveTextContent('Mercearia do Zé')
      expect(dialog).toHaveTextContent('Funcionários')
      expect(
        within(dialog).getByRole('heading', { name: 'Classificar como funcionário' }),
      ).toBeInTheDocument()
      // O menu fecha quando o item é escolhido.
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()

      const calls = vi.mocked(listBeneficiaries).mock.calls.length
      await user.click(screen.getByRole('button', { name: 'Confirmar' }))

      await waitFor(() =>
        expect(updateBeneficiary).toHaveBeenCalledWith('ben-company-no-email', {
          companyProfile: { classification: 'EMPLOYEE' },
        }),
      )
      expect(updateBeneficiary).toHaveBeenCalledTimes(1)
      await waitFor(() =>
        expect(vi.mocked(listBeneficiaries).mock.calls.length).toBeGreaterThan(calls),
      )
      expect(notify.success).toHaveBeenCalledWith(
        'Classificação atualizada',
        'Mercearia do Zé agora está em Funcionários.',
      )
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('a linha reclassificada sai da lista depois da nova consulta', async () => {
      const user = userEvent.setup()
      listaSo(companyNoEmailBeneficiary, companyConflictBeneficiary)
      vi.mocked(updateBeneficiary).mockImplementationOnce(async () => {
        // A API passou a responder sem a Mercearia (agora é funcionário).
        listaSo(companyConflictBeneficiary)
        return reclassifiedMercearia
      })
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })

      await abrirReclassificar(user, 'Mercearia do Zé', 'Classificar como funcionário')
      await user.click(screen.getByRole('button', { name: 'Confirmar' }))

      await waitFor(() => expect(screen.queryByText('Mercearia do Zé')).not.toBeInTheDocument())
      expect(screen.getByText(companyConflictBeneficiary.name)).toBeInTheDocument()
    })

    it('cancelar não envia nada', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })

      await abrirReclassificar(user, 'Mercearia do Zé', 'Classificar como funcionário')
      await user.click(screen.getByRole('button', { name: 'Cancelar' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

      // Escape também cancela.
      await abrirReclassificar(user, 'Mercearia do Zé', 'Classificar como funcionário')
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(updateBeneficiary).not.toHaveBeenCalled()
    })

    it('Escape e clique fora fecham o menu sem abrir a confirmação', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      await screen.findByText('Mercearia do Zé')
      // Relido a cada uso: a célula é recriada quando o menu abre/fecha.
      const gatilho = () => {
        const linha = screen.getByText('Mercearia do Zé').closest('tr')
        if (!linha) throw new Error('linha da tabela não encontrada')
        return within(linha).getByRole('button', { name: 'Mais ações', hidden: true })
      }

      await user.click(gatilho())
      expect(screen.getByRole('menu')).toBeInTheDocument()
      expect(gatilho()).toHaveAttribute('aria-expanded', 'true')
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      expect(gatilho()).toHaveAttribute('aria-expanded', 'false')

      await user.click(gatilho())
      expect(screen.getByRole('menu')).toBeInTheDocument()
      // O resto da página fica `aria-hidden` enquanto o menu está aberto (o
      // próprio Headless UI isola o fundo) — por isso a consulta inclui
      // elementos ocultos.
      await user.click(screen.getByRole('heading', { level: 1, hidden: true }))
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()

      // O gatilho alterna: um segundo clique nele fecha.
      await user.click(gatilho())
      await user.click(gatilho())
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('Tab a partir do item fecha o menu (o foco sai dele pelo teclado)', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      await screen.findByText('Mercearia do Zé')
      const gatilho = () => {
        const linha = screen.getByText('Mercearia do Zé').closest('tr')
        if (!linha) throw new Error('linha da tabela não encontrada')
        return within(linha).getByRole('button', { name: 'Mais ações', hidden: true })
      }

      gatilho().focus()
      await user.keyboard('{Enter}') // abre, foco vai para o item
      expect(screen.getByRole('menu')).toBeInTheDocument()

      await user.tab() // o item é o único foco do menu; Tab sai dele
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      expect(gatilho()).toHaveAttribute('aria-expanded', 'false')
    })

    it('teclado: Enter no gatilho foca o item; Enter no item abre a confirmação', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      const linha = (await screen.findByText('Mercearia do Zé')).closest('tr')
      if (!linha) throw new Error('linha da tabela não encontrada')
      within(linha).getByRole('button', { name: 'Mais ações', hidden: true }).focus()

      await user.keyboard('{Enter}')
      // Headless UI v2 usa `aria-activedescendant` (o foco de DOM real fica no
      // `role="menu"`) em vez de mover o foco para cada item — padrão ARIA
      // "activedescendant", diferente do que o menu feito à mão fazia.
      const item = screen.getByRole('menuitem', { name: 'Classificar como funcionário' })
      expect(screen.getByRole('menu')).toHaveAttribute('aria-activedescendant', item.id)

      await user.keyboard('{Enter}')
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      const dialog = screen.getByRole('dialog')
      expect(dialog).toHaveTextContent('Mercearia do Zé')
      // O `Dialog` compartilhado (Headless UI) prende o foco nele mesmo ao
      // abrir — não precisamos mais mover o foco à mão para "Cancelar".
      expect(dialog).toContainElement(document.activeElement as HTMLElement)
    })

    // O gatilho é relido a cada uso: a célula é recriada quando o menu muda.
    const gatilhoDe = (nome: string) => {
      const linha = within(screen.getByRole('table')).getByText(nome).closest('tr')
      if (!linha) throw new Error('linha da tabela não encontrada')
      return within(linha).getByRole('button', { name: 'Mais ações', hidden: true })
    }

    it('teclado: Escape na confirmação devolve o foco ao "Mais ações" da linha', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      await screen.findByText('Mercearia do Zé')
      gatilhoDe('Mercearia do Zé').focus()
      await user.keyboard('{Enter}')
      await user.keyboard('{Enter}')
      expect(screen.getByRole('dialog')).toContainElement(document.activeElement as HTMLElement)

      await user.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await waitFor(() => expect(document.activeElement).toBe(gatilhoDe('Mercearia do Zé')))
      expect(updateBeneficiary).not.toHaveBeenCalled()
    })

    it('"Cancelar" também devolve o foco ao "Mais ações" da linha', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      await screen.findByText('Mercearia do Zé')
      gatilhoDe('Mercearia do Zé').focus()
      await user.keyboard('{Enter}')
      await user.keyboard('{Enter}')
      await user.click(screen.getByRole('button', { name: 'Cancelar' }))

      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      await waitFor(() => expect(document.activeElement).toBe(gatilhoDe('Mercearia do Zé')))
      expect(updateBeneficiary).not.toHaveBeenCalled()
    })

    it('teclado: depois de reclassificar, o foco vai para o título da página', async () => {
      const user = userEvent.setup()
      listaSo(companyNoEmailBeneficiary, companyConflictBeneficiary)
      vi.mocked(updateBeneficiary).mockImplementationOnce(async () => {
        listaSo(companyConflictBeneficiary)
        return { ...companyNoEmailBeneficiary }
      })
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      await screen.findByText('Mercearia do Zé')
      gatilhoDe('Mercearia do Zé').focus()
      await user.keyboard('{Enter}')
      await user.keyboard('{Enter}')
      await user.click(screen.getByRole('button', { name: 'Confirmar' }))

      await waitFor(() => expect(screen.queryByText('Mercearia do Zé')).not.toBeInTheDocument())
      // Um frame depois da restauração nativa do Headless UI (que focaria a
      // linha reaproveitada por índice, agora outro beneficiário).
      await waitFor(() =>
        expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 })),
      )
    })

    it('reclassificar a única linha de uma página que não é a primeira volta uma página', async () => {
      const user = userEvent.setup()
      vi.mocked(listBeneficiaries).mockImplementation((params) =>
        Promise.resolve(
          params?.offset === 10
            ? { items: [companyNoEmailBeneficiary], total: 11, limit: 10, offset: 10 }
            : { items: [companyConflictBeneficiary], total: 10, limit: 10, offset: 0 },
        ),
      )
      vi.mocked(updateBeneficiary).mockResolvedValueOnce(companyNoEmailBeneficiary)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
        initialEntries: ['/brindes/pj?page=2'],
      })

      await abrirReclassificar(user, 'Mercearia do Zé', 'Classificar como funcionário')
      await user.click(screen.getByRole('button', { name: 'Confirmar' }))

      await waitFor(() =>
        expect(vi.mocked(listBeneficiaries).mock.calls.at(-1)![0]).toMatchObject({ offset: 0 }),
      )
      expect(await screen.findByText(companyConflictBeneficiary.name)).toBeInTheDocument()
      expect(screen.queryByText('Nenhum PJ encontrado.')).not.toBeInTheDocument()
    })

    it('reclassificar numa página com outras linhas não muda de página', async () => {
      const user = userEvent.setup()
      vi.mocked(updateBeneficiary).mockResolvedValueOnce(companyNoEmailBeneficiary)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
        initialEntries: ['/brindes/pj?page=2'],
      })

      await abrirReclassificar(user, 'Mercearia do Zé', 'Classificar como funcionário')
      await user.click(screen.getByRole('button', { name: 'Confirmar' }))

      await waitFor(() => expect(notify.success).toHaveBeenCalled())
      await waitFor(() => expect(listBeneficiaries).toHaveBeenCalledTimes(2))
      for (const [p] of vi.mocked(listBeneficiaries).mock.calls) {
        expect(p).toMatchObject({ offset: 10 })
      }
    })

    it('o diálogo só fecha depois da releitura da lista, não antes', async () => {
      const user = userEvent.setup()
      vi.mocked(updateBeneficiary).mockResolvedValueOnce(reclassifiedMercearia)
      let resolveRefetch: (value: Awaited<ReturnType<typeof listBeneficiaries>>) => void = () => {}
      vi.mocked(listBeneficiaries).mockImplementation(listaMista)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      await abrirReclassificar(user, 'Mercearia do Zé', 'Classificar como funcionário')

      // A releitura disparada pela invalidação é a próxima chamada: fica
      // pendente até o teste decidir resolvê-la.
      vi.mocked(listBeneficiaries).mockImplementationOnce(
        () => new Promise((resolve) => (resolveRefetch = resolve)),
      )
      await user.click(screen.getByRole('button', { name: 'Confirmar' }))

      // O PATCH já voltou (Confirmar mostraria "Confirmando..." só enquanto
      // ele estivesse em voo), mas a releitura ainda não — o diálogo tem que
      // continuar na tela, com a linha ainda clicável, em vez de fechar e
      // devolver o foco para um gatilho que está prestes a sumir.
      await waitFor(() => expect(updateBeneficiary).toHaveBeenCalled())
      expect(screen.getByRole('dialog')).toBeInTheDocument()

      resolveRefetch({ items: [], total: 0, limit: 10, offset: 0 })
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    })

    it('teclado: Espaço no item também abre a confirmação', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      const linha = (await screen.findByText('Mercearia do Zé')).closest('tr')
      if (!linha) throw new Error('linha da tabela não encontrada')
      within(linha).getByRole('button', { name: 'Mais ações', hidden: true }).focus()

      await user.keyboard('{Enter}')
      expect(screen.getByRole('menuitem')).toHaveAttribute('data-focus', '')
      await user.keyboard(' ')
      expect(screen.getByRole('dialog')).toBeInTheDocument()
    })

    it('teclado: Escape fecha o menu e devolve o foco ao gatilho', async () => {
      const user = userEvent.setup()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      const gatilho = () => {
        const linha = screen.getByText('Mercearia do Zé').closest('tr')
        if (!linha) throw new Error('linha da tabela não encontrada')
        return within(linha).getByRole('button', { name: 'Mais ações', hidden: true })
      }
      await screen.findByText('Mercearia do Zé')
      gatilho().focus()

      await user.keyboard('{Enter}')
      expect(screen.getByRole('menuitem')).toHaveAttribute('data-focus', '')

      await user.keyboard('{Escape}')
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      await waitFor(() => expect(document.activeElement).toBe(gatilho()))
      expect(gatilho()).toHaveAttribute('aria-expanded', 'false')
    })

    it('erro da API mostra toast e mantém a linha', async () => {
      const user = userEvent.setup()
      vi.mocked(updateBeneficiary).mockRejectedValueOnce(
        new ApiError({ message: 'A API respondeu com status 500', status: 500 }),
      )
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })

      await abrirReclassificar(user, 'Mercearia do Zé', 'Classificar como funcionário')
      await user.click(screen.getByRole('button', { name: 'Confirmar' }))

      await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
      const [title, description] = vi.mocked(notify.error).mock.calls[0]
      expect(title).toBe('Não foi possível reclassificar')
      expect(description).not.toMatch(/A API respondeu/)
      expect(notify.success).not.toHaveBeenCalled()
      // A linha continua, a confirmação continua aberta e pode ser repetida.
      expect(within(screen.getByRole('table')).getByText('Mercearia do Zé')).toBeInTheDocument()
      expect(screen.getByRole('dialog')).toBeInTheDocument()
      await waitFor(() => expect(screen.getByRole('button', { name: 'Confirmar' })).toBeEnabled())
    })

    it('"Confirmar" fica desabilitado enquanto o PATCH está em voo', async () => {
      const user = userEvent.setup()
      vi.mocked(updateBeneficiary).mockImplementationOnce(() => new Promise(() => {}))
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })

      await abrirReclassificar(user, 'Mercearia do Zé', 'Classificar como funcionário')
      await user.click(screen.getByRole('button', { name: 'Confirmar' }))

      await waitFor(() => expect(screen.getByRole('button', { name: /confirm/i })).toBeDisabled())
    })

    it('funcionários oferece "Classificar como parceiro" e envia PARTNER', async () => {
      const user = userEvent.setup()
      listaSo(employeeBeneficiary)
      vi.mocked(updateBeneficiary).mockResolvedValueOnce({
        ...employeeBeneficiary,
        profile: { classification: 'PARTNER', document: '123.456.789-00', legalName: null },
      })
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />, {
        user: paganaUser(),
      })

      await abrirReclassificar(user, employeeBeneficiary.name, 'Classificar como parceiro')
      expect(screen.getByRole('dialog')).toHaveTextContent('Prestadores PJ')
      await user.click(screen.getByRole('button', { name: 'Confirmar' }))

      await waitFor(() =>
        expect(updateBeneficiary).toHaveBeenCalledWith('ben-employee', {
          companyProfile: { classification: 'PARTNER' },
        }),
      )
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith(
          'Classificação atualizada',
          'Joana Funcionária agora está em Prestadores PJ.',
        ),
      )
    })

    it('casais não tem menu de reclassificar', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />, {
        user: paganaUser(),
      })
      await screen.findByText(syncedBeneficiary.name)
      expect(screen.queryByRole('button', { name: 'Mais ações' })).not.toBeInTheDocument()
    })

    it('linhas de casal numa lista PJ não ganham o menu', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: paganaUser(),
      })
      const linha = (await screen.findByText(syncedBeneficiary.name)).closest('tr')
      if (!linha) throw new Error('linha da tabela não encontrada')
      expect(within(linha).queryByRole('button', { name: 'Mais ações' })).not.toBeInTheDocument()
      // Os 2 PJ da lista mista ganham.
      expect(screen.getAllByRole('button', { name: 'Mais ações' })).toHaveLength(2)
    })

    it('conta central com canManageMasterData (não Pagana) não vê "Editar", "Novo PJ" nem reclassificar', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: {
          ...paganaUser({ capabilities: withCapabilities('beneficiaryWrites') }),
          id: 'u-central',
          pagana: false,
          permissions: ['canManageMasterData'],
          memberships: UMA_SALA,
        },
      })
      await screen.findByText('Mercearia do Zé')

      expect(screen.queryByLabelText('Editar Beneficiário')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /novo pj/i })).not.toBeInTheDocument()
      // Reclassificar escreve o mesmo campo que "Editar" — mesma política de
      // autorização (`editPolicyOf`), por isso some junto para quem não é Pagana.
      expect(
        screen.queryByRole('button', { name: 'Mais ações', hidden: true }),
      ).not.toBeInTheDocument()
      // A lista tem um PJ em CONFLICT: o "Tentar de novo" dele é só da Pagana.
      expect(screen.getByText('Falhou: ALGUM_ERRO_PJ')).toBeInTheDocument()
      expect(screen.queryByText('Tentar de novo')).not.toBeInTheDocument()
    })

    it('sem canManageMasterData não há menu de reclassificar', async () => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />, {
        user: central(UMA_SALA),
      })
      await screen.findByText('Mercearia do Zé')
      expect(screen.queryByRole('button', { name: 'Mais ações' })).not.toBeInTheDocument()
    })
  })

  describe('textos por página', () => {
    it.each([
      ['pj', 'Nenhum PJ encontrado.'],
      ['casais', 'Nenhum casal encontrado.'],
      ['funcionarios', 'Nenhum funcionário encontrado.'],
    ] as const)('%s: lista vazia diz "%s"', async (id, texto) => {
      listaSo()
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS[id]} />, {
        user: paganaUser(),
      })
      expect(await screen.findByText(texto)).toBeInTheDocument()
      expect(screen.queryByText('Nenhum beneficiário encontrado.')).not.toBeInTheDocument()
    })

    it.each([
      ['pj', 'Novo PJ', /novo pj/i],
      ['funcionarios', 'Novo funcionário', /novo funcionário/i],
    ] as const)('%s: modal de criação se chama "%s"', async (id, titulo, botao) => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS[id]} />, {
        user: paganaUser({ capabilities: withCapabilities('beneficiaryWrites') }),
      })
      await screen.findByText(companyNoEmailBeneficiary.name)
      fireEvent.click(screen.getByRole('button', { name: botao }))
      expect(await screen.findByRole('heading', { name: titulo })).toBeInTheDocument()
      expect(screen.queryByText('Novo Beneficiário')).not.toBeInTheDocument()
    })

    it.each([
      ['pj', 'Editar PJ', companyConflictBeneficiary],
      ['funcionarios', 'Editar funcionário', companyNoEmailBeneficiary],
      ['casais', 'Editar casal', syncedBeneficiary],
    ] as const)('%s: modal de edição se chama "%s"', async (id, titulo, linha) => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS[id]} />, {
        user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
      })
      await abrirEditor(linha.name)
      expect(screen.getByRole('heading', { name: titulo })).toBeInTheDocument()
    })
  })

  describe('queryParamsFor', () => {
    const { pj, casais, funcionarios } = BENEFICIARY_LIST_PRESETS

    it('mescla o preset por cima do estado da URL', () => {
      expect(queryParamsFor(pj, { search: 'x', sort: 'name', limit: 10, offset: 20 })).toEqual({
        search: 'x',
        sort: 'name',
        limit: 10,
        offset: 20,
        kind: 'COMPANY',
        classification: ['PARTNER', 'UNKNOWN'],
      })
      expect(queryParamsFor(funcionarios, {})).toEqual({
        kind: 'COMPANY',
        classification: ['EMPLOYEE'],
      })
      expect(queryParamsFor(casais, {})).toEqual({ kind: 'COUPLE' })
    })

    it('classification da URL só vale se o preset a permite', () => {
      expect(queryParamsFor(pj, { classification: 'PARTNER' }).classification).toEqual(['PARTNER'])
      expect(queryParamsFor(pj, { classification: 'EMPLOYEE' }).classification).toEqual([
        'PARTNER',
        'UNKNOWN',
      ])
      expect(queryParamsFor(funcionarios, { classification: 'PARTNER' }).classification).toEqual([
        'EMPLOYEE',
      ])
      expect(queryParamsFor(casais, { classification: 'PARTNER' })).not.toHaveProperty(
        'classification',
      )
    })

    it('kind da URL nunca vaza', () => {
      expect(queryParamsFor(casais, { kind: 'COMPANY' }).kind).toBe('COUPLE')
    })

    it('não compartilha o array do preset com a consulta', () => {
      const params = queryParamsFor(pj, {})
      expect(params.classification).not.toBe(pj.fixed.classification)
    })
  })

  describe('comportamento vindo do preset (PP-100)', () => {
    it('toast e diálogo da reclassificação seguem o título de destino do preset', async () => {
      const user = userEvent.setup()
      vi.mocked(updateBeneficiary).mockResolvedValueOnce(companyNoEmailBeneficiary)
      const preset: BeneficiaryListPreset = {
        ...BENEFICIARY_LIST_PRESETS.pj,
        reclassify: {
          ...BENEFICIARY_LIST_PRESETS.pj.reclassify,
          destinationTitle: 'Equipe interna',
        },
      }
      renderWithProviders(<BeneficiaryList preset={preset} />, { user: paganaUser() })

      const linha = (await screen.findByText('Mercearia do Zé')).closest('tr')
      if (!linha) throw new Error('linha da tabela não encontrada')
      await user.click(within(linha).getByRole('button', { name: 'Mais ações', hidden: true }))
      await user.click(screen.getByRole('menuitem', { name: 'Classificar como funcionário' }))
      expect(screen.getByRole('dialog')).toHaveTextContent('passa para Equipe interna')

      await user.click(screen.getByRole('button', { name: 'Confirmar' }))
      await waitFor(() =>
        expect(notify.success).toHaveBeenCalledWith(
          'Classificação atualizada',
          'Mercearia do Zé agora está em Equipe interna.',
        ),
      )
    })

    it('cabeçalho do documento e selo do título vêm do preset', async () => {
      const preset: BeneficiaryListPreset = {
        ...BENEFICIARY_LIST_PRESETS.pj,
        documentHeader: 'Registro',
        badge: 'Selo de teste',
      }
      renderWithProviders(<BeneficiaryList preset={preset} />, { user: paganaUser() })
      await screen.findByText(companyNoEmailBeneficiary.name)
      expect(screen.getByRole('columnheader', { name: 'Registro' })).toBeInTheDocument()
      expect(screen.getByText('Selo de teste')).toBeInTheDocument()
      expect(screen.queryByText('CNPJ')).not.toBeInTheDocument()
    })

    it('as opções do filtro de classificação derivam do preset', async () => {
      const user = userEvent.setup()
      const preset: BeneficiaryListPreset = {
        ...BENEFICIARY_LIST_PRESETS.pj,
        classificationFilter: ['PARTNER', 'UNKNOWN', 'EMPLOYEE'],
      }
      renderWithProviders(<BeneficiaryList preset={preset} />, { user: paganaUser() })
      await screen.findByText(companyNoEmailBeneficiary.name)

      await user.click(screen.getByRole('button', { name: 'Filtros' }))
      await user.click(screen.getByLabelText('Classificação'))
      expect(await screen.findByRole('option', { name: 'Parceiro' })).toBeInTheDocument()
      expect(screen.getByRole('option', { name: 'A classificar' })).toBeInTheDocument()
      expect(screen.getByRole('option', { name: 'Funcionário' })).toBeInTheDocument()
    })
  })

  // PP-469 (Task 9): `beneficiary`/`couple` é `cardRole: 'title'`,
  // `classification`/`sync` são `'highlight'` e `actions` é `'actions'` —
  // cobre os 3 presets, que compartilham este mesmo componente (mesmo
  // espírito sequencial render/unmount de "colunas seguem o preset,
  // na ordem do preset", acima).
  describe('modo cards (PP-469)', () => {
    afterEach(() => {
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'table',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })
    })

    it('cartão mostra o nome/casal como título e classificação/sincronização em destaque, nos 3 presets', async () => {
      // `mockReturnValue` persistente (não `Once`): o `DataTable` re-renderiza
      // conforme a consulta sai de pending, e uma 2ª chamada a
      // `useListPreferences` cairia no mock padrão 'table' do topo do arquivo.
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'cards',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })

      // PJ: classification UNKNOWN e sync CONFLICT, as duas colunas
      // `highlight` desta preset com conteúdo visível.
      listaSo(companyConflictBeneficiary)
      const { unmount } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />,
        { user: paganaUser() },
      )
      expect(await screen.findByText(companyConflictBeneficiary.name)).toBeInTheDocument()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(screen.getByText('A classificar')).toBeInTheDocument()
      expect(screen.getByText('Falhou: ALGUM_ERRO_PJ')).toBeInTheDocument()
      unmount()

      // Casais: sem coluna de classificação — só `sync` como `highlight`.
      listaSo(pendingBeneficiary)
      const { unmount: unmount2 } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />,
        { user: paganaUser() },
      )
      expect(await screen.findByText(pendingBeneficiary.name)).toBeInTheDocument()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(screen.getByText('Sincronizando com o TSE')).toBeInTheDocument()
      unmount2()

      // Funcionários: também sem coluna de classificação — só `sync`.
      const employeePendingBeneficiary = beneficiary({
        id: 'ben-employee-pending',
        kind: 'COMPANY',
        name: 'Joana Funcionária',
        profile: { classification: 'EMPLOYEE', document: '123.456.789-00', legalName: null },
        sync: { status: 'PENDING', requestedAt: '2026-01-01T00:00:00.000Z', error: null },
      })
      listaSo(employeePendingBeneficiary)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />, {
        user: paganaUser(),
      })
      expect(await screen.findByText(employeePendingBeneficiary.name)).toBeInTheDocument()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(screen.getByText('Sincronizando com o TSE')).toBeInTheDocument()
    })
  })

  // PP-470 (Task 6): `phone` é o contato secundário desta lista (nome/
  // documento já identificam a linha, e fica vazio com frequência em casal
  // recém-sincronizado) — some primeiro em telas estreitas. Cobre os 3
  // presets: PJ e Casais têm a coluna `phone`, Funcionários não a inclui
  // (`beneficiary-list-presets.ts`), então nem entra no DOM para ela.
  describe('priority responsiva (PP-470)', () => {
    it('coluna "Telefone" tem priority low em PJ e Casais (some até md, só aparece em lg+)', async () => {
      listaSo(companyConflictBeneficiary)
      const { unmount } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />,
        { user: paganaUser() },
      )
      await screen.findByText(companyConflictBeneficiary.name)
      expect(screen.getByRole('columnheader', { name: 'Telefone' })).toHaveClass(
        'hidden',
        'lg:table-cell',
      )
      unmount()

      listaSo(pendingBeneficiary)
      const { unmount: unmount2 } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />,
        { user: paganaUser() },
      )
      await screen.findByText(pendingBeneficiary.name)
      expect(screen.getByRole('columnheader', { name: 'Telefone' })).toHaveClass(
        'hidden',
        'lg:table-cell',
      )
      unmount2()
    })

    it('Funcionários não tem coluna "Telefone" (fora do preset, não é afetada)', async () => {
      listaSo(employeeBeneficiary)
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.funcionarios} />, {
        user: paganaUser(),
      })
      await screen.findByText(employeeBeneficiary.name)
      expect(screen.queryByRole('columnheader', { name: 'Telefone' })).not.toBeInTheDocument()
    })

    // Achado 1 (revisão final PP-470): sem `priority: 'high'` na coluna que
    // identifica a linha, ela some junto com todas as colunas `'medium'`
    // (default) entre 640-767px, deixando a tabela sem jeito de saber qual
    // linha é qual. Cobre os dois presets com header `cardRole: 'title'`
    // próprio: `beneficiary` ("Nome") e `couple` ("Casal").
    it('coluna de identificação da linha nunca ganha classe de ocultação (presets "beneficiary" e "couple")', async () => {
      listaSo(companyConflictBeneficiary)
      const { unmount } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.pj} />,
        { user: paganaUser() },
      )
      await screen.findByText(companyConflictBeneficiary.name)
      expect(screen.getByRole('columnheader', { name: 'Nome' })).not.toHaveClass('hidden')
      unmount()

      listaSo(pendingBeneficiary)
      const { unmount: unmount2 } = renderWithProviders(
        <BeneficiaryList preset={BENEFICIARY_LIST_PRESETS.casais} />,
        { user: paganaUser() },
      )
      await screen.findByText(pendingBeneficiary.name)
      expect(screen.getByRole('columnheader', { name: 'Casal' })).not.toHaveClass('hidden')
      unmount2()
    })
  })
})
