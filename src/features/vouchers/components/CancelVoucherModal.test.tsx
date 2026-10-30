import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderWithProviders } from '../../../test/renderWithProviders'
import { MutationCache, QueryClient } from '@tanstack/react-query'
import { presentMutationErrorGlobally } from '../../../lib/query/query-client'
import { webErrorPresenter } from '../../../lib/errors'
import { CancelVoucherModal } from './CancelVoucherModal'
import { cancelVoucher } from '../api/vouchers-api'
import type { Voucher } from '../types/voucher.types'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'
import { queryKeys } from '../../../lib/query/query-keys'

vi.mock('../api/vouchers-api', () => ({ cancelVoucher: vi.fn() }))

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

const VOUCHER: Voucher = {
  id: 'v-1',
  code: 'K7M2QX',
  status: 'ISSUED',
  valueSnapshotCents: 10000,
} as Voucher

const motivo = () => screen.getByLabelText('Motivo do cancelamento')
const confirmar = () => screen.getByRole('button', { name: 'Cancelar voucher' })

describe('CancelVoucherModal', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('trava o envio até o motivo ter 10+ caracteres e manda {voucherId, reason} aparado', async () => {
    const user = userEvent.setup()
    vi.mocked(cancelVoucher).mockResolvedValueOnce({ ...VOUCHER, status: 'CANCELLED' })
    renderWithProviders(<CancelVoucherModal voucher={VOUCHER} onClose={vi.fn()} />)

    expect(confirmar()).toBeDisabled()
    await user.type(motivo(), 'curto')
    expect(confirmar()).toBeDisabled()

    await user.clear(motivo())
    await user.type(motivo(), '  Cliente desistiu da viagem  ')
    expect(confirmar()).toBeEnabled()
    await user.click(confirmar())

    await waitFor(() => expect(cancelVoucher).toHaveBeenCalledTimes(1))
    expect(vi.mocked(cancelVoucher).mock.calls[0][0]).toEqual({
      voucherId: VOUCHER.id,
      reason: 'Cliente desistiu da viagem',
    })
  })

  it('sucesso: toast, onCancelled e fecha o modal', async () => {
    const user = userEvent.setup()
    const cancelled = { ...VOUCHER, status: 'CANCELLED' as const }
    vi.mocked(cancelVoucher).mockResolvedValueOnce(cancelled)
    const onCancelled = vi.fn()
    const onClose = vi.fn()
    renderWithProviders(
      <CancelVoucherModal voucher={VOUCHER} onClose={onClose} onCancelled={onCancelled} />,
    )

    await user.type(motivo(), 'Cliente desistiu da viagem')
    await user.click(confirmar())

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onCancelled).toHaveBeenCalledWith(cancelled)
    // Sem prometer aviso: o e-mail depende da flag voucherCancelledEmail e do contato.
    expect(notify.success).toHaveBeenCalledWith(
      'Voucher cancelado',
      'O cancelamento foi registrado.',
    )
  })

  it('409 VOUCHER_ALREADY_CONSUMED tem mensagem própria e fecha o modal (o detalhe recarrega)', async () => {
    const user = userEvent.setup()
    vi.mocked(cancelVoucher).mockRejectedValueOnce(
      new ApiError({ message: 'x', status: 409, code: 'VOUCHER_ALREADY_CONSUMED' }),
    )
    const onClose = vi.fn()
    renderWithProviders(<CancelVoucherModal voucher={VOUCHER} onClose={onClose} />)

    await user.type(motivo(), 'Cliente desistiu da viagem')
    await user.click(confirmar())

    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Erro ao cancelar',
        expect.stringContaining('já foi utilizado'),
      ),
    )
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('sucesso fecha sem esperar o refetch das telas (um endpoint lento não trava o modal)', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    vi.spyOn(queryClient, 'invalidateQueries').mockImplementation(() => new Promise(() => {}))
    vi.mocked(cancelVoucher).mockResolvedValueOnce({ ...VOUCHER, status: 'CANCELLED' })
    const onClose = vi.fn()
    renderWithProviders(<CancelVoucherModal voucher={VOUCHER} onClose={onClose} />, {
      queryClient,
    })

    await user.type(motivo(), 'Cliente desistiu da viagem')
    await user.click(confirmar())

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
  })

  it('sucesso grava o voucher cancelado no cache do detalhe (por id e por código) antes de fechar', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    vi.spyOn(queryClient, 'invalidateQueries').mockImplementation(() => new Promise(() => {}))
    const detailById = ['vouchers', 'detail', 'v-1']
    // Aberto pela URL em minúsculas: a chave da tela é o idOrCode cru.
    const detailByCode = ['vouchers', 'detail', 'k7m2qx']
    queryClient.setQueryData(detailById, { ...VOUCHER, extra: 'mantido' })
    queryClient.setQueryData(detailByCode, { ...VOUCHER })
    vi.mocked(cancelVoucher).mockResolvedValueOnce({ ...VOUCHER, status: 'CANCELLED' })
    const onClose = vi.fn()
    renderWithProviders(<CancelVoucherModal voucher={VOUCHER} onClose={onClose} />, {
      queryClient,
    })

    await user.type(motivo(), 'Cliente desistiu da viagem')
    await user.click(confirmar())

    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(queryClient.getQueryData(detailById)).toMatchObject({
      status: 'CANCELLED',
      extra: 'mantido',
    })
    expect(queryClient.getQueryData(detailByCode)).toMatchObject({ status: 'CANCELLED' })
  })

  it('409 VOUCHER_IN_USE (reserva no balcão, temporária) não fecha: o motivo digitado fica', async () => {
    const user = userEvent.setup()
    vi.mocked(cancelVoucher).mockRejectedValueOnce(
      new ApiError({ message: 'x', status: 409, code: 'VOUCHER_IN_USE' }),
    )
    const onClose = vi.fn()
    renderWithProviders(<CancelVoucherModal voucher={VOUCHER} onClose={onClose} />)

    await user.type(motivo(), 'Cliente desistiu da viagem')
    await user.click(confirmar())

    await waitFor(() => expect(notify.error).toHaveBeenCalled())
    expect(onClose).not.toHaveBeenCalled()
    expect(motivo()).toHaveValue('Cliente desistiu da viagem')
  })

  it('409: o voucher mudou desde que a página carregou, então o detalhe é recarregado', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    vi.mocked(cancelVoucher).mockRejectedValueOnce(
      new ApiError({ message: 'x', status: 409, code: 'VOUCHER_ALREADY_CANCELLED' }),
    )
    renderWithProviders(<CancelVoucherModal voucher={VOUCHER} onClose={vi.fn()} />, {
      queryClient,
    })

    await user.type(motivo(), 'Cliente desistiu da viagem')
    await user.click(confirmar())

    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['vouchers'] }))
  })

  it('409 também refaz a lista de ativos do beneficiário', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    vi.mocked(cancelVoucher).mockRejectedValueOnce(
      new ApiError({ message: 'x', status: 409, code: 'VOUCHER_ALREADY_CONSUMED' }),
    )
    const comBeneficiario = { ...VOUCHER, beneficiary: { id: 'b-1' } } as Voucher
    renderWithProviders(<CancelVoucherModal voucher={comBeneficiario} onClose={vi.fn()} />, {
      queryClient,
    })

    await user.type(motivo(), 'Cliente desistiu da viagem')
    await user.click(confirmar())

    await waitFor(() => expect(invalidate).toHaveBeenCalledTimes(4))
    expect(invalidate.mock.calls[1][0]).toEqual({
      queryKey: expect.arrayContaining(['b-1']),
    })
  })

  it('refaz também os números do Início (dashboard e relatórios), que contam por status', async () => {
    const user = userEvent.setup()
    const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
    const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
    vi.mocked(cancelVoucher).mockResolvedValueOnce({ ...VOUCHER, status: 'CANCELLED' } as Voucher)
    renderWithProviders(<CancelVoucherModal voucher={VOUCHER} onClose={vi.fn()} />, {
      queryClient,
    })

    await user.type(motivo(), 'Cliente desistiu da viagem')
    await user.click(confirmar())

    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.dashboard.all }),
    )
    expect(invalidate).toHaveBeenCalledWith({ queryKey: queryKeys.reports.all })
  })

  it('trata o próprio erro e o default global do MutationCache fica mudo (sem isso o toast dobra)', async () => {
    const user = userEvent.setup()
    // O MESMO default global da aplicação (`query-client.ts`), num client de teste.
    const queryClient = new QueryClient({
      mutationCache: new MutationCache({ onError: presentMutationErrorGlobally }),
      defaultOptions: { mutations: { retry: false } },
    })
    const present = vi.spyOn(webErrorPresenter, 'present').mockImplementation(() => {})
    vi.mocked(notify.error).mockClear()
    vi.mocked(cancelVoucher).mockRejectedValueOnce(
      new ApiError({ message: 'x', status: 409, code: 'VOUCHER_IN_USE' }),
    )
    renderWithProviders(<CancelVoucherModal voucher={VOUCHER} onClose={vi.fn()} />, {
      queryClient,
    })

    await user.type(motivo(), 'Cliente desistiu da viagem')
    await user.click(confirmar())

    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    expect(present).not.toHaveBeenCalled()
  })

  it('5xx/timeout: o modal avisa (o banner global só aparece se o /health também cair)', async () => {
    const user = userEvent.setup()
    vi.mocked(notify.error).mockClear()
    vi.mocked(cancelVoucher).mockRejectedValueOnce(new ApiError({ message: 'x', status: 500 }))
    renderWithProviders(<CancelVoucherModal voucher={VOUCHER} onClose={vi.fn()} />)

    await user.type(motivo(), 'Cliente desistiu da viagem')
    await user.click(confirmar())

    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
  })

  it('Escape e "Voltar" chamam onClose', async () => {
    const user = userEvent.setup()
    const onClose = vi.fn()
    renderWithProviders(<CancelVoucherModal voucher={VOUCHER} onClose={onClose} />)

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Voltar' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
