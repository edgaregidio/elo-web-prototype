import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../test/renderWithProviders'
import { Vouchers } from './Vouchers'
import type { Membership, User } from '../features/auth/types/auth.types'
import type { Beneficiary } from '../features/beneficiaries/types/beneficiary.types'
import type { Benefit } from '../features/benefits/types/benefit.types'
import { listCompanyUnits } from '../features/companies/api/companies-api'
import { issueVoucher } from '../features/vouchers/api/vouchers-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'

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
  valueTierCents: 15000,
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
  return { ...actual, listCompanyUnits: vi.fn() }
})

vi.mock('../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

function central(memberships: Membership[]): User {
  return {
    id: 'u1',
    tenant: 'gav',
    establishmentId: null,
    establishment: null,
    permissions: ['canIssueVouchers'],
    pagana: false,
    memberships,
    cities: [],
  }
}

const UMA_SALA: Membership[] = [{ company: PAR, allUnits: false, units: [GRAMADO[0]] }]
const CINCO_SALAS: Membership[] = [{ company: PAR, allUnits: false, units: GRAMADO }]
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

describe('Vouchers — Novo Voucher com empresa/sala', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('1 sala: não pergunta nada e não manda sala nem empresa (a API deduz)', async () => {
    const user = userEvent.setup()
    vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
    renderWithProviders(<Vouchers />, { user: central(UMA_SALA) })

    await abrirNovoVoucher(user)
    await escolherBeneficiarioEBeneficio(user, /Maria e João/)

    expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()
    expect(screen.queryByLabelText('Empresa emissora')).not.toBeInTheDocument()

    await user.click(botaoEmitir())

    await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
    expect(vi.mocked(issueVoucher).mock.calls[0][0]).toEqual({
      beneficiaryId: CASAL.id,
      benefitId: BENEFICIO.id,
      origin: 'MANUAL_EXCEPTION',
    })
  })

  it('5 salas: casal exige "Sala de vendas" e manda salesUnitId', async () => {
    const user = userEvent.setup()
    vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
    renderWithProviders(<Vouchers />, { user: central(CINCO_SALAS) })

    await abrirNovoVoucher(user)
    await escolherBeneficiarioEBeneficio(user, /Maria e João/)

    expect(screen.queryByLabelText('Empresa emissora')).not.toBeInTheDocument()
    expect(await screen.findByLabelText('Sala de vendas')).toBeInTheDocument()
    expect(botaoEmitir()).toBeDisabled()

    await escolherOpcao(user, 'Sala de vendas', /GRAMADO - NOITE/)
    expect(botaoEmitir()).toBeEnabled()
    await user.click(botaoEmitir())

    await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
    expect(vi.mocked(issueVoucher).mock.calls[0][0]).toEqual({
      beneficiaryId: CASAL.id,
      benefitId: BENEFICIO.id,
      origin: 'MANUAL_EXCEPTION',
      salesUnitId: 'u-noite',
    })
    expect(listCompanyUnits).not.toHaveBeenCalled()
  })

  it('7 empresas inteiras: exige "Empresa emissora", busca as salas ativas e exige a sala', async () => {
    const user = userEvent.setup()
    vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
    vi.mocked(listCompanyUnits).mockResolvedValue({
      items: GRAMADO.map((u) => ({
        ...u,
        companyId: PAR.id,
        address: null,
        cityText: 'Gramado',
        cityId: null,
        city: null,
        active: true,
        activatable: true,
        policy: { status: 'ACTIVE', syncVouchers: true, sendIssuedEmail: false, syncFrom: null },
        createdAt: '',
        updatedAt: '',
      })),
      total: GRAMADO.length,
      limit: 200,
      offset: 0,
    })
    renderWithProviders(<Vouchers />, { user: central(SETE_EMPRESAS) })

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
    expect(vi.mocked(issueVoucher).mock.calls[0][0]).toEqual({
      beneficiaryId: CASAL.id,
      benefitId: BENEFICIO.id,
      origin: 'MANUAL_EXCEPTION',
      issuerCompanyId: PAR.id,
      salesUnitId: 'u-dia',
    })
  })

  it('PJ com 5 salas: nunca pergunta sala nem manda salesUnitId', async () => {
    const user = userEvent.setup()
    vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
    renderWithProviders(<Vouchers />, { user: central(CINCO_SALAS) })

    await abrirNovoVoucher(user)
    await escolherBeneficiarioEBeneficio(user, /Padaria Bela Vista/)

    expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()
    expect(botaoEmitir()).toBeEnabled()
    await user.click(botaoEmitir())

    await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
    expect(vi.mocked(issueVoucher).mock.calls[0][0]).toEqual({
      beneficiaryId: PJ.id,
      benefitId: BENEFICIO.id,
      origin: 'MANUAL_EXCEPTION',
    })
  })

  it('PJ com 7 empresas: pergunta a empresa, não a sala, e não consulta unidades', async () => {
    const user = userEvent.setup()
    vi.mocked(issueVoucher).mockResolvedValue({ id: 'v1', code: 'ABC123' } as never)
    renderWithProviders(<Vouchers />, { user: central(SETE_EMPRESAS) })

    await abrirNovoVoucher(user)
    await escolherBeneficiarioEBeneficio(user, /Padaria Bela Vista/)
    await escolherOpcao(user, 'Empresa emissora', /GAV TIMESHARE/)

    expect(screen.queryByLabelText('Sala de vendas')).not.toBeInTheDocument()
    await user.click(botaoEmitir())

    await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
    expect(vi.mocked(issueVoucher).mock.calls[0][0]).toEqual({
      beneficiaryId: PJ.id,
      benefitId: BENEFICIO.id,
      origin: 'MANUAL_EXCEPTION',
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
    renderWithProviders(<Vouchers />, { user: central(UMA_SALA) })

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
