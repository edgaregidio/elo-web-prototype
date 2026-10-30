import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { MutationCache, QueryClient } from '@tanstack/react-query'
import { presentMutationErrorGlobally } from '../../../lib/query/query-client'
import { webErrorPresenter } from '../../../lib/errors'
import { IssueVoucherModal } from './IssueVoucherModal'
import type { Membership } from '../../auth/types/auth.types'
import type { Beneficiary } from '../../beneficiaries/types/beneficiary.types'
import { listBeneficiaries } from '../../beneficiaries/api/beneficiaries-api'
import type { Benefit } from '../../benefits/types/benefit.types'
import { listCompanyUnits } from '../../companies/api/companies-api'
import { getBeneficiaryActiveVouchers, issueVoucher } from '../api/vouchers-api'
import type { ActiveVoucherItem, Voucher } from '../types/voucher.types'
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

const CASAL: Beneficiary = {
  id: 'ben-casal',
  kind: 'COUPLE',
  name: 'Ana e Beto',
  phone: '+5511999999999',
  email: null,
  profile: { partnerOneName: 'Ana', partnerTwoName: 'Beto' },
  source: 'TSE',
  sync: { status: 'SYNCED', requestedAt: null, error: null },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const VOUCHER = { id: 'v1', code: 'ABC123' } as Voucher
const ISSUING_PERMISSIONS = ['canIssueVouchers', 'canGenerateCorporateGifts']
const ATIVO: ActiveVoucherItem = {
  id: 'v-ativo',
  code: 'OLD111',
  status: 'ISSUED',
  benefit: { id: BENEFICIO.id, name: BENEFICIO.name },
  establishment: { id: 'est-1', name: 'LAGOA DO PARAISO' },
  issuedAt: '2026-09-01T10:00:00.000Z',
  expiresAt: '2026-12-01T10:00:00.000Z',
}

// Um vínculo só, uma empresa só: a API deduz tudo e o modal não pergunta nada
// além do benefício — o que deixa estes testes focados no CONTRATO do modal
// (modos, callbacks, fechamento), não nas regras de empresa/sala, que já
// têm os seus em `Vouchers.test.tsx` e `Beneficiaries.test.tsx`.
const UM_VINCULO: Membership[] = [
  { company: { id: 'c-par', name: 'PORTO ALTO RESORT' }, allUnits: true, units: [] },
]

vi.mock('../api/vouchers-api', () => ({
  issueVoucher: vi.fn(),
  getBeneficiaryActiveVouchers: vi.fn(() =>
    Promise.resolve({ active: [], justificationRequired: false }),
  ),
}))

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
    // Só os `spyOn` (vitest 4): um assert que falha não deixa o presenter mudo.
    vi.restoreAllMocks()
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

    it('ao emitir, refaz os números do Início sem esperar por eles para fechar', async () => {
      const user = userEvent.setup()
      vi.mocked(issueVoucher).mockResolvedValueOnce(VOUCHER)
      const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
      // A invalidação por predicado (os números) nunca termina: o agregado lento.
      const invalidate = vi
        .spyOn(queryClient, 'invalidateQueries')
        .mockImplementation((filters) =>
          filters && 'predicate' in filters && filters.predicate
            ? new Promise(() => {})
            : Promise.resolve(),
        )
      const onClose = vi.fn()

      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={onClose} onIssued={vi.fn()} />,
        {
          user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }),
          queryClient,
        },
      )

      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
      expect(invalidate).toHaveBeenCalledWith({ predicate: expect.any(Function) })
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
        // PP-300: emissão comum é INTERNAL. `MANUAL_EXCEPTION` é o protocolo
        // de exceção do balcão (PRD FR-EXC-*), um fluxo à parte.
        origin: 'INTERNAL',
      })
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
        // PJ é COMPANY: precisa de `canGenerateCorporateGifts` além de
        // `canIssueVouchers`, senão o botão nunca habilita (canSubmit).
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

  // PP-147 tirou o gate de casal, mas o de PJ ficou: a API responde 403 a PJ
  // sem canGenerateCorporateGifts (PP-489). Conta central não-Pagana só com
  // canIssueVouchers: a busca não oferece PJ e o botão não habilita para PJ.
  const CENTRAL_SO_EMITE = {
    id: 'u-1',
    name: 'Central',
    email: 'x@y.com',
    tenant: 'test-tenant',
    permissions: ['canIssueVouchers'],
    memberships: UM_VINCULO,
    establishmentId: null,
    role: null,
  }

  it('PJ sem canGenerateCorporateGifts, conta não-Pagana: o botão não habilita e nada é emitido', async () => {
    const user = userEvent.setup()
    renderWithProviders(
      <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
      { user: CENTRAL_SO_EMITE },
    )

    await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
    expect(botaoEmitir()).toBeDisabled()
    expect(issueVoucher).not.toHaveBeenCalled()
  })

  it('conta central não-Pagana sem a flag: a busca de beneficiário pede só casais', async () => {
    const user = userEvent.setup()
    renderWithProviders(<IssueVoucherModal onClose={vi.fn()} onIssued={vi.fn()} />, {
      user: CENTRAL_SO_EMITE,
    })

    await user.click(screen.getByLabelText('Beneficiário'))
    await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
    expect(vi.mocked(listBeneficiaries).mock.calls.at(-1)?.[0]).toMatchObject({ kind: 'COUPLE' })
  })

  it('conta central não-Pagana com a flag: a busca não filtra por tipo', async () => {
    const user = userEvent.setup()
    renderWithProviders(<IssueVoucherModal onClose={vi.fn()} onIssued={vi.fn()} />, {
      user: { ...CENTRAL_SO_EMITE, permissions: ISSUING_PERMISSIONS },
    })

    await user.click(screen.getByLabelText('Beneficiário'))
    await waitFor(() => expect(listBeneficiaries).toHaveBeenCalled())
    expect(vi.mocked(listBeneficiaries).mock.calls.at(-1)?.[0]?.kind).toBeUndefined()
  })

  describe('vouchers ativos e justificativa (PP-144/PP-147)', () => {
    afterEach(() => {
      vi.mocked(getBeneficiaryActiveVouchers).mockReset()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValue({
        active: [],
        justificationRequired: false,
      })
    })

    it('casal sem voucher ativo: exige justificativa (15+ caracteres) e manda no POST', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValueOnce({
        active: [],
        justificationRequired: true,
      })
      // Casal pede sala de vendas; uma única sala é deduzida em silêncio,
      // sem exigir um select além da justificativa.
      vi.mocked(listCompanyUnits).mockResolvedValueOnce({
        items: [
          {
            id: 'unit-1',
            name: 'Sala Principal',
            companyId: 'c-par',
            address: null,
            cityText: null,
            cityId: null,
            city: null,
            active: true,
            activatable: true,
            tseId: null,
            policy: {
              status: 'ACTIVE',
              syncVouchers: true,
              sendIssuedEmail: false,
              syncFrom: null,
            },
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
      vi.mocked(issueVoucher).mockResolvedValueOnce(VOUCHER)
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={CASAL} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      expect(botaoEmitir()).toBeDisabled()

      // Justificativa ANTES do benefício: escolher o benefício por último
      // evita reabrir o combobox dele (que segue focado após escolher) entre
      // a escolha e o envio.
      const campo = await screen.findByLabelText('Justificativa')
      await user.type(campo, 'curta')
      expect(botaoEmitir()).toBeDisabled()

      await user.clear(campo)
      await user.type(campo, 'Casal pediu reemissão por perda do ticket original')
      expect(botaoEmitir()).toBeDisabled() // falta o benefício

      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      expect(botaoEmitir()).toBeEnabled()
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(vi.mocked(issueVoucher).mock.calls[0][0]).toMatchObject({
        beneficiaryId: CASAL.id,
        justification: 'Casal pediu reemissão por perda do ticket original',
      })
      expect(vi.mocked(issueVoucher).mock.calls[0][0]).not.toHaveProperty('replaceVoucherId')
    })

    it('PJ com voucher ativo: mostra o aviso; "Emitir um segundo" libera o formulário com justificativa', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValueOnce({
        active: [ATIVO],
        justificationRequired: true,
      })
      vi.mocked(issueVoucher).mockResolvedValueOnce(VOUCHER)
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      expect(await screen.findByText('Beneficiário já tem voucher ativo')).toBeInTheDocument()
      expect(screen.getByText('OLD111')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Emitir um segundo' }))

      expect(screen.queryByText('Beneficiário já tem voucher ativo')).toBeNull()
      expect(botaoEmitir()).toBeDisabled()
      // Justificativa ANTES do benefício: selecionar o benefício por último
      // evita reabrir o combobox dele (que segue focado após escolher) entre
      // a escolha e o envio.
      await user.type(
        await screen.findByLabelText('Justificativa'),
        'Segundo voucher pedido pelo financeiro',
      )
      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(vi.mocked(issueVoucher).mock.calls[0][0]).toMatchObject({
        justification: 'Segundo voucher pedido pelo financeiro',
      })
      expect(vi.mocked(issueVoucher).mock.calls[0][0]).not.toHaveProperty('replaceVoucherId')
    })

    it('PJ com voucher ativo: "Trocar" leva o replaceVoucherId, mostra a nota e exige justificativa', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValueOnce({
        active: [ATIVO],
        justificationRequired: true,
      })
      vi.mocked(issueVoucher).mockResolvedValueOnce(VOUCHER)
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await screen.findByText('Beneficiário já tem voucher ativo')
      await user.click(screen.getByRole('button', { name: 'Trocar' }))

      expect(screen.getByText(/vai substituir o voucher/)).toHaveTextContent('OLD111')
      await user.type(
        await screen.findByLabelText('Justificativa'),
        'Troca por voucher com valor errado',
      )
      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await waitFor(() => expect(issueVoucher).toHaveBeenCalledTimes(1))
      expect(vi.mocked(issueVoucher).mock.calls[0][0]).toMatchObject({
        replaceVoucherId: ATIVO.id,
        justification: 'Troca por voucher com valor errado',
      })
    })

    it('422 JUSTIFICATION_REQUIRED devolve o foco ao campo Justificativa', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValueOnce({
        active: [],
        justificationRequired: true,
      })
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({
          message: 'A API respondeu com status 422',
          status: 422,
          code: 'JUSTIFICATION_REQUIRED',
        }),
      )
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      const campo = await screen.findByLabelText('Justificativa')
      await user.type(campo, 'Segundo voucher pedido pelo financeiro')
      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await waitFor(() => expect(notify.error).toHaveBeenCalled())
      await waitFor(() => expect(campo).toHaveFocus())
    })

    it('VALIDATED (reservado no balcão) aparece no aviso, mas "Trocar" fica desabilitado', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValueOnce({
        active: [{ ...ATIVO, status: 'VALIDATED' }],
        justificationRequired: true,
      })
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await screen.findByText('Beneficiário já tem voucher ativo')
      const trocar = screen.getByRole('button', { name: 'Trocar' })
      expect(trocar).toBeDisabled()
      expect(trocar).toHaveAccessibleDescription(/Reservado no balcão/)
      expect(trocar).not.toHaveAttribute('title')
      expect(screen.getByText(/Nenhum dos ativos pode ser trocado agora/)).toBeInTheDocument()
      // Emitir um segundo continua possível.
      await user.click(screen.getByRole('button', { name: 'Emitir um segundo' }))
      expect(await screen.findByLabelText('Justificativa')).toBeInTheDocument()
    })

    it('operador de parceiro não vê "Trocar": a troca é só da central (403 REPLACE_RESTRICTED_TO_CENTRAL)', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValueOnce({
        active: [ATIVO],
        justificationRequired: true,
      })
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        {
          user: paganaUser({
            pagana: false,
            establishmentId: 'est-1',
            memberships: UM_VINCULO,
            permissions: [...ISSUING_PERMISSIONS, 'canGenerateCorporateGifts'],
          }),
        },
      )

      await screen.findByText('Beneficiário já tem voucher ativo')
      expect(screen.queryByRole('button', { name: 'Trocar' })).toBeNull()
      expect(screen.getByText(/A troca é feita pela central/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Emitir um segundo' }))
      expect(await screen.findByLabelText('Justificativa')).toBeInTheDocument()
    })

    it('trata o próprio erro e o default global do MutationCache fica mudo (sem isso o toast dobra)', async () => {
      const user = userEvent.setup()
      const queryClient = new QueryClient({
        mutationCache: new MutationCache({ onError: presentMutationErrorGlobally }),
        defaultOptions: {
          queries: { retry: false, staleTime: 0, gcTime: Infinity },
          mutations: { retry: false },
        },
      })
      const present = vi.spyOn(webErrorPresenter, 'present').mockImplementation(() => {})
      vi.mocked(notify.error).mockClear()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValueOnce({
        active: [],
        justificationRequired: true,
      })
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({
          message: 'A API respondeu com status 422',
          status: 422,
          code: 'JUSTIFICATION_REQUIRED',
        }),
      )
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        {
          user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }),
          queryClient,
        },
      )

      await user.type(
        await screen.findByLabelText('Justificativa'),
        'Segundo voucher pedido pelo financeiro',
      )
      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
      expect(present).not.toHaveBeenCalled()
    })

    it('"Desfazer troca" volta ao aviso e solta o replaceVoucherId', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValue({
        active: [ATIVO],
        justificationRequired: true,
      })
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await screen.findByText('Beneficiário já tem voucher ativo')
      await user.click(screen.getByRole('button', { name: 'Trocar' }))
      await user.click(screen.getByRole('button', { name: 'Desfazer troca' }))

      expect(await screen.findByText('Beneficiário já tem voucher ativo')).toBeInTheDocument()
      expect(screen.queryByText(/vai substituir o voucher/)).toBeNull()
    })

    it('VOUCHER_NOT_ACTIVE na troca solta a escolha e devolve o aviso', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValue({
        active: [ATIVO],
        justificationRequired: true,
      })
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({
          message: 'A API respondeu com status 409',
          status: 409,
          code: 'VOUCHER_NOT_ACTIVE',
        }),
      )
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await screen.findByText('Beneficiário já tem voucher ativo')
      await user.click(screen.getByRole('button', { name: 'Trocar' }))
      await user.type(
        await screen.findByLabelText('Justificativa'),
        'Troca por voucher com valor errado',
      )
      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      expect(await screen.findByText('Beneficiário já tem voucher ativo')).toBeInTheDocument()
      expect(screen.queryByText(/vai substituir o voucher/)).toBeNull()
    })

    it.each([
      ['404 sem código (voucher fora do escopo)', { status: 404 }],
      ['403 REPLACE_RESTRICTED_TO_CENTRAL', { status: 403, code: 'REPLACE_RESTRICTED_TO_CENTRAL' }],
    ])('%s na troca solta a escolha e devolve o aviso', async (_nome, resposta) => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValue({
        active: [ATIVO],
        justificationRequired: true,
      })
      vi.mocked(issueVoucher).mockRejectedValueOnce(new ApiError({ message: 'x', ...resposta }))
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await screen.findByText('Beneficiário já tem voucher ativo')
      await user.click(screen.getByRole('button', { name: 'Trocar' }))
      await user.type(
        await screen.findByLabelText('Justificativa'),
        'Troca por voucher com valor errado',
      )
      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      expect(await screen.findByText('Beneficiário já tem voucher ativo')).toBeInTheDocument()
      expect(screen.queryByText(/vai substituir o voucher/)).toBeNull()
    })

    it('depois de um 403 REPLACE_RESTRICTED_TO_CENTRAL o aviso não oferece "Trocar" de novo', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValue({
        active: [ATIVO],
        justificationRequired: true,
      })
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({ message: 'x', status: 403, code: 'REPLACE_RESTRICTED_TO_CENTRAL' }),
      )
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await screen.findByText('Beneficiário já tem voucher ativo')
      await user.click(screen.getByRole('button', { name: 'Trocar' }))
      await user.type(
        await screen.findByLabelText('Justificativa'),
        'Troca por voucher com valor errado',
      )
      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await screen.findByText('Beneficiário já tem voucher ativo')
      // Como para o parceiro: sem "Trocar", só "Emitir um segundo".
      expect(screen.queryByRole('button', { name: 'Trocar' })).toBeNull()
    })

    it('404 sem código na troca cita benefício OU voucher a trocar (a API não distingue)', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValue({
        active: [ATIVO],
        justificationRequired: true,
      })
      vi.mocked(issueVoucher).mockRejectedValueOnce(new ApiError({ message: 'x', status: 404 }))
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await screen.findByText('Beneficiário já tem voucher ativo')
      await user.click(screen.getByRole('button', { name: 'Trocar' }))
      await user.type(
        await screen.findByLabelText('Justificativa'),
        'Troca por voucher com valor errado',
      )
      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await waitFor(() =>
        expect(notify.error).toHaveBeenCalledWith(
          'Não encontrado',
          expect.stringContaining('beneficiário, o benefício ou o voucher escolhido para trocar'),
        ),
      )
    })

    it('Esc no aviso aciona só o "Voltar" dele, sem fechar o modal', async () => {
      const user = userEvent.setup()
      const onClose = vi.fn()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValueOnce({
        active: [ATIVO],
        justificationRequired: true,
      })
      renderWithProviders(<IssueVoucherModal onClose={onClose} onIssued={vi.fn()} />, {
        user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }),
      })

      await escolherOpcao(user, 'Beneficiário', /Padaria Bela Vista/)
      await screen.findByText('Beneficiário já tem voucher ativo')
      await user.keyboard('{Escape}')

      expect(onClose).not.toHaveBeenCalled()
      expect(screen.queryByText('Beneficiário já tem voucher ativo')).toBeNull()
    })

    it('422 JUSTIFICATION_REQUIRED mostra o campo mesmo que a consulta de ativos tenha dito que não precisa', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValueOnce({
        active: [],
        justificationRequired: false,
      })
      vi.mocked(issueVoucher).mockRejectedValueOnce(
        new ApiError({
          message: 'A API respondeu com status 422',
          status: 422,
          code: 'JUSTIFICATION_REQUIRED',
        }),
      )
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={vi.fn()} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      expect(screen.queryByLabelText('Justificativa')).toBeNull()
      await user.click(botaoEmitir())

      const campo = await screen.findByLabelText('Justificativa')
      await waitFor(() => expect(campo).toHaveFocus())
    })

    it('depois de emitir, o aviso de voucher ativo não reabre com o voucher recém-emitido', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers)
        .mockResolvedValueOnce({ active: [], justificationRequired: false })
        .mockResolvedValue({ active: [ATIVO], justificationRequired: true })
      vi.mocked(issueVoucher).mockResolvedValueOnce(VOUCHER)
      let liberar: () => void = () => {}
      const onIssued = vi.fn(() => new Promise<void>((resolve) => (liberar = resolve)))
      renderWithProviders(
        <IssueVoucherModal fixedBeneficiary={PJ} onClose={vi.fn()} onIssued={onIssued} />,
        { user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }) },
      )

      await escolherOpcao(user, 'Selecione o Benefício', /CARAUBA BEACH/)
      await user.click(botaoEmitir())

      await waitFor(() => expect(onIssued).toHaveBeenCalled())
      expect(screen.queryByText('Beneficiário já tem voucher ativo')).toBeNull()
      liberar()
    })

    it('"Voltar" no aviso, sem beneficiário fixo, limpa a escolha e volta ao picker', async () => {
      const user = userEvent.setup()
      vi.mocked(getBeneficiaryActiveVouchers).mockResolvedValueOnce({
        active: [ATIVO],
        justificationRequired: true,
      })
      renderWithProviders(<IssueVoucherModal onClose={vi.fn()} onIssued={vi.fn()} />, {
        user: paganaUser({ memberships: UM_VINCULO, permissions: ISSUING_PERMISSIONS }),
      })

      await escolherOpcao(user, 'Beneficiário', /Padaria Bela Vista/)
      await screen.findByText('Beneficiário já tem voucher ativo')
      await user.click(screen.getByRole('button', { name: 'Voltar' }))

      expect(screen.queryByText('Beneficiário já tem voucher ativo')).toBeNull()
      expect(screen.getByRole('heading', { name: 'Novo Voucher' })).toBeInTheDocument()
      expect(screen.getByLabelText('Beneficiário')).toBeInTheDocument()
    })
  })
})
