import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders, withCapabilities } from '../test/renderWithProviders'
import type { Membership, User } from '../features/auth/types/auth.types'
import { Beneficiaries } from './Beneficiaries'
import type { Beneficiary } from '../features/beneficiaries/types/beneficiary.types'
import type { Benefit } from '../features/benefits/types/benefit.types'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { updateBeneficiary } from '../features/beneficiaries/api/beneficiaries-api'
import { listBenefits } from '../features/benefits/api/benefits-api'
import { listCompanies, listCompanyUnits } from '../features/companies/api/companies-api'
import { issueVoucher, sendVoucherEmail } from '../features/vouchers/api/vouchers-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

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

const issuableBenefit: Benefit = {
  id: 'benefit-1',
  name: 'Jantar Executivo',
  valueOptionsCents: [5000],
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

vi.mock('../features/beneficiaries/api/beneficiaries-api', () => ({
  listBeneficiaries: vi.fn(() =>
    Promise.resolve({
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
    }),
  ),
  createBeneficiary: vi.fn(),
  updateBeneficiary: vi.fn(),
}))

vi.mock('../features/benefits/api/benefits-api', () => ({
  listBenefits: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 0, offset: 0 })),
  getBenefit: vi.fn(),
}))

vi.mock('../features/vouchers/api/vouchers-api', () => ({
  issueVoucher: vi.fn(),
  sendVoucherEmail: vi.fn(),
}))

vi.mock('../features/companies/api/companies-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/companies/api/companies-api')>()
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
vi.mock('../components/@core/CustomToast', () => ({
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
  await screen.findByText('Editar Beneficiário')
}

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
  await user.click(screen.getByLabelText(campo))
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

describe('Beneficiaries', () => {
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
      renderWithProviders(<Beneficiaries />, { user: paganaIssuer() })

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
      renderWithProviders(<Beneficiaries />, { user: paganaIssuer({ memberships: CINCO_SALAS }) })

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
      renderWithProviders(<Beneficiaries />, { user: paganaIssuer({ memberships: UMA_SALA }) })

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
      const { unmount } = renderWithProviders(<Beneficiaries />, {
        user: { ...central(UMA_SALA), permissions: ['canManageMasterData'] },
      })
      await screen.findByText(syncedBeneficiary.name)
      expect(screen.queryByLabelText('Emitir Voucher (QR Code)')).not.toBeInTheDocument()
      unmount()

      // Conta de PARCEIRO com a permissão: o fluxo dela é outro (D11).
      const { unmount: unmount2 } = renderWithProviders(<Beneficiaries />, {
        user: { ...central(UMA_SALA), establishmentId: 'est-1' },
      })
      await screen.findByText(syncedBeneficiary.name)
      expect(screen.queryByLabelText('Emitir Voucher (QR Code)')).not.toBeInTheDocument()
      unmount2()

      // Pagana: um botão por linha, casal incluído.
      renderWithProviders(<Beneficiaries />, { user: paganaIssuer() })
      await screen.findByText(syncedBeneficiary.name)
      expect(screen.getAllByLabelText('Emitir Voucher (QR Code)')).toHaveLength(6)
    })

    it('conta não-Pagana: linhas de casal não ganham o botão — só a Pagana emite casal', async () => {
      renderWithProviders(<Beneficiaries />, {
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

      renderWithProviders(<Beneficiaries />, {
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

      renderWithProviders(<Beneficiaries />, {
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

      renderWithProviders(<Beneficiaries />, {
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

      renderWithProviders(<Beneficiaries />, {
        user: paganaIssuer({ capabilities: withCapabilities() }),
      })

      await emitirVoucher(companyNoEmailBeneficiary.name)

      await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
      const [, description] = vi.mocked(notify.error).mock.calls[0]
      expect(description).not.toMatch(/A API respondeu/)
    })
  })

  it('mostra "Sincronizando com o TSE" para uma linha PENDING', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText('Sincronizando com o TSE')).toBeInTheDocument()
  })

  it('PJ em CONFLICT mostra "Falhou: <erro>" e "Tentar de novo" abre o editor PJ', async () => {
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })

    expect(await screen.findByText('Falhou: ALGUM_ERRO_PJ')).toBeInTheDocument()

    const botao = screen.getByRole('button', { name: /tentar de novo/i })
    fireEvent.click(botao)

    // Confirma que abriu o ramo PJ do editor, não só "algum modal" — é o
    // campo PJ-shaped que pegaria a regressão se o guard de `kind` sumisse.
    expect(await screen.findByText('Editar Beneficiário')).toBeInTheDocument()
    expect(screen.getByText('Razão social')).toBeInTheDocument()
    expect(screen.getByText('Classificação')).toBeInTheDocument()
  })

  it('casal em CONFLICT mostra "Falhou: <erro>" mas SEM "Tentar de novo" sem coupleWriteThrough', async () => {
    renderWithProviders(<Beneficiaries />, {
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
    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })

    const selo = await screen.findByText('Falhou: COUPLE_PHONE_NOT_BRAZILIAN')
    const linha = selo.closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')

    fireEvent.click(within(linha).getByRole('button', { name: /tentar de novo/i }))

    // Confirma que abriu o ramo de CASAL do editor (Parceiro 1/2), não o PJ.
    expect(await screen.findByText('Editar Beneficiário')).toBeInTheDocument()
    expect(screen.getByText('Parceiro 1')).toBeInTheDocument()
    expect(screen.getByText('Parceiro 2')).toBeInTheDocument()
  })

  it('botão "Editar" de casal só aparece com a capability coupleWriteThrough', async () => {
    const { unmount } = renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities() }),
    })
    const nomeCellSemCapability = await screen.findByText(syncedBeneficiary.name)
    const linhaSemCapability = nomeCellSemCapability.closest('tr')
    if (!linhaSemCapability) throw new Error('linha da tabela não encontrada')
    expect(
      within(linhaSemCapability).queryByLabelText('Editar Beneficiário'),
    ).not.toBeInTheDocument()
    unmount()

    renderWithProviders(<Beneficiaries />, {
      user: paganaUser({ capabilities: withCapabilities('coupleWriteThrough') }),
    })
    const nomeCellComCapability = await screen.findByText(syncedBeneficiary.name)
    const linhaComCapability = nomeCellComCapability.closest('tr')
    if (!linhaComCapability) throw new Error('linha da tabela não encontrada')
    expect(within(linhaComCapability).getByLabelText('Editar Beneficiário')).toBeInTheDocument()
  })

  it('casal INTERNAL não ganha "Editar" nem com coupleWriteThrough ligado', async () => {
    renderWithProviders(<Beneficiaries />, {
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
    renderWithProviders(<Beneficiaries />, {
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
    renderWithProviders(<Beneficiaries />, {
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

    renderWithProviders(<Beneficiaries />, {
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
    await waitFor(() => expect(screen.queryByText('Editar Beneficiário')).not.toBeInTheDocument())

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
    renderWithProviders(<Beneficiaries />, {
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
    await waitFor(() => expect(screen.queryByText('Editar Beneficiário')).not.toBeInTheDocument())
  })

  // As recusas do write-through de casal têm código e ação corretiva
  // própria (`couple-write-through.service.ts`); antes todas viravam o mesmo
  // "Não foi possível atualizar o beneficiário".
  describe('editor de casal — recusas do TSE', () => {
    async function salvarComErro(err: ApiError) {
      vi.mocked(updateBeneficiary).mockRejectedValueOnce(err)

      renderWithProviders(<Beneficiaries />, {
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
      expect(screen.getByText('Editar Beneficiário')).toBeInTheDocument()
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
    renderWithProviders(<Beneficiaries />, {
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
    renderWithProviders(<Beneficiaries />, {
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
})
