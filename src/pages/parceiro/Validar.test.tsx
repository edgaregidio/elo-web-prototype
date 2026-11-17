import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { SCANNER_BURST_MS } from '../../features/validation/use-step-shortcuts'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Validar } from './Validar'
import { consumeVoucher, readVoucher } from '../../features/validation/api/validations-api'
import { getVoucher } from '../../features/vouchers/api/vouchers-api'
import { ApiError } from '../../lib/api/api-error'
import { resolveUserMessage } from '../../lib/errors'
import { notify } from '../../components/@core/CustomToast'

const state = vi.hoisted(() => ({ canCode: false }))

vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({ can: () => state.canCode }),
}))
vi.mock('../../features/validation/api/validations-api', () => ({
  readVoucher: vi.fn(),
  consumeVoucher: vi.fn(),
}))
vi.mock('../../features/vouchers/api/vouchers-api', () => ({ getVoucher: vi.fn() }))
vi.mock('../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}))

const QR = 'eyJ2IjoxfQ.c2ln'

function renderShell() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Validar />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function renderPage() {
  renderShell()
  return screen.getByLabelText('Leitura do QR')
}

describe('Validar', () => {
  beforeEach(() => {
    state.canCode = false
    window.localStorage.removeItem('pagana.partner.scan-mode')
    vi.mocked(readVoucher).mockReset()
    vi.mocked(consumeVoucher).mockReset()
    vi.mocked(notify.error).mockReset()
  })

  it('SUCCESS mostra o voucher lido sem segunda chamada', async () => {
    vi.mocked(readVoucher).mockResolvedValue({
      idempotency_key: 'k',
      validation_event_id: 'e',
      outcome: 'SUCCESS',
      replayed: false,
      voucher_details: { benefit: { id: 'b', name: 'Brinde X' }, code: 'K7M2QX' },
    } as never)
    const input = renderPage()
    fireEvent.change(input, { target: { value: QR } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    await waitFor(() =>
      expect(screen.getByLabelText('Conferência da entrega')).toHaveTextContent(/Brinde X.*K7M2QX/),
    )
    expect(readVoucher).toHaveBeenCalledTimes(1)
    expect(consumeVoucher).not.toHaveBeenCalled()
    expect(vi.mocked(readVoucher).mock.calls[0][0]).toMatchObject({ method: 'QR', qr_payload: QR })
  })

  it('SUCCESS sem code no voucher não quebra (code opcional)', async () => {
    vi.mocked(readVoucher).mockResolvedValue({
      outcome: 'SUCCESS',
      voucher_details: { benefit: { id: 'b', name: 'Brinde X' } },
    } as never)
    const input = renderPage()
    fireEvent.change(input, { target: { value: QR } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    await waitFor(() =>
      expect(screen.getByLabelText('Conferência da entrega')).toHaveTextContent('Brinde X'),
    )
  })

  it('Confirmar entrega baixa o voucher, mostra "Brinde validado" e Concluir devolve o foco ao campo', async () => {
    vi.mocked(readVoucher).mockResolvedValue({
      outcome: 'SUCCESS',
      voucher_details: { id: 'v1', benefit: { id: 'b', name: 'Brinde X' }, code: 'K7M2QX' },
    } as never)
    vi.mocked(consumeVoucher).mockResolvedValue({
      outcome: 'SUCCESS',
      replayed: false,
      voucher: { id: 'v1', status: 'CONSUMED' },
    } as never)
    vi.mocked(getVoucher).mockResolvedValue({
      id: 'v1',
      status: 'CONSUMED',
      benefit: { id: 'b', name: 'Brinde X' },
    } as never)
    const input = renderPage()
    fireEvent.change(input, { target: { value: QR } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Confirmar entrega' }))
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Brinde validado!'))
    expect(consumeVoucher).toHaveBeenCalledTimes(1)
    expect(vi.mocked(consumeVoucher).mock.calls[0][0]).toMatchObject({ method: 'QR', qr_payload: QR })
    expect(screen.queryByLabelText(/senha/i)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Concluir entrega' }))
    await waitFor(() => expect(screen.getByLabelText('Leitura do QR')).toHaveFocus())
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('Cancelar na conferência não chama a API e volta ao campo', async () => {
    vi.mocked(readVoucher).mockResolvedValue({
      outcome: 'SUCCESS',
      voucher_details: { id: 'v1', benefit: { id: 'b', name: 'Brinde X' } },
    } as never)
    const input = renderPage()
    fireEvent.change(input, { target: { value: QR } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    fireEvent.click(await screen.findByRole('button', { name: 'Cancelar' }))
    await waitFor(() => expect(screen.getByLabelText('Leitura do QR')).toHaveFocus())
    expect(consumeVoucher).not.toHaveBeenCalled()
    expect(readVoucher).toHaveBeenCalledTimes(1)
  })

  it('recusa devolve o resultado na tela, sem segunda chamada', async () => {
    vi.mocked(readVoucher).mockResolvedValue({ outcome: 'EXPIRED' } as never)
    const input = renderPage()
    fireEvent.change(input, { target: { value: QR } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    await waitFor(() => expect(screen.getByRole('status')).toHaveAttribute('data-outcome', 'EXPIRED'))
    expect(readVoucher).toHaveBeenCalledTimes(1)
  })

  it('erro mostra o texto do dicionário (429 de validation.read) e um toast só', async () => {
    vi.mocked(readVoucher).mockRejectedValue(new ApiError({
        message: 'x',
        status: 429,
        op: 'validation.read',
        // O api-client resolve o texto do dicionário ao lançar.
        userMessage: resolveUserMessage({ op: 'validation.read', status: 429 }),
      }))
    const input = renderPage()
    fireEvent.change(input, { target: { value: QR } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    await waitFor(() => expect(notify.error).toHaveBeenCalledTimes(1))
    expect(vi.mocked(notify.error).mock.calls[0][1]).toBe(
      'Muitas leituras em sequência. Aguarde alguns segundos e tente de novo.',
    )
  })

  it('com canConsumeByCode, o subtítulo diz que dá para digitar o código (PP-881)', () => {
    state.canCode = true
    renderPage()
    expect(screen.getByText(/digite o código do voucher/)).toBeInTheDocument()
  })

  it('no modo webcam (lembrado), com canConsumeByCode, o subtítulo aponta a Pistola para o código', () => {
    window.localStorage.setItem('pagana.partner.scan-mode', 'webcam')
    state.canCode = true
    renderShell()
    expect(screen.getByText(/Para digitar o código, use Pistola/)).toBeInTheDocument()
  })

  it('sem canConsumeByCode, o subtítulo fala só da pistola', () => {
    renderPage()
    expect(screen.getByText('Leia o QR do voucher com a pistola.')).toBeInTheDocument()
  })

  it('código sem canConsumeByCode não chama a API', async () => {
    const input = renderPage()
    fireEvent.change(input, { target: { value: 'K7M2QX' } })
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' })
    })
    expect(readVoucher).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toBeInTheDocument()
  })

  describe('foco e atalhos de teclado (PP-670)', () => {
    const readOk = {
      outcome: 'SUCCESS',
      voucher_details: { id: 'v1', benefit: { id: 'b', name: 'Brinde X' }, code: 'K7M2QX' },
    }
    const consumeOk = { outcome: 'SUCCESS', replayed: false, voucher: { id: 'v1', status: 'CONSUMED' } }

    async function scan(user: ReturnType<typeof userEvent.setup>, input: HTMLElement) {
      await user.click(input)
      await user.type(input, QR)
      await user.keyboard('{Enter}')
    }

    /**
     * Enter de quem decide, não da pistola: o hook descarta Enter colado em outra
     * tecla ou logo depois de a etapa abrir (`SCANNER_BURST_MS`); um operador só
     * aperta depois disso.
     */
    async function pressEnter(user: ReturnType<typeof userEvent.setup>) {
      await new Promise((resolve) => setTimeout(resolve, SCANNER_BURST_MS + 40))
      await user.keyboard('{Enter}')
    }

    beforeEach(() => {
      vi.mocked(getVoucher).mockResolvedValue({
        id: 'v1',
        status: 'CONSUMED',
        benefit: { id: 'b', name: 'Brinde X' },
      } as never)
    })

    it('o foco vai a "Confirmar entrega" na conferência e a "Concluir entrega" no resultado', async () => {
      vi.mocked(readVoucher).mockResolvedValue(readOk as never)
      vi.mocked(consumeVoucher).mockResolvedValue(consumeOk as never)
      const user = userEvent.setup()
      await scan(user, renderPage())
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Confirmar entrega' })).toHaveFocus(),
      )
      await pressEnter(user)
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Concluir entrega' })).toHaveFocus(),
      )
    })

    it('numa recusa o foco vai a "Tentar novamente" e Enter volta ao campo limpo', async () => {
      vi.mocked(readVoucher).mockResolvedValue({ outcome: 'EXPIRED' } as never)
      const user = userEvent.setup()
      await scan(user, renderPage())
      await waitFor(() =>
        expect(screen.getByRole('button', { name: 'Tentar novamente' })).toHaveFocus(),
      )
      await pressEnter(user)
      await waitFor(() => expect(screen.getByLabelText('Leitura do QR')).toHaveFocus())
      expect(screen.getByLabelText('Leitura do QR')).toHaveValue('')
      expect(screen.queryByRole('status')).toBeNull()
    })

    it('o ciclo inteiro roda só com o teclado e termina com o campo em foco e limpo', async () => {
      vi.mocked(readVoucher).mockResolvedValue(readOk as never)
      vi.mocked(consumeVoucher).mockResolvedValue(consumeOk as never)
      const user = userEvent.setup()
      await scan(user, renderPage())
      await screen.findByLabelText('Conferência da entrega')
      await pressEnter(user)
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Brinde validado!'))
      await pressEnter(user)
      await waitFor(() => expect(screen.getByLabelText('Leitura do QR')).toHaveFocus())
      expect(screen.getByLabelText('Leitura do QR')).toHaveValue('')
      expect(consumeVoucher).toHaveBeenCalledTimes(1)
    })

    it('Enter fora de qualquer botão (foco no body) também confirma a entrega', async () => {
      vi.mocked(readVoucher).mockResolvedValue(readOk as never)
      vi.mocked(consumeVoucher).mockResolvedValue(consumeOk as never)
      const user = userEvent.setup()
      await scan(user, renderPage())
      await screen.findByLabelText('Conferência da entrega')
      ;(document.activeElement as HTMLElement).blur()
      await pressEnter(user)
      await waitFor(() => expect(consumeVoucher).toHaveBeenCalledTimes(1))
    })

    it('Esc na conferência cancela sem chamar a API e devolve o foco ao campo', async () => {
      vi.mocked(readVoucher).mockResolvedValue(readOk as never)
      const user = userEvent.setup()
      await scan(user, renderPage())
      await screen.findByLabelText('Conferência da entrega')
      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.getByLabelText('Leitura do QR')).toHaveFocus())
      expect(screen.queryByLabelText('Conferência da entrega')).toBeNull()
      expect(consumeVoucher).not.toHaveBeenCalled()
    })

    it('Esc no resultado fecha e volta ao campo', async () => {
      vi.mocked(readVoucher).mockResolvedValue({ outcome: 'EXPIRED' } as never)
      const user = userEvent.setup()
      await scan(user, renderPage())
      await screen.findByRole('status')
      await user.keyboard('{Escape}')
      await waitFor(() => expect(screen.getByLabelText('Leitura do QR')).toHaveFocus())
      expect(screen.queryByRole('status')).toBeNull()
    })

    it('com a baixa em voo, Enter e Esc são ignorados', async () => {
      vi.mocked(readVoucher).mockResolvedValue(readOk as never)
      let finish: (v: unknown) => void = () => {}
      vi.mocked(consumeVoucher).mockReturnValue(new Promise((r) => (finish = r)) as never)
      const user = userEvent.setup()
      await scan(user, renderPage())
      await screen.findByLabelText('Conferência da entrega')
      await pressEnter(user)
      await waitFor(() => expect(consumeVoucher).toHaveBeenCalledTimes(1))
      await user.keyboard('{Enter}{Escape}')
      expect(consumeVoucher).toHaveBeenCalledTimes(1)
      expect(screen.getByLabelText('Conferência da entrega')).toBeInTheDocument()
      await act(async () => finish(consumeOk))
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent('Brinde validado!'))
    })

    it('com o foco em outro campo de texto, Enter e Esc não disparam atalho', async () => {
      vi.mocked(readVoucher).mockResolvedValue({ outcome: 'EXPIRED' } as never)
      const user = userEvent.setup()
      const input = renderPage()
      await scan(user, input)
      await screen.findByRole('status')
      // Na recusa o campo continua na tela: foco nele, o resultado fica.
      await user.click(input)
      await user.keyboard('{Enter}{Escape}')
      expect(screen.getByRole('status')).toHaveAttribute('data-outcome', 'EXPIRED')
    })

    it('mostra a dica dos atalhos ao lado dos botões de cada etapa', async () => {
      vi.mocked(readVoucher).mockResolvedValue(readOk as never)
      const user = userEvent.setup()
      await scan(user, renderPage())
      await screen.findByLabelText('Conferência da entrega')
      expect(screen.getByTestId('shortcut-hint')).toHaveTextContent('Enter confirma a entrega · Esc cancela')
    })
  })
})
