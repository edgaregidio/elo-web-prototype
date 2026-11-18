import type { ReactElement } from 'react'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createTestQueryClient, renderWithProviders } from '../test/renderWithProviders'
import { ContextBar } from '../features/context/ContextBar'
import { WorkContextProvider } from '../features/context/WorkContextProvider'
import { Vouchers } from './Vouchers'
import type { Membership, User } from '../features/auth/types/auth.types'
import type { Beneficiary } from '../features/beneficiaries/types/beneficiary.types'
import type { Benefit } from '../features/benefits/types/benefit.types'
import { listBeneficiaries } from '../features/beneficiaries/api/beneficiaries-api'
import { listCompanies, listCompanyUnits } from '../features/companies/api/companies-api'
import {
  downloadVoucherPdf,
  issueVoucher,
  listVouchers,
  sendVoucherEmail,
} from '../features/vouchers/api/vouchers-api'
import type { Voucher } from '../features/vouchers/types/voucher.types'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'
import { useListPreferences } from '../hooks/use-list-preferences'

// `viewMode` default 'table' espelha o comportamento real nestes testes (a
// consulta de `/auth/me/list-preferences` falha no jsdom sem servidor, então
// `saved` fica `undefined` e o hook de verdade já cai em 'table'); mockar o
// hook inteiro, como `DataTable.test.tsx` faz pro Task 7, deixa isso
// explícito e dá um ponto único pra forçar 'cards' no teste de card abaixo.
vi.mock('../hooks/use-list-preferences', () => ({
  useListPreferences: vi.fn(() => ({
    columnOrder: undefined,
    hiddenColumns: [],
    viewMode: 'table',
    setPreference: vi.fn(),
    resetToDefault: vi.fn(),
    isLoading: false,
  })),
}))

// Vouchers agora lê o período do contexto de trabalho (PP-98): todo render
// precisa do `WorkContextProvider` por baixo, como no shell de verdade.
function renderVouchers(ui: ReactElement, options?: Parameters<typeof renderWithProviders>[1]) {
  return renderWithProviders(<WorkContextProvider>{ui}</WorkContextProvider>, options)
}

const PAR = { id: 'c-par', name: 'PORTO ALTO RESORT' }
const GRAMADO = ['DIA', 'NOITE', 'CASA LUGANO', 'HORTÊNSIAS', 'LUGUITO'].map((n) => ({
  id: `u-${n.toLowerCase().replace(' ', '-')}`,
  name: `GRAMADO - ${n}`,
}))

const CASAL: Beneficiary = {
  id: 'ben-casal',
  kind: 'COUPLE',
  name: 'Maria e João',
  phone: null,
  email: 'maria@example.com',
  profile: { partnerOneName: 'Maria', partnerTwoName: 'João' },
  source: 'TSE',
  sync: { status: 'SYNCED', requestedAt: null, error: null },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const PJ: Beneficiary = {
  ...CASAL,
  id: 'ben-pj',
  kind: 'COMPANY',
  name: 'Padaria Bela Vista',
  profile: { classification: 'UNKNOWN', document: null, legalName: null },
}

const BENEFICIO: Benefit = {
  id: 'benefit-1',
  name: 'CARAUBA BEACH',
  valueOptionsCents: [15000],
  establishment: { id: 'est-1', name: 'LAGOA DO PARAISO', city: 'Jijoca' },
  defaultValidityDays: 30,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

vi.mock('../features/vouchers/api/vouchers-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/vouchers/api/vouchers-api')>()
  return {
    ...actual,
    listVouchers: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 50, offset: 0 })),
    issueVoucher: vi.fn(),
    sendVoucherEmail: vi.fn(),
    downloadVoucherPdf: vi.fn(),
    getBeneficiaryActiveVouchers: vi.fn(() =>
      Promise.resolve({ active: [], justificationRequired: false }),
    ),
  }
})

vi.mock('../features/beneficiaries/api/beneficiaries-api', () => ({
  listBeneficiaries: vi.fn(() =>
    Promise.resolve({ items: [CASAL, PJ], total: 2, limit: 20, offset: 0 }),
  ),
  getBeneficiary: vi.fn((id: string) => Promise.resolve(id === PJ.id ? PJ : CASAL)),
}))

vi.mock('../features/benefits/api/benefits-api', () => ({
  listBenefits: vi.fn(() =>
    Promise.resolve({ items: [BENEFICIO], total: 1, limit: 20, offset: 0 }),
  ),
  getBenefit: vi.fn(() => Promise.resolve(BENEFICIO)),
}))

vi.mock('../features/establishments/api/establishments-api', () => ({
  listEstablishments: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 20, offset: 0 })),
  getEstablishment: vi.fn(),
}))

vi.mock('../features/companies/api/companies-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../features/companies/api/companies-api')>()
  return { ...actual, listCompanies: vi.fn(), listCompanyUnits: vi.fn() }
})

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

// Conta central NÃO-Pagana com `canIssueVouchers` (as contas de teste de staging).
function central(memberships: Membership[]): User {
  return {
    id: 'u1',
    tenant: 'gav',
    establishmentId: null,
    establishment: null,
    permissions: ['canIssueVouchers', 'canGenerateCorporateGifts'],
    pagana: false,
    memberships,
    cities: [],
  }
}

// Conta Pagana: a única que emite voucher de CASAL pela web. `[]` é o caso
// real de `pagana@pagana.com.br` em staging — sem vínculo nenhum.
function pagana(memberships: Membership[]): User {
  return { ...central(memberships), id: 'u-pagana', pagana: true }
}

const UMA_SALA: Membership[] = [{ company: PAR, allUnits: false, units: [GRAMADO[0]] }]
const CINCO_SALAS: Membership[] = [{ company: PAR, allUnits: false, units: GRAMADO }]
const DUAS_EMPRESAS: Membership[] = [
  { company: PAR, allUnits: false, units: GRAMADO },
  { company: { id: 'c-gts', name: 'GAV TIMESHARE' }, allUnits: true, units: [] },
]
const SETE_EMPRESAS: Membership[] = [
  { company: { id: 'c-spr', name: 'SALINAS PREMIUM RESORT' }, allUnits: true, units: [] },
  { company: { id: 'c-ser', name: 'SALINAS EXCLUSIVE RESORT' }, allUnits: true, units: [] },
  { company: { id: 'c-spk', name: 'SALINAS PARK RESORT' }, allUnits: true, units: [] },
  { company: PAR, allUnits: true, units: [] },
  { company: { id: 'c-gts', name: 'GAV TIMESHARE' }, allUnits: true, units: [] },
  { company: { id: 'c-spk2', name: 'SALINAS PARK RESORT II' }, allUnits: true, units: [] },
  { company: { id: 'c-spc', name: 'GAV TS SPC' }, allUnits: true, units: [] },
]

async function abrirNovoVoucher(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: /novo voucher/i }))
  await screen.findByRole('heading', { name: 'Novo Voucher' })
}

async function escolherOpcao(
  user: ReturnType<typeof userEvent.setup>,
  campo: string,
  opcao: RegExp,
) {
  await user.click(screen.getByLabelText(campo))
  await user.click(await screen.findByRole('option', { name: opcao }))
}

async function escolherBeneficiarioEBeneficio(
  user: ReturnType<typeof userEvent.setup>,
  beneficiario: RegExp,
) {
  await escolherOpcao(user, 'Beneficiário', beneficiario)
  await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
}

const botaoEmitir = () => screen.getByRole('button', { name: /emitir voucher/i })

const UNIDADES_PAR = GRAMADO.map((u) => ({
  ...u,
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
}))

function mockUnidadesDePar() {
  vi.mocked(listCompanyUnits).mockResolvedValue({
    items: UNIDADES_PAR,
    total: UNIDADES_PAR.length,
    limit: 200,
    offset: 0,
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
    items: [
      empresa('c-spr', 'SALINAS PREMIUM RESORT', 'SPR'),
      empresa(PAR.id, PAR.name, 'PAR'),
      empresa('c-gts', 'GAV TIMESHARE', null),
    ],
    total: 3,
    limit: 200,
    offset: 0,
  })
}

const chamadaDeEmissao = () => vi.mocked(issueVoucher).mock.calls[0][0]

describe('Vouchers — Novo Voucher com empresa/sala', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('conta central não-Pagana', () => {
    // PP-147: os dois gates (casal e PJ sem canGenerateCorporateGifts) caíram.
    it('oferece Novo Voucher mesmo sem a permissão de presente corporativo', async () => {
      renderVouchers(<Vouchers />, {
        user: { ...central(UMA_SALA), permissions: ['canIssueVouchers'] },
      })

      await waitFor(() => expect(listVouchers).toHaveBeenCalled())
      expect(screen.getByRole('button', { name: /novo voucher/i })).toBeInTheDocument()
    })

    it('busca beneficiário sem filtrar por kind (vê casal e PJ, como a Pagana)', async () => {
      const user = userEvent.setup()
      renderVouchers(<Vouchers />, { user: central(UMA_SALA) })

      await abrirNovoVoucher(user)
      await user.click(screen.getByLabelText('Beneficiário'))

      await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
      expect(vi.mocked(listBeneficiaries).mock.calls[0][0]).not.toHaveProperty(
        'kind',
        expect.anything(),
      )
    })

    it('conta não-Pagana agora emite casal: exige "Sala de vendas" e manda salesUnitId', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
      renderVouchers(<Vouchers />, { user: central(CINCO_SALAS) })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Maria e João/)

      expect(screen.queryByLabelText('Empresa emissora')).not.toBeInTheDocument()
      expect(await screen.findByLabelText('Sala de vendas')).toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Sala de vendas', /GRAMADO - NOITE/)
      expect(botaoEmitir()).toBeEnabled()
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(chamadaDeEmissao()).toEqual({
        beneficiaryId: CASAL.id,
        benefitId: BENEFICIO.id,
        origin: 'INTERNAL',
        salesUnitId: 'u-noite',
      })
      expect(listCompanyUnits).not.toHaveBeenCalled()
    })

    it('PJ com 1 empresa: não pergunta nada, a API deduz a empresa', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
      renderVouchers(<Vouchers />, { user: central(CINCO_SALAS) })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Padaria Bela Vista/)

      expect(screen.queryByLabelText('Empresa emissora')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()
      expect(botaoEmitir()).toBeEnabled()
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(chamadaDeEmissao()).toEqual({
        beneficiaryId: PJ.id,
        benefitId: BENEFICIO.id,
        origin: 'INTERNAL',
      })
    })

    it('PJ com 2 empresas: exige "Empresa emissora", nunca sala, e não consulta unidades', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
      renderVouchers(<Vouchers />, { user: central(DUAS_EMPRESAS) })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Padaria Bela Vista/)

      expect(await screen.findByLabelText('Empresa emissora')).toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Empresa emissora', /GAV TIMESHARE/)

      expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()
      expect(botaoEmitir()).toBeEnabled()
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(chamadaDeEmissao()).toEqual({
        beneficiaryId: PJ.id,
        benefitId: BENEFICIO.id,
        origin: 'INTERNAL',
        issuerCompanyId: 'c-gts',
      })
      expect(listCompanyUnits).not.toHaveBeenCalled()
      expect(listCompanies).not.toHaveBeenCalled()
    })
  })

  describe('conta Pagana', () => {
    it('vê casal e PJ na busca de beneficiário', async () => {
      const user = userEvent.setup()
      renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

      await abrirNovoVoucher(user)
      await user.click(screen.getByLabelText('Beneficiário'))

      await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
      expect(vi.mocked(listBeneficiaries).mock.calls[0][0]).not.toHaveProperty(
        'kind',
        expect.anything(),
      )
    })

    // A API, para Pagana (principal `unrestricted`), conta TODAS as unidades
    // da empresa e ignora as do vínculo — deixar deduzir daria 422
    // SALES_UNIT_REQUIRED sem select. Casal sempre manda `salesUnitId`.
    it('vínculo em 1 sala: envia salesUnitId sem mostrar select (nem empresa)', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
      renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Maria e João/)

      expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Empresa emissora')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Empresa')).not.toBeInTheDocument()
      expect(botaoEmitir()).toBeEnabled()

      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(chamadaDeEmissao()).toEqual({
        beneficiaryId: CASAL.id,
        benefitId: BENEFICIO.id,
        origin: 'INTERNAL',
        salesUnitId: 'u-dia',
      })
      expect(listCompanies).not.toHaveBeenCalled()
      expect(listCompanyUnits).not.toHaveBeenCalled()
    })

    it('empresa inteira com 1 sala ativa: busca as unidades e envia a única sem select', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
      vi.mocked(listCompanyUnits).mockResolvedValue({
        items: [UNIDADES_PAR[1]],
        total: 1,
        limit: 200,
        offset: 0,
      })
      renderVouchers(<Vouchers />, {
        user: pagana([{ company: PAR, allUnits: true, units: [] }]),
      })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Maria e João/)

      await waitFor(() =>
        expect(listCompanyUnits).toHaveBeenCalledWith(PAR.id, { active: true, limit: 200 }),
      )
      await waitFor(() => expect(botaoEmitir()).toBeEnabled())
      expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()

      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(chamadaDeEmissao()).toEqual({
        beneficiaryId: CASAL.id,
        benefitId: BENEFICIO.id,
        origin: 'INTERNAL',
        salesUnitId: 'u-noite',
      })
    })

    // `allUnits: false` com `units: []` = todas as salas nomeadas no vínculo
    // foram desativadas. Para Pagana a API aceita qualquer unidade da
    // empresa, então a web busca as ativas em vez de travar sem aviso.
    it('vínculo com salas nomeadas todas desativadas: busca as ativas da empresa', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
      mockUnidadesDePar()
      renderVouchers(<Vouchers />, {
        user: pagana([{ company: PAR, allUnits: false, units: [] }]),
      })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Maria e João/)

      await waitFor(() =>
        expect(listCompanyUnits).toHaveBeenCalledWith(PAR.id, { active: true, limit: 200 }),
      )
      expect(await screen.findByLabelText('Sala de vendas')).toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Sala de vendas', /GRAMADO - LUGUITO/)
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(chamadaDeEmissao()).toEqual({
        beneficiaryId: CASAL.id,
        benefitId: BENEFICIO.id,
        origin: 'INTERNAL',
        salesUnitId: 'u-luguito',
      })
    })

    it('multi-empresa, escolhida tem vínculo sem sala ativa listada: busca e avisa se não há', async () => {
      const user = userEvent.setup()
      vi.mocked(listCompanyUnits).mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
      renderVouchers(<Vouchers />, {
        user: pagana([
          { company: PAR, allUnits: false, units: [] },
          { company: { id: 'c-gts', name: 'GAV TIMESHARE' }, allUnits: true, units: [] },
        ]),
      })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Maria e João/)
      await escolherOpcao(user, 'Empresa emissora', /^PORTO ALTO RESORT$/)

      await waitFor(() =>
        expect(listCompanyUnits).toHaveBeenCalledWith(PAR.id, { active: true, limit: 200 }),
      )
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Esta empresa não tem sala de vendas ativa; escolha outra empresa.',
      )
      expect(botaoEmitir()).toBeDisabled()
    })

    it('empresa sem sala ativa para casal: avisa e não deixa emitir', async () => {
      const user = userEvent.setup()
      mockCatalogoDeEmpresas()
      vi.mocked(listCompanyUnits).mockResolvedValue({ items: [], total: 0, limit: 200, offset: 0 })
      renderVouchers(<Vouchers />, { user: pagana([]) })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Maria e João/)
      await escolherOpcao(user, 'Empresa', /GAV TIMESHARE/)

      await waitFor(() =>
        expect(listCompanyUnits).toHaveBeenCalledWith('c-gts', { active: true, limit: 200 }),
      )
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Esta empresa não tem sala de vendas ativa; escolha outra empresa.',
      )
      expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()
      expect(issueVoucher).not.toHaveBeenCalled()
    })

    it('sem vínculo, GET /companies falha: avisa e não deixa emitir', async () => {
      const user = userEvent.setup()
      vi.mocked(listCompanies).mockRejectedValue(
        new ApiError({ message: 'A API respondeu com status 500', status: 500 }),
      )
      renderVouchers(<Vouchers />, { user: pagana([]) })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Padaria Bela Vista/)

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Não foi possível carregar as empresas. Tente de novo.',
      )
      expect(screen.queryByLabelText('Empresa')).not.toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()
      expect(issueVoucher).not.toHaveBeenCalled()
    })

    it('5 salas: casal exige "Sala de vendas" e manda salesUnitId', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
      renderVouchers(<Vouchers />, { user: pagana(CINCO_SALAS) })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Maria e João/)

      expect(screen.queryByLabelText('Empresa emissora')).not.toBeInTheDocument()
      expect(await screen.findByLabelText('Sala de vendas')).toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Sala de vendas', /GRAMADO - NOITE/)
      expect(botaoEmitir()).toBeEnabled()
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(chamadaDeEmissao()).toEqual({
        beneficiaryId: CASAL.id,
        benefitId: BENEFICIO.id,
        origin: 'INTERNAL',
        salesUnitId: 'u-noite',
      })
      expect(listCompanyUnits).not.toHaveBeenCalled()
    })

    it('7 empresas inteiras: exige "Empresa emissora", busca as salas ativas e exige a sala', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
      mockUnidadesDePar()
      renderVouchers(<Vouchers />, { user: pagana(SETE_EMPRESAS) })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Maria e João/)

      expect(await screen.findByLabelText('Empresa emissora')).toBeInTheDocument()
      expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Empresa emissora', /^PORTO ALTO RESORT$/)

      await waitFor(() =>
        expect(listCompanyUnits).toHaveBeenCalledWith(PAR.id, { active: true, limit: 200 }),
      )
      expect(await screen.findByLabelText('Sala de vendas')).toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Sala de vendas', /GRAMADO - DIA/)
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(chamadaDeEmissao()).toEqual({
        beneficiaryId: CASAL.id,
        benefitId: BENEFICIO.id,
        origin: 'INTERNAL',
        issuerCompanyId: PAR.id,
        salesUnitId: 'u-dia',
      })
    })

    it('sem vínculo, casal: escolhe "Empresa" no catálogo e depois a sala', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
      mockCatalogoDeEmpresas()
      mockUnidadesDePar()
      renderVouchers(<Vouchers />, { user: pagana([]) })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Maria e João/)

      await waitFor(() => expect(listCompanies).toHaveBeenCalledWith({ limit: 200 }))
      expect(await screen.findByLabelText('Empresa')).toBeInTheDocument()
      expect(screen.queryByLabelText('Empresa emissora')).not.toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Empresa', /PORTO ALTO RESORT/)

      await waitFor(() =>
        expect(listCompanyUnits).toHaveBeenCalledWith(PAR.id, { active: true, limit: 200 }),
      )
      expect(await screen.findByLabelText('Sala de vendas')).toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Sala de vendas', /GRAMADO - HORTÊNSIAS/)
      expect(botaoEmitir()).toBeEnabled()
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(chamadaDeEmissao()).toEqual({
        beneficiaryId: CASAL.id,
        benefitId: BENEFICIO.id,
        origin: 'INTERNAL',
        issuerCompanyId: PAR.id,
        salesUnitId: 'u-hortênsias',
      })
    })

    it('sem vínculo, PJ: só "Empresa" no catálogo, sem sala e sem consultar unidades', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
      mockCatalogoDeEmpresas()
      renderVouchers(<Vouchers />, { user: pagana([]) })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Padaria Bela Vista/)

      expect(await screen.findByLabelText('Empresa')).toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Empresa', /GAV TIMESHARE/)

      expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()
      expect(botaoEmitir()).toBeEnabled()
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(chamadaDeEmissao()).toEqual({
        beneficiaryId: PJ.id,
        benefitId: BENEFICIO.id,
        origin: 'INTERNAL',
        issuerCompanyId: 'c-gts',
      })
      expect(listCompanyUnits).not.toHaveBeenCalled()
    })

    it('traduz SALES_UNIT_REQUIRED e ISSUER_COMPANY_REQUIRED', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({
          message: 'A API respondeu com status 422',
          status: 422,
          responseBody: { code: 'SALES_UNIT_REQUIRED', message: 'salesUnitId is required' },
        }),
      )
      renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

      await abrirNovoVoucher(user)
      await escolherBeneficiarioEBeneficio(user, /Maria e João/)
      await user.click(botaoEmitir())

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Sala de vendas obrigatória',
          expect.stringMatching(/mais de uma sala de vendas/),
        ),
      )

      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({
          message: 'A API respondeu com status 422',
          status: 422,
          responseBody: { code: 'ISSUER_COMPANY_REQUIRED', message: 'issuerCompanyId is required' },
        }),
      )
      await user.click(botaoEmitir())

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Empresa emissora obrigatória',
          expect.stringMatching(/mais de uma empresa/),
        ),
      )
    })
  })
})

// ---------------------------------------------------------------------------
// Envio de e-mail pela lista. A tradução dos 422 é por `err.code` (tipado),
// não por `responseBody.code` com `any`.
// ---------------------------------------------------------------------------

const VOUCHER_DISPONIVEL: Voucher = {
  id: 'voucher-1',
  code: 'K7M2QX',
  status: 'AVAILABLE',
  benefit: { id: BENEFICIO.id, name: BENEFICIO.name, valueOptionsCents: [15000] },
  // Como a lista entrega: sem a chave `email` (não divulgado). Com `email: null`
  // o modal exigiria um e-mail digitado antes de enviar.
  beneficiary: { id: CASAL.id, name: CASAL.name },
  establishment: { id: 'est-1', name: 'LAGOA DO PARAISO', city: 'Jijoca' },
  valueSnapshotCents: 15000,
  issuedAt: '2026-01-01T00:00:00.000Z',
  expiresAt: '2026-02-01T00:00:00.000Z',
  beneficiaryKind: 'COUPLE',
}

async function confirmarEnvioDeEmail() {
  const codigo = await screen.findByText('K7M2QX')
  const linha = codigo.closest('tr')
  if (!linha) throw new Error('linha da tabela não encontrada')
  fireEvent.click(within(linha).getByLabelText('Enviar ticket do voucher por e-mail'))
  await screen.findByText('Enviar Voucher por E-mail')
  fireEvent.click(screen.getByRole('button', { name: 'Confirmar Envio' }))
}

describe('Vouchers — envio de e-mail', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  function renderComVoucher() {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [VOUCHER_DISPONIVEL],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })
  }

  it('A pendente → Cancelar → B aberto e digitado → o 202 de A NÃO fecha o modal de B (e o toast de A aparece)', async () => {
    const B: Voucher = { ...VOUCHER_DISPONIVEL, id: 'voucher-2', code: 'B2B2B2' }
    vi.mocked(listVouchers).mockResolvedValue({
      items: [VOUCHER_DISPONIVEL, B],
      total: 2,
      limit: 50,
      offset: 0,
    })
    let resolverA: (v: { notificationId: string }) => void = () => undefined
    vi.mocked(sendVoucherEmail).mockImplementationOnce(
      () => new Promise((resolve) => (resolverA = resolve)),
    )
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

    await confirmarEnvioDeEmail() // A, pendente
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByText('Enviar Voucher por E-mail')).toBeNull()

    const linhaB = (await screen.findByText('B2B2B2')).closest('tr') as HTMLElement
    fireEvent.click(within(linhaB).getByLabelText('Enviar ticket do voucher por e-mail'))
    const campo = await screen.findByLabelText('E-mail alternativo (opcional)')
    await userEvent.type(campo, 'b@example.com')

    resolverA({ notificationId: 'nA' })
    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Envio solicitado',
        expect.stringContaining('K7M2QX'),
      ),
    )
    expect(screen.getByText('Enviar Voucher por E-mail')).toBeInTheDocument()
    expect(screen.getByLabelText('E-mail alternativo (opcional)')).toHaveValue('b@example.com')
    expect(sendVoucherEmail).toHaveBeenCalledTimes(1)
  })

  it('422 BENEFICIARY_HAS_NO_EMAIL pede um e-mail alternativo e mantém o modal aberto', async () => {
    vi.mocked(sendVoucherEmail).mockRejectedValueOnce(
      new ApiError({
        message: 'A API respondeu com status 422',
        status: 422,
        responseBody: { code: 'BENEFICIARY_HAS_NO_EMAIL', message: 'no e-mail on file' },
      }),
    )
    renderComVoucher()

    await confirmarEnvioDeEmail()

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro no envio',
        expect.stringMatching(/e-mail alternativo/i),
      ),
    )
    expect(screen.getByText('Enviar Voucher por E-mail')).toBeInTheDocument()
  })

  it('422 VOUCHER_NOT_RENDERABLE explica o status do voucher', async () => {
    vi.mocked(sendVoucherEmail).mockRejectedValueOnce(
      new ApiError({
        message: 'A API respondeu com status 422',
        status: 422,
        code: 'VOUCHER_NOT_RENDERABLE',
      }),
    )
    renderComVoucher()

    await confirmarEnvioDeEmail()

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro no envio',
        expect.stringMatching(/status que permite envio/i),
      ),
    )
  })

  it('sucesso: um toast de sucesso com o código e o modal fecha', async () => {
    vi.mocked(sendVoucherEmail).mockResolvedValueOnce({ notificationId: 'n-1' })
    renderComVoucher()

    await confirmarEnvioDeEmail()

    await waitFor(() =>
      expect(notify.success).toHaveBeenCalledWith(
        'Envio solicitado',
        expect.stringContaining('K7M2QX'),
      ),
    )
    expect(notify.error).not.toHaveBeenCalled()
    await waitFor(() =>
      expect(screen.queryByText('Enviar Voucher por E-mail')).not.toBeInTheDocument(),
    )
  })
})

describe('Vouchers — valor ou Cortesia, agrupado na célula do benefício (PP-320)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('voucher com valor mostra o valor em reais, não uma coluna nova', async () => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [VOUCHER_DISPONIVEL],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

    const celula = (await screen.findByText(/CARAUBA BEACH/)).closest('td')
    if (!celula) throw new Error('célula do benefício não encontrada')
    expect(within(celula).getByText('R$ 150,00')).toBeInTheDocument()
  })

  it('voucher sem valor (cortesia) mostra "—" na célula, nunca "R$ 0,00" (o selo fica na coluna Status, PP-25)', async () => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [{ ...VOUCHER_DISPONIVEL, valueSnapshotCents: 0, quantitativeReference: true }],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

    const celula = (await screen.findByText(/CARAUBA BEACH/)).closest('td')
    if (!celula) throw new Error('célula do benefício não encontrada')
    expect(within(celula).getByText('—')).toBeInTheDocument()
    expect(within(celula).queryByText(/R\$\s*0,00/)).toBeNull()
  })

  it('quantitativeReference true mostra "—" mesmo com valueSnapshotCents != 0', async () => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [{ ...VOUCHER_DISPONIVEL, quantitativeReference: true }],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

    const celula = (await screen.findByText(/CARAUBA BEACH/)).closest('td')
    if (!celula) throw new Error('célula do benefício não encontrada')
    expect(within(celula).getByText('—')).toBeInTheDocument()
    expect(within(celula).queryByText('R$ 150,00')).toBeNull()
  })
})

describe('Vouchers — período do contexto de trabalho (PP-98)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('com ?periodo=2026-09 na URL, listVouchers recebe period: 2026-09', async () => {
    renderVouchers(<Vouchers />, {
      user: central([]),
      initialEntries: ['/vouchers?periodo=2026-09'],
    })

    await waitFor(() =>
      expect(listVouchers).toHaveBeenCalledWith(expect.objectContaining({ period: '2026-09' })),
    )
  })

  it('na aba Cancelados o período vira cancelledFrom/To (a API lê `period` pela emissão)', async () => {
    renderVouchers(<Vouchers />, {
      user: central([]),
      initialEntries: ['/vouchers?periodo=2026-12&status=CANCELLED'],
    })

    await waitFor(() =>
      expect(listVouchers).toHaveBeenCalledWith(
        expect.objectContaining({
          status: 'CANCELLED',
          cancelledFrom: '2026-12-01T00:00:00.000Z',
          cancelledTo: '2027-01-01T00:00:00.000Z',
          sort: '-cancelledAt',
        }),
      ),
    )
    const last = vi.mocked(listVouchers).mock.calls.at(-1)?.[0] as Record<string, unknown>
    expect(last.period).toBeUndefined()
  })

  it('na aba Cancelados com limite explícito de data, o período não vira intervalo de cancelamento', async () => {
    renderVouchers(<Vouchers />, {
      user: central([]),
      initialEntries: ['/vouchers?periodo=2026-10&status=CANCELLED&issuedFrom=2026-03-01'],
    })

    await waitFor(() =>
      expect(listVouchers).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'CANCELLED', issuedFrom: '2026-03-01' }),
      ),
    )
    const last = vi.mocked(listVouchers).mock.calls.at(-1)?.[0] as Record<string, unknown>
    // Como antes: um limite explícito numa coluna substitui o `period` na API.
    expect(last.cancelledFrom).toBeUndefined()
    expect(last.cancelledTo).toBeUndefined()
    expect(last.period).toBe('2026-10')
  })

  it('na aba Cancelados um limite de CONSUMO não desliga o intervalo de cancelamento', async () => {
    renderVouchers(<Vouchers />, {
      user: central([]),
      initialEntries: ['/vouchers?periodo=2026-10&status=CANCELLED&consumedFrom=2026-01-01'],
    })

    await waitFor(() =>
      expect(listVouchers).toHaveBeenCalledWith(
        expect.objectContaining({
          consumedFrom: '2026-01-01',
          cancelledFrom: '2026-10-01T00:00:00.000Z',
          cancelledTo: '2026-11-01T00:00:00.000Z',
        }),
      ),
    )
  })

  // Review do #86: o período do cabeçalho filtra a lista, então conta em
  // "Filtros · N", aparece como chip e sai no "Limpar".
  it('o período ativo conta nos filtros, vira chip e sai no Limpar', async () => {
    renderVouchers(<Vouchers />, {
      user: central([]),
      initialEntries: ['/vouchers?periodo=2026-09'],
    })

    expect(await screen.findByRole('button', { name: /Filtros · 1/ })).toBeInTheDocument()
    expect(screen.getByText(/Período: 09\/2026/)).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: /Filtros · 1/ }))
    fireEvent.click(screen.getByRole('button', { name: 'Limpar' }))

    await waitFor(() => expect(screen.queryByText(/Período: 09\/2026/)).not.toBeInTheDocument())
    await waitFor(() =>
      expect(vi.mocked(listVouchers).mock.lastCall?.[0]).not.toHaveProperty('period'),
    )
  })

  it('sem período na URL, listVouchers não recebe period', async () => {
    renderVouchers(<Vouchers />, { user: central([]), initialEntries: ['/vouchers'] })

    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    for (const call of vi.mocked(listVouchers).mock.calls) {
      expect(call[0]).not.toHaveProperty('period')
    }
  })

  // I1: antes desta correção, `?page` sobrevivia à troca de período — um
  // usuário na página 5 escolhendo um mês com menos resultados via um offset
  // que não existe mais, e a lista aparecia vazia mesmo havendo resultados.
  it('trocar o período pelo seletor do cabeçalho limpa ?page e busca do offset 0', async () => {
    function LocationSearch() {
      return <output data-testid="location-search">{useLocation().search}</output>
    }

    renderVouchers(
      <>
        <ContextBar />
        <LocationSearch />
        <Vouchers />
      </>,
      { user: central([]), initialEntries: ['/vouchers?page=5&periodo=2026-01'] },
    )

    await waitFor(() =>
      expect(listVouchers).toHaveBeenCalledWith(expect.objectContaining({ period: '2026-01' })),
    )

    const input = screen.getByLabelText('Período')
    fireEvent.change(input, { target: { value: '2026-02' } })
    // O campo só aplica o período ao sair dele (ou com Enter).
    fireEvent.blur(input)

    await waitFor(() =>
      expect(listVouchers).toHaveBeenCalledWith(
        expect.objectContaining({ period: '2026-02', offset: 0 }),
      ),
    )
    expect(screen.getByTestId('location-search').textContent).not.toMatch(/page=/)
  })
})

describe('Vouchers — PageHeader (PP-98)', () => {
  it('mostra a trilha Início › Vouchers e o título Vouchers', async () => {
    renderVouchers(<Vouchers />, { user: central([]) })

    expect(await screen.findByRole('heading', { level: 1, name: 'Vouchers' })).toBeInTheDocument()
    const trilha = screen.getByRole('navigation', { name: 'Trilha' })
    expect(within(trilha).getByRole('link', { name: 'Início' })).toHaveAttribute('href', '/')
    expect(within(trilha).getByText('Vouchers')).toHaveAttribute('aria-current', 'page')
  })
})

// PP-879: a API aceita o código do brinde do TSE (21–22 dígitos) no `search`,
// por igualdade exata. Nada no caminho pode cortar, mudar a caixa ou formatar
// o termo — senão a busca exata nunca casa.
describe('Vouchers — busca pelo código do brinde do TSE (PP-879)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('22 dígitos digitados chegam inteiros ao `search`', async () => {
    const GIFT = '2611171530420000011709'
    renderVouchers(<Vouchers />, { user: central([]) })
    const input = await screen.findByPlaceholderText(/código do brinde/)
    fireEvent.change(input, { target: { value: `  ${GIFT} ` } })
    expect(input).toHaveValue(`  ${GIFT} `)
    await waitFor(() =>
      expect(listVouchers).toHaveBeenLastCalledWith(expect.objectContaining({ search: GIFT })),
    )
  })
})

// C1 (PP-98 PR3): a busca global navega para a própria /vouchers com um `q`
// novo. A página não remonta — o campo e a consulta precisam seguir a URL.
describe('Vouchers — navegação externa com ?q novo na mesma rota (C1)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('de /vouchers?q=AAA para /vouchers?q=BBB: campo mostra BBB e a lista busca BBB', async () => {
    function GoTo() {
      const navigate = useNavigate()
      return (
        <button type="button" onClick={() => navigate('/vouchers?q=BBB')}>
          ir
        </button>
      )
    }
    function LocationSearch() {
      return <output data-testid="location-search">{useLocation().search}</output>
    }

    renderVouchers(
      <>
        <GoTo />
        <LocationSearch />
        <Vouchers />
      </>,
      { user: central([]), initialEntries: ['/vouchers?q=AAA'] },
    )
    await waitFor(() =>
      expect(listVouchers).toHaveBeenCalledWith(expect.objectContaining({ search: 'AAA' })),
    )

    await userEvent.click(screen.getByRole('button', { name: 'ir' }))

    const input = screen.getByPlaceholderText(/Pesquisar por código/)
    await waitFor(() => expect(input).toHaveValue('BBB'))
    await waitFor(() =>
      expect(listVouchers).toHaveBeenLastCalledWith(expect.objectContaining({ search: 'BBB' })),
    )
    // Depois do debounce a URL continua com q=BBB (não é reescrita com AAA).
    await new Promise((resolve) => setTimeout(resolve, 450))
    expect(new URLSearchParams(screen.getByTestId('location-search').textContent!).get('q')).toBe(
      'BBB',
    )
    expect(input).toHaveValue('BBB')
  })
})

describe('Vouchers — navegação para o detalhe', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('clicar na linha abre /vouchers/<id>', async () => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [VOUCHER_DISPONIVEL],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(
      <Routes>
        <Route path="/vouchers" element={<Vouchers />} />
        <Route path="/vouchers/:idOrCode" element={<p>DETALHE</p>} />
      </Routes>,
      { user: pagana(UMA_SALA), initialEntries: ['/vouchers'] },
    )

    const linha = (await screen.findByText('K7M2QX')).closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')
    fireEvent.click(linha)

    expect(await screen.findByText('DETALHE')).toBeInTheDocument()
  })
})

describe('Vouchers — resposta sem code (sem canConsumeByCode)', () => {
  it('troca o código por um link "Ver voucher" e não mostra botão de copiar', async () => {
    const { code: _omitido, ...semCode } = VOUCHER_DISPONIVEL
    void _omitido
    vi.mocked(listVouchers).mockResolvedValue({
      items: [semCode as typeof VOUCHER_DISPONIVEL],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA), initialEntries: ['/vouchers'] })

    const link = await screen.findByRole('link', { name: 'Ver voucher' })
    expect(link).toHaveAttribute('href', `/vouchers/${VOUCHER_DISPONIVEL.id}`)
    expect(link.closest('tr')).not.toBeNull()
    expect(screen.queryByRole('button', { name: 'Copiar código' })).toBeNull()
  })
})

describe('Vouchers — ações da linha não abrem o detalhe', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  function renderComRotas() {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [VOUCHER_DISPONIVEL],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(
      <Routes>
        <Route path="/vouchers" element={<Vouchers />} />
        <Route path="/vouchers/:idOrCode" element={<p>DETALHE</p>} />
      </Routes>,
      { user: pagana(UMA_SALA), initialEntries: ['/vouchers'] },
    )
  }

  async function linha() {
    const tr = (await screen.findByText('K7M2QX')).closest('tr')
    if (!tr) throw new Error('linha da tabela não encontrada')
    return tr
  }

  it('Copiar código copia e fica na lista', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderComRotas()
    fireEvent.click(within(await linha()).getByRole('button', { name: 'Copiar código' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith('K7M2QX'))
    expect(screen.queryByText('DETALHE')).toBeNull()
  })

  it('PDF baixa e fica na lista', async () => {
    vi.mocked(downloadVoucherPdf).mockResolvedValue(undefined)
    renderComRotas()
    fireEvent.click(within(await linha()).getByLabelText('Baixar ticket em PDF'))
    await waitFor(() => expect(downloadVoucherPdf).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('DETALHE')).toBeNull()
  })

  it('E-mail abre o modal e fica na lista', async () => {
    renderComRotas()
    fireEvent.click(within(await linha()).getByLabelText('Enviar ticket do voucher por e-mail'))
    expect(await screen.findByText('Enviar Voucher por E-mail')).toBeInTheDocument()
    expect(screen.queryByText('DETALHE')).toBeNull()
  })
})

describe('Vouchers — PDF na lista', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  const pdfButton = () => screen.queryByLabelText('Baixar ticket em PDF')

  it('o PDF segue canIssueVouchers (como a API), não isPagana', async () => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [VOUCHER_DISPONIVEL],
      total: 1,
      limit: 50,
      offset: 0,
    })
    const semFlag = { ...pagana(UMA_SALA), permissions: [] as User['permissions'] }
    const { unmount } = renderVouchers(<Vouchers />, { user: semFlag })
    await screen.findByText('K7M2QX')
    expect(pdfButton()).toBeNull()
    unmount()

    const comFlag: User = {
      ...semFlag,
      pagana: false,
      permissions: ['canIssueVouchers'],
    }
    renderVouchers(<Vouchers />, { user: comFlag })
    await screen.findByText('K7M2QX')
    expect(pdfButton()).not.toBeNull()
  })
})

describe('Vouchers — "Utilizado em"', () => {
  afterEach(() => vi.clearAllMocks())

  const listar = (v: Partial<Voucher>) => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [{ ...VOUCHER_DISPONIVEL, ...v }],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })
  }

  it('CONSUMED sem consumedAt (espelhado do TSE já baixado) mostra "Não registrado", não "—"', async () => {
    listar({ status: 'CONSUMED', origin: 'TSE_SYNC', consumedAt: null })
    expect(await screen.findByText(/Utilizado em:/)).toHaveTextContent(
      'Utilizado em: Não registrado',
    )
  })

  it('CONSUMED com consumedAt mostra a data', async () => {
    listar({ status: 'CONSUMED', consumedAt: '2026-01-15T12:00:00.000Z' })
    expect(await screen.findByText(/Utilizado em:/)).toHaveTextContent('Utilizado em: 15/01/2026')
  })
})

describe('Vouchers — Cancelados (PP-147)', () => {
  afterEach(() => vi.clearAllMocks())

  const listar = (v: Partial<Voucher>) => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [{ ...VOUCHER_DISPONIVEL, ...v }],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })
  }

  it('a aba "Cancelados" filtra por status=CANCELLED na API', async () => {
    const user = userEvent.setup()
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

    await user.click(await screen.findByRole('button', { name: 'Cancelados' }))

    await waitFor(() =>
      expect(listVouchers).toHaveBeenLastCalledWith(
        expect.objectContaining({ status: 'CANCELLED' }),
      ),
    )
  })

  it('linha CANCELLED mostra "Cancelado" e o motivo curto; nunca "Bloqueado"', async () => {
    listar({
      status: 'CANCELLED',
      cancellation: {
        reason: 'ELO_REPLACED',
        at: '2026-10-20T12:00:00.000Z',
        byUserId: null,
        replacedBy: null,
        justification: 'texto interno da troca',
      },
    })

    expect(await screen.findByText('Substituído pela central')).toBeInTheDocument()
    expect(screen.getAllByText('Cancelado').length).toBeGreaterThan(0)
    expect(screen.queryByText('Bloqueado', { selector: 'span' })).toBeNull()
    expect(screen.queryByText('texto interno da troca')).toBeNull()
  })

  it('linha BLOCKED continua "Bloqueado"', async () => {
    listar({ status: 'BLOCKED' })

    expect(await screen.findByText('Bloqueado', { selector: 'span' })).toBeInTheDocument()
  })
})

// PP-415: a aba "Bloqueados" mandava `status=BLOCKED`, um status que o
// sistema nunca grava (sem chamador de `block()`) — a resposta vinha sempre
// vazia. Cada teste abaixo confere o status exato que a aba em questão pede.
describe('Vouchers — abas de status (PP-415)', () => {
  afterEach(() => vi.clearAllMocks())

  const renderComStatusNaUrl = (status?: string) => {
    renderVouchers(<Vouchers />, {
      user: central([]),
      initialEntries: [status ? `/vouchers?status=${status}` : '/vouchers'],
    })
  }

  it('sem status na URL (o default): "Disponíveis" pede ISSUED e AVAILABLE, não só AVAILABLE', async () => {
    renderComStatusNaUrl()
    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(vi.mocked(listVouchers).mock.lastCall?.[0]).toMatchObject({
      status: ['ISSUED', 'AVAILABLE'],
    })
    expect(screen.getByRole('button', { name: 'Disponíveis' })).toHaveClass('bg-primary')
  })

  it('"Reservados" (VALIDATED) pede só VALIDATED', async () => {
    renderComStatusNaUrl('VALIDATED')
    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(vi.mocked(listVouchers).mock.lastCall?.[0]).toMatchObject({ status: 'VALIDATED' })
    expect(screen.getByRole('button', { name: 'Reservados' })).toHaveClass('bg-primary')
  })

  it('"Consumidos" pede só CONSUMED', async () => {
    renderComStatusNaUrl('CONSUMED')
    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(vi.mocked(listVouchers).mock.lastCall?.[0]).toMatchObject({ status: 'CONSUMED' })
  })

  it('"Expirados" pede só EXPIRED', async () => {
    renderComStatusNaUrl('EXPIRED')
    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(vi.mocked(listVouchers).mock.lastCall?.[0]).toMatchObject({ status: 'EXPIRED' })
  })

  it('"Cancelados" (CANCELLED) substitui a antiga "Bloqueados": pede CANCELLED, e a aba velha não existe mais', async () => {
    renderComStatusNaUrl('CANCELLED')
    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(vi.mocked(listVouchers).mock.lastCall?.[0]).toMatchObject({ status: 'CANCELLED' })
    expect(screen.getByRole('button', { name: 'Cancelados' })).toHaveClass('bg-primary')
    expect(screen.queryByRole('button', { name: 'Bloqueados' })).not.toBeInTheDocument()
  })

  it('"Todos" (status=ALL) não manda status nenhum pra API', async () => {
    renderComStatusNaUrl('ALL')
    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(vi.mocked(listVouchers).mock.lastCall?.[0]).not.toHaveProperty('status')
  })

  // PP-207: BLOCKED nunca foi gravado pelo sistema — um filtro persistido ou
  // um link antigo com `?status=BLOCKED` cai no default em vez de travar a
  // tela numa aba que sempre volta vazia.
  it('status=BLOCKED na URL (filtro persistido antigo) cai no default: pede ISSUED e AVAILABLE', async () => {
    renderComStatusNaUrl('BLOCKED')
    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(vi.mocked(listVouchers).mock.lastCall?.[0]).toMatchObject({
      status: ['ISSUED', 'AVAILABLE'],
    })
    expect(screen.getByRole('button', { name: 'Disponíveis' })).toHaveClass('bg-primary')
  })
})

// PP-469 (Task 8): `voucher` é `cardRole: 'title'`, `status` é `'highlight'`
// e `actions` é `'actions'` — confirma que o modo cards usa esse recorte,
// não só que a tabela continua igual (já coberto pelos testes acima).
describe('Vouchers — modo cards (PP-469)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('cartão mostra o código do voucher como título, o status em destaque e os botões de ação', async () => {
    // `mockReturnValue` persistente, não `mockReturnValueOnce`: o `DataTable`
    // re-renderiza (consulta passando de pending pra resolvida) e chama
    // `useListPreferences` de novo — um `Once` só cobriria a primeira
    // chamada, e a segunda cairia no mock padrão 'table' do topo do arquivo,
    // fazendo a asserção abaixo ver a tabela em vez do card (mesmo cuidado
    // documentado em `DataTable.test.tsx`).
    vi.mocked(useListPreferences).mockReturnValue({
      columnOrder: undefined,
      hiddenColumns: [],
      viewMode: 'cards',
      setPreference: vi.fn(),
      resetToDefault: vi.fn(),
      isLoading: false,
    })
    try {
      vi.mocked(listVouchers).mockResolvedValue({
        items: [VOUCHER_DISPONIVEL],
        total: 1,
        limit: 50,
        offset: 0,
      })
      renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

      expect(await screen.findByText('K7M2QX')).toBeInTheDocument()
      expect(screen.queryByRole('table')).not.toBeInTheDocument()
      expect(screen.getByText('Disponível')).toBeInTheDocument()
      expect(screen.getByLabelText('Baixar ticket em PDF')).toBeInTheDocument()
      expect(screen.getByLabelText('Enviar ticket do voucher por e-mail')).toBeInTheDocument()
    } finally {
      vi.mocked(useListPreferences).mockReturnValue({
        columnOrder: undefined,
        hiddenColumns: [],
        viewMode: 'table',
        setPreference: vi.fn(),
        resetToDefault: vi.fn(),
        isLoading: false,
      })
    }
  })
})

// PP-470 (Task 5): `benefit` é a coluna menos crítica (secundária à
// identificação da linha, já dada por código/beneficiário/status) e some
// primeiro em telas estreitas.
describe('Vouchers — priority responsiva (PP-470)', () => {
  afterEach(() => vi.clearAllMocks())

  it('coluna "Benefício" tem priority low (some até md, só aparece em lg+)', async () => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [VOUCHER_DISPONIVEL],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

    await screen.findByText('K7M2QX')
    expect(screen.getByRole('columnheader', { name: 'Benefício' })).toHaveClass(
      'hidden',
      'lg:table-cell',
    )
  })

  // Achado 1 (revisão final PP-470): sem `priority: 'high'` na coluna que
  // identifica a linha, ela some junto com todas as colunas `'medium'`
  // (default) entre 640-767px, deixando a tabela sem jeito de saber qual
  // linha é qual.
  it('coluna "Voucher" (identifica a linha) nunca ganha classe de ocultação', async () => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [VOUCHER_DISPONIVEL],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

    await screen.findByText('K7M2QX')
    expect(screen.getByRole('columnheader', { name: 'Voucher' })).not.toHaveClass('hidden')
  })
})

// PP-427: a lista importava uma cópia de VOUCHER_STATUS_BADGE anterior ao
// PP-219, que trocava os rótulos de VALIDATED e CANCELLED.
describe('Vouchers — rótulo de status (PP-427, não regredir PP-219)', () => {
  afterEach(() => vi.clearAllMocks())

  const listar = (status: Voucher['status']) => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [{ ...VOUCHER_DISPONIVEL, status }],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })
  }

  it('VALIDATED mostra "Reservado", não "Consumido"', async () => {
    listar('VALIDATED')
    expect(await screen.findByText('Reservado')).toBeInTheDocument()
    expect(screen.queryByText('Consumido')).not.toBeInTheDocument()
  })

  it('CANCELLED mostra "Cancelado", não "Bloqueado"', async () => {
    listar('CANCELLED')
    expect(await screen.findByText('Cancelado')).toBeInTheDocument()
    expect(screen.queryByText('Bloqueado')).not.toBeInTheDocument()
  })
})

// PP-425: o cabeçalho de Beneficiário e Benefício ordena pela API
// (`beneficiary.name`/`benefit.name`); o hook já é testado em
// `use-list-state.test.tsx`, aqui se prova que a tela liga o sortKey certo.
describe('Vouchers — ordenação pelo cabeçalho (PP-425)', () => {
  afterEach(() => vi.clearAllMocks())

  const ultimoSort = () => {
    const calls = vi.mocked(listVouchers).mock.calls
    return calls[calls.length - 1][0]?.sort
  }
  const icone = (cabecalho: string) =>
    within(screen.getByRole('columnheader', { name: cabecalho }))
      .getByRole('button')
      .querySelector('svg')

  async function abrir() {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [VOUCHER_DISPONIVEL],
      total: 1,
      limit: 50,
      offset: 0,
    })
    const user = userEvent.setup()
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })
    await screen.findByText('K7M2QX')
    return user
  }

  it('Beneficiário: primeiro clique ordena crescente, o segundo inverte', async () => {
    const user = await abrir()

    await user.click(
      within(screen.getByRole('columnheader', { name: 'Beneficiário' })).getByRole('button'),
    )
    await waitFor(() => expect(ultimoSort()).toBe('beneficiary.name'))
    expect(icone('Beneficiário')).toHaveClass('lucide-chevron-up')

    await user.click(
      within(screen.getByRole('columnheader', { name: 'Beneficiário' })).getByRole('button'),
    )
    await waitFor(() => expect(ultimoSort()).toBe('-beneficiary.name'))
    expect(icone('Beneficiário')).toHaveClass('lucide-chevron-down')
  })

  it('trocar para Benefício começa crescente e a coluna anterior volta ao ícone neutro', async () => {
    const user = await abrir()

    await user.click(
      within(screen.getByRole('columnheader', { name: 'Beneficiário' })).getByRole('button'),
    )
    await waitFor(() => expect(ultimoSort()).toBe('beneficiary.name'))
    await user.click(
      within(screen.getByRole('columnheader', { name: 'Benefício' })).getByRole('button'),
    )

    await waitFor(() => expect(ultimoSort()).toBe('benefit.name'))
    expect(icone('Benefício')).toHaveClass('lucide-chevron-up')
    expect(icone('Beneficiário')).toHaveClass('lucide-chevrons-up-down')
  })
})

describe('Vouchers — referência quantitativa (PP-95)', () => {
  afterEach(() => vi.clearAllMocks())

  it('o voucher quantitativo leva o selo na coluna Status; o com valor, não', async () => {
    vi.mocked(listVouchers).mockResolvedValue({
      items: [
        {
          ...VOUCHER_DISPONIVEL,
          id: 'v-q',
          code: 'QTD-1',
          quantitativeReference: true,
          valueSnapshotCents: 0,
        },
        { ...VOUCHER_DISPONIVEL, id: 'v-f', code: 'FIN-1' },
      ],
      total: 2,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })

    const quantitativa = (await screen.findByText('QTD-1')).closest('tr')!
    expect(within(quantitativa).getByText('Cortesia')).toBeInTheDocument()
    const financeira = screen.getByText('FIN-1').closest('tr')!
    expect(within(financeira).queryByText('Cortesia')).not.toBeInTheDocument()
    expect(document.body.textContent).not.toMatch(/R\$\s*0,00/)
  })

  it('escolher "Cortesia" em "Tipo de valor" pede quantitative=true', async () => {
    const user = userEvent.setup()
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA) })
    await waitFor(() => expect(listVouchers).toHaveBeenCalled())

    await user.click(screen.getByRole('button', { name: /filtros/i }))
    await user.click(screen.getByLabelText('Tipo de valor'))
    await user.click(await screen.findByRole('option', { name: 'Cortesia' }))
    await user.click(screen.getByRole('button', { name: /aplicar/i }))

    await waitFor(() =>
      expect(vi.mocked(listVouchers).mock.calls.at(-1)?.[0]).toMatchObject({ quantitative: true }),
    )
    // O nome da URL não vaza para a API.
    expect(vi.mocked(listVouchers).mock.calls.at(-1)?.[0]).not.toHaveProperty('valueType')
  })

  it('reabrir com ?valueType= na URL refaz o recorte', async () => {
    renderVouchers(<Vouchers />, {
      user: pagana(UMA_SALA),
      initialEntries: ['/vouchers?valueType=financial'],
    })

    await waitFor(() =>
      expect(vi.mocked(listVouchers).mock.calls.at(-1)?.[0]).toMatchObject({ quantitative: false }),
    )
  })

  it('?valueType= fora da lista (link velho, URL editada) não conta como filtro nem chega à API', async () => {
    renderVouchers(<Vouchers />, {
      user: pagana(UMA_SALA),
      initialEntries: ['/vouchers?valueType=xyz'],
    })

    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    // Nenhuma consulta, nem a primeira, saiu com o valor inválido ou com um
    // `quantitative` derivado dele.
    for (const [params] of vi.mocked(listVouchers).mock.calls) {
      expect(params).not.toHaveProperty('quantitative')
      expect(params).not.toHaveProperty('valueType')
    }
    // E a toolbar não diz "1 filtro ativo" para um filtro que a API não recebeu.
    expect(screen.queryByRole('button', { name: /Filtros · \d/ })).not.toBeInTheDocument()
  })

  it('"Todos" (sem filtro) não manda quantitative', async () => {
    renderVouchers(<Vouchers />, { user: pagana(UMA_SALA), initialEntries: ['/vouchers'] })

    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(vi.mocked(listVouchers).mock.calls.at(-1)?.[0]).not.toHaveProperty('quantitative')
  })
})

describe('Vouchers — filtros de e-mail e telefone do casal (PP-680)', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  async function aplicarFiltros(
    user: ReturnType<typeof userEvent.setup>,
    valores: { email?: string; telefone?: string },
  ) {
    await user.click(await screen.findByRole('button', { name: /^Filtros/ }))
    if (valores.email !== undefined) {
      await user.type(screen.getByLabelText('E-mail do casal'), valores.email)
    }
    if (valores.telefone !== undefined) {
      await user.type(screen.getByLabelText('Telefone do casal'), valores.telefone)
    }
    await user.click(screen.getByRole('button', { name: 'Aplicar' }))
  }

  it('os dois campos aparecem nos filtros avançados', async () => {
    const user = userEvent.setup()
    renderVouchers(<Vouchers />, { user: central([]), initialEntries: ['/vouchers'] })

    await user.click(await screen.findByRole('button', { name: /^Filtros/ }))

    expect(screen.getByLabelText('E-mail do casal')).toBeInTheDocument()
    expect(screen.getByLabelText('Telefone do casal')).toBeInTheDocument()
  })

  it('e-mail aplicado vai à API como beneficiaryEmail, conta nos filtros e vira chip', async () => {
    const user = userEvent.setup()
    renderVouchers(<Vouchers />, { user: central([]), initialEntries: ['/vouchers'] })

    await aplicarFiltros(user, { email: 'maria@' })

    await waitFor(() =>
      expect(vi.mocked(listVouchers).mock.lastCall?.[0]).toEqual(
        expect.objectContaining({ beneficiaryEmail: 'maria@' }),
      ),
    )
    expect(vi.mocked(listVouchers).mock.lastCall?.[0]).not.toHaveProperty('email')
    expect(screen.getByRole('button', { name: /Filtros · 1/ })).toBeInTheDocument()
    expect(screen.getByText(/E-mail do casal: maria@/)).toBeInTheDocument()
  })

  it.each([['(62) 99999-9999'], ['62999999999'], ['+5562999999999'], ['5562999999999']])(
    'telefone "%s" chega à API em E.164',
    async (digitado) => {
      const user = userEvent.setup()
      renderVouchers(<Vouchers />, { user: central([]), initialEntries: ['/vouchers'] })

      await aplicarFiltros(user, { telefone: digitado })

      await waitFor(() =>
        expect(vi.mocked(listVouchers).mock.lastCall?.[0]).toEqual(
          expect.objectContaining({ beneficiaryPhone: '+5562999999999' }),
        ),
      )
      expect(vi.mocked(listVouchers).mock.lastCall?.[0]).not.toHaveProperty('telefone')
    },
  )

  it('telefone inválido mostra erro no campo e não consulta', async () => {
    const user = userEvent.setup()
    renderVouchers(<Vouchers />, { user: central([]), initialEntries: ['/vouchers'] })
    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    const chamadasAntes = vi.mocked(listVouchers).mock.calls.length

    await aplicarFiltros(user, { telefone: '123' })

    expect(await screen.findByRole('alert')).toHaveTextContent(/celular brasileiro/i)
    expect(screen.getByLabelText('Telefone do casal')).toHaveAttribute('aria-invalid', 'true')
    expect(vi.mocked(listVouchers).mock.calls).toHaveLength(chamadasAntes)
    expect(screen.getByLabelText('Telefone do casal')).toBeInTheDocument()
  })

  it('?telefone inválido na URL não consulta e avisa acima da lista', async () => {
    renderVouchers(<Vouchers />, {
      user: central([]),
      initialEntries: ['/vouchers?telefone=123'],
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(/Telefone do casal inválido/)
    expect(listVouchers).not.toHaveBeenCalled()
  })

  it('telefone só com espaços não vira filtro ativo nem bloqueia a consulta', async () => {
    const user = userEvent.setup()
    renderVouchers(<Vouchers />, { user: central([]), initialEntries: ['/vouchers'] })
    await waitFor(() => expect(listVouchers).toHaveBeenCalled())

    await aplicarFiltros(user, { telefone: '   ' })

    expect(await screen.findByRole('button', { name: /^Filtros$/ })).toBeInTheDocument()
    expect(screen.queryByText(/Telefone do casal inválido/)).not.toBeInTheDocument()
  })

  it('?telefone em branco na URL não bloqueia a consulta', async () => {
    renderVouchers(<Vouchers />, { user: central([]), initialEntries: ['/vouchers?telefone=%20'] })

    await waitFor(() => expect(listVouchers).toHaveBeenCalled())
    expect(screen.queryByText(/Telefone do casal inválido/)).not.toBeInTheDocument()
  })

  it('?telefone inválido na URL não mostra a lista sem filtro que já estava no cache', async () => {
    const queryClient = createTestQueryClient()
    vi.mocked(listVouchers).mockResolvedValue({
      items: [VOUCHER_DISPONIVEL],
      total: 1,
      limit: 50,
      offset: 0,
    })
    const first = renderVouchers(<Vouchers />, {
      user: pagana(UMA_SALA),
      initialEntries: ['/vouchers'],
      queryClient,
    })
    await screen.findByText('K7M2QX')
    first.unmount()
    vi.mocked(listVouchers).mockClear()

    renderVouchers(<Vouchers />, {
      user: pagana(UMA_SALA),
      initialEntries: ['/vouchers?telefone=123'],
      queryClient,
    })

    expect(await screen.findByRole('alert')).toHaveTextContent(/Telefone do casal inválido/)
    expect(screen.queryByText('K7M2QX')).not.toBeInTheDocument()
    expect(listVouchers).not.toHaveBeenCalled()
  })

  it('editar o campo com erro tira o erro dele', async () => {
    const user = userEvent.setup()
    renderVouchers(<Vouchers />, { user: central([]), initialEntries: ['/vouchers'] })
    await aplicarFiltros(user, { telefone: '123' })
    const campo = await screen.findByLabelText('Telefone do casal')
    expect(campo).toHaveAttribute('aria-invalid', 'true')

    await user.type(campo, '4')

    expect(campo).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByText(/celular brasileiro/i)).not.toBeInTheDocument()
  })

  it('recarregar com ?email e ?telefone na URL mantém os filtros ativos', async () => {
    renderVouchers(<Vouchers />, {
      user: central([]),
      initialEntries: ['/vouchers?email=maria&telefone=(62)%2099999-9999'],
    })

    await waitFor(() =>
      expect(listVouchers).toHaveBeenCalledWith(
        expect.objectContaining({
          beneficiaryEmail: 'maria',
          beneficiaryPhone: '+5562999999999',
        }),
      ),
    )
    expect(await screen.findByRole('button', { name: /Filtros · 2/ })).toBeInTheDocument()
    expect(screen.getByText(/E-mail do casal: maria/)).toBeInTheDocument()
    expect(screen.getByText(/Telefone do casal: \(62\) 99999-9999/)).toBeInTheDocument()
  })

  it('remover o chip tira o parâmetro da consulta', async () => {
    const user = userEvent.setup()
    renderVouchers(<Vouchers />, {
      user: central([]),
      initialEntries: ['/vouchers?email=maria'],
    })
    await user.click(await screen.findByRole('button', { name: 'Remover filtro E-mail do casal' }))

    await waitFor(() =>
      expect(vi.mocked(listVouchers).mock.lastCall?.[0]).not.toHaveProperty('beneficiaryEmail'),
    )
  })

  it('sem code, a linha identifica o voucher por casal, benefício e datas', async () => {
    const { code: _omitido, ...semCode } = VOUCHER_DISPONIVEL
    void _omitido
    vi.mocked(listVouchers).mockResolvedValue({
      items: [semCode as typeof VOUCHER_DISPONIVEL],
      total: 1,
      limit: 50,
      offset: 0,
    })
    renderVouchers(<Vouchers />, { user: central([]), initialEntries: ['/vouchers'] })

    const linha = (await screen.findByRole('link', { name: 'Ver voucher' })).closest('tr')
    if (!linha) throw new Error('linha da tabela não encontrada')
    expect(within(linha).getByText('Maria e João')).toBeInTheDocument()
    expect(within(linha).getByText(/CARAUBA BEACH/)).toBeInTheDocument()
    expect(within(linha).getByText(/Emitido em:/)).toBeInTheDocument()
    expect(within(linha).getByText(/Expira em:/)).toBeInTheDocument()
  })
})
