import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { IssueVoucherModal } from './IssueVoucherModal'
import type { Membership } from '../../auth/types/auth.types'
import type { Beneficiary } from '../../beneficiaries/types/beneficiary.types'
import type { Benefit } from '../../benefits/types/benefit.types'
import { issueVoucher } from '../api/vouchers-api'
import type { Voucher } from '../types/voucher.types'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'

const PJ: Beneficiary = {
  id: 'ben-pj',
  kind: 'COMPANY',
  name: 'Padaria Bela Vista',
  phone: null,
  email: null,
  profile: { classification: 'UNKNOWN', document: null, legalName: null },
  source: 'INTERNAL',
  sync: { status: null, requestedAt: null, error: null },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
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

const BENEFICIO_VARIOS: Benefit = {
  ...BENEFICIO,
  id: 'benefit-2',
  name: 'SALINAS PREMIUM',
  valueOptionsCents: [5000, 10000, 15000],
}

const VOUCHER = { id: 'v1', code: 'ABC123' } as Voucher
const ISSUING_PERMISSIONS = ['canIssueVouchers', 'canGenerateCorporateGifts']

// Um vínculo só, uma empresa só: a API deduz tudo e o modal não pergunta nada
// além do benefício — o que deixa estes testes focados no CONTRATO do modal
// (modos, callbacks, fechamento), não nas regras de empresa/sala, que já
// têm os seus em `Vouchers.test.tsx` e `Beneficiaries.test.tsx`.
const UM_VINCULO: Membership[] = [
  { company: { id: 'c-par', name: 'PORTO ALTO RESORT' }, allUnits: true, units: [] },
]

vi.mock('../api/vouchers-api', () => ({ issueVoucher: vi.fn() }))

vi.mock('../../beneficiaries/api/beneficiaries-api', () => ({
  listBeneficiaries: vi.fn(() => Promise.resolve({ items: [PJ], total: 1, limit: 20, offset: 0 })),
  getBeneficiary: vi.fn(() => Promise.resolve(PJ)),
}))

vi.mock('../../benefits/api/benefits-api', () => ({
  listBenefits: vi.fn(() =>
    Promise.resolve({ items: [BENEFICIO, BENEFICIO_VARIOS], total: 2, limit: 20, offset: 0 }),
  ),
  getBenefit: vi.fn((id: string) =>
    Promise.resolve(id === BENEFICIO_VARIOS.id ? BENEFICIO_VARIOS : BENEFICIO),
  ),
}))

vi.mock('../../companies/api/companies-api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../companies/api/companies-api')>()
  return { ...actual, listCompanies: vi.fn(), listCompanyUnits: vi.fn() }
})

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

async function escolherOpcao(
  user: ReturnType<typeof userEvent.setup>,
  campo: string,
  opcao: RegExp,
) {
  await user.click(screen.getByLabelText(campo))
  await user.click(await screen.findByRole('option', { name: opcao }))
}

const botaoEmitir = () => screen.getByRole('button', { name: 'Emitir Voucher' })

describe('IssueVoucherModal', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  describe('com beneficiário fixo (linha de Beneficiários)', () => {
    it('mostra "Emitir Voucher" com o nome, sem picker de beneficiário', async () => {
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      expect(screen.getByRole('heading', { name: 'Emitir Voucher' })).toBeInTheDocument()
      expect(screen.getByText('Padaria Bela Vista')).toBeInTheDocument()
      expect(screen.queryByLabelText('Beneficiário')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Selecione o Benefício')).toBeInTheDocument()
    })

    it('ao emitir, entrega voucher e beneficiário em onIssued e SÓ DEPOIS fecha', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValueOnce(VOUCHER)
      const ordem: string[] = []
      const onIssued = vi.fn(async () => {
        ordem.push('issued')
      })
      const onClose = vi.fn(() => {
        ordem.push('close')
      })

      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={onClose} onIssued={onIssued} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(onIssued).toHaveBeenCalledWith(VOUCHER, PJ)
      expect(ordem).toEqual(['issued', 'close'])
      expect(vi.mocked(issueVoucher).mock.calls[0][0]).toEqual({
        beneficiaryId: PJ.id,
        benefitId: BENEFICIO.id,
        origin: 'INTERNAL',
      })
    })

    it('PP-300: emissão comum pela tela é origem INTERNAL, nunca exceção manual', async () => {
      // `MANUAL_EXCEPTION` é o protocolo de exceção do balcão (PRD FR-EXC-*),
      // um fluxo à parte; gravá-la aqui fazia toda emissão da Web aparecer
      // como "Exceção manual" no detalhe e nos relatórios.
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValueOnce(VOUCHER)

      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(vi.mocked(issueVoucher).mock.calls[0][0].origin).toBe('INTERNAL')
    })

    it('recusa da API: traduz o erro, não chama onIssued e o modal fica aberto', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({
          message: 'A API respondeu com status 422',
          status: 422,
          responseBody: { code: 'BENEFIT_NOT_ELIGIBLE_FOR_KIND', message: 'x' },
        }),
      )
      const onIssued = vi.fn()
      const onClose = vi.fn()

      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={onClose} onIssued={onIssued} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Benefício não elegível',
          expect.stringContaining('PJ'),
        ),
      )
      expect(onIssued).not.toHaveBeenCalled()
      expect(onClose).not.toHaveBeenCalled()
      expect(screen.getByRole('heading', { name: 'Emitir Voucher' })).toBeInTheDocument()
    })
  })

  describe('sem beneficiário fixo (Novo Voucher)', () => {
    it('mostra "Novo Voucher" com picker de beneficiário e trava o botão até escolher os dois', async () => {
      const user = userEvent.setup()
      renderWithProviders(<IssueVoucherModal onClose={vi.fn()} onIssued={vi.fn()} />, {
        user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }),
      })

      expect(screen.getByRole('heading', { name: 'Novo Voucher' })).toBeInTheDocument()
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Beneficiário', /Padaria Bela Vista/)
      expect(botaoEmitir()).toBeDisabled()

      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      expect(botaoEmitir()).toBeEnabled()
    })
  })

  describe('valor do voucher (lista de valores do benefício)', () => {
    const renderFixo = () =>
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

    it('benefício de um valor: sem seletor, POST sem valueCents', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValueOnce(VOUCHER)
      renderFixo()

      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      expect(screen.queryByRole('radiogroup', { name: 'Valor do voucher' })).toBeNull()
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(vi.mocked(issueVoucher).mock.calls[0][0]).not.toHaveProperty('valueCents')
    })

    it('vários valores: seletor obrigatório, sem pré-seleção; POST leva o escolhido', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValueOnce(VOUCHER)
      renderFixo()

      await escolherOpcao(user, 'Selecione o Benefício', /SALINAS PREMIUM/)
      const group = screen.getByRole('radiogroup', { name: 'Valor do voucher' })
      expect(
        within(group)
          .getAllByRole('radio')
          .every((r) => !(r as HTMLInputElement).checked),
      ).toBe(true)
      expect(botaoEmitir()).toBeDisabled()

      await user.click(within(group).getByLabelText(/R\$.100,00/))
      expect(botaoEmitir()).toBeEnabled()
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(vi.mocked(issueVoucher).mock.calls[0][0]).toMatchObject({
        benefitId: BENEFICIO_VARIOS.id,
        valueCents: 10000,
      })
    })

    it('cada opção de valor tem foco visível (o radio é sr-only)', async () => {
      const user = userEvent.setup()
      renderFixo()

      await escolherOpcao(user, 'Selecione o Benefício', /SALINAS PREMIUM/)
      const group = screen.getByRole('radiogroup', { name: 'Valor do voucher' })
      expect(group).not.toHaveAttribute('aria-label')
      for (const radio of within(group).getAllByRole('radio')) {
        expect(radio).toHaveClass('sr-only')
        expect(radio.closest('label')).toHaveClass('has-[:focus-visible]:ring-2')
      }
    })

    it('trocar de benefício limpa o valor escolhido', async () => {
      const user = userEvent.setup()
      renderFixo()

      await escolherOpcao(user, 'Selecione o Benefício', /SALINAS PREMIUM/)
      await user.click(screen.getByLabelText(/R\$.100,00/))
      expect(botaoEmitir()).toBeEnabled()

      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      // O campo segue focado depois de escolher; o próximo clique nele fecharia
      // a lista em vez de abri-la.
      await user.click(document.body)
      await escolherOpcao(user, 'Selecione o Benefício', /SALINAS PREMIUM/)

      const group = screen.getByRole('radiogroup', { name: 'Valor do voucher' })
      expect(
        within(group)
          .getAllByRole('radio')
          .every((r) => !(r as HTMLInputElement).checked),
      ).toBe(true)
      expect(botaoEmitir()).toBeDisabled()
    })

    it('422 VOUCHER_VALUE_NOT_ALLOWED tem mensagem própria', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({
          message: 'A API respondeu com status 422',
          status: 422,
          code: 'VOUCHER_VALUE_NOT_ALLOWED',
        }),
      )
      renderFixo()

      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Valor fora da lista',
          expect.stringContaining('Escolha um dos valores'),
        ),
      )
    })
  })

  it('Escape e "Cancelar" chamam onClose', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderWithProviders(
      <IssueVoucherModal fixedBeneficiary={PJ} onClose={onClose} onIssued={vi.fn()} />,
      { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
    )

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })

  it('bloqueia emissão para PJ sem canGenerateCorporateGifts (para não-Pagana)', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
      {
        user: {
          id: 'u-1',
          name: 'Central',
          email: 'x@y.com',
          tenant: 'test-tenant',
          permissions: ['canIssueVouchers'],
          memberships: UM_VINCULO,
          establishmentId: null,
          role: null,
        },
      },
    )

    await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
    expect(botaoEmitir()).toBeDisabled()
  })

  it('permite emissão para PJ sem canGenerateCorporateGifts se for conta Pagana', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
      { user: paganaUser({ memberships: UM_VINCULO, permissions: ['canIssueVouchers'] }) },
    )

    await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
    expect(botaoEmitir()).toBeEnabled()
  })
})
