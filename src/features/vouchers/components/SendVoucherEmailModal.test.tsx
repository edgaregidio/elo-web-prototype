import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { createTestQueryClient, renderWithProviders } from '../../../test/renderWithProviders'
import { sendVoucherEmail } from '../api/vouchers-api'
import { SendVoucherEmailModal } from './SendVoucherEmailModal'
import type { Voucher } from '../types/voucher.types'

vi.mock('../api/vouchers-api', () => ({ sendVoucherEmail: vi.fn() }))

const base: Voucher = {
  id: 'v-1',
  code: 'K7M2QX',
  status: 'ISSUED',
  valueSnapshotCents: 10000,
} as Voucher

/** O campo pelo nome acessível — o rótulo muda com o estado do destinatário. */
function campo() {
  return screen.getByLabelText(/^E-mail (alternativo \(opcional\)|do destinatário)$/)
}

function placeholder() {
  return campo().getAttribute('placeholder')
}

function destinatario() {
  return screen.getByText('Destinatário padrão').parentElement?.textContent ?? ''
}

function render(beneficiary: Voucher['beneficiary']) {
  renderWithProviders(
    <SendVoucherEmailModal voucher={{ ...base, beneficiary }} onClose={vi.fn()} />,
  )
}

const enviar = () => screen.getByRole('button', { name: 'Confirmar Envio' })

describe('SendVoucherEmailModal — destinatário padrão', () => {
  it('sem a chave email (como vem da lista) NÃO afirma que não há e-mail', () => {
    render({ id: 'b-1', name: 'Fulano' })
    expect(destinatario()).not.toContain('Nenhum e-mail cadastrado')
    expect(destinatario()).toContain('O e-mail cadastrado, se houver')
    expect(placeholder()).toBe('Deixe em branco para usar o e-mail cadastrado, se houver')
    expect(screen.getByLabelText('E-mail alternativo (opcional)')).toBe(campo())
    expect(enviar()).toBeEnabled()
  })

  it('sem beneficiário nenhum também é "não divulgado", não "sem e-mail"', () => {
    render(undefined)
    expect(destinatario()).toContain('O e-mail cadastrado, se houver')
    expect(destinatario()).not.toContain('Nenhum e-mail cadastrado')
    expect(placeholder()).toBe('Deixe em branco para usar o e-mail cadastrado, se houver')
    expect(enviar()).toBeEnabled()
  })

  it('com email: null afirma que não há e-mail cadastrado', () => {
    render({ id: 'b-1', name: 'Fulano', email: null })
    expect(destinatario()).toContain('Nenhum e-mail cadastrado')
    expect(placeholder()).toBe('Informe um e-mail')
  })

  it('com email só de espaços também afirma que não há e-mail cadastrado', () => {
    render({ id: 'b-1', name: 'Fulano', email: '   ' })
    expect(destinatario()).toContain('Nenhum e-mail cadastrado')
    expect(placeholder()).toBe('Informe um e-mail')
  })

  it('sem e-mail cadastrado o campo é obrigatório: rótulo sem "opcional" e enviar desabilitado até digitar', async () => {
    render({ id: 'b-1', name: 'Fulano', email: null })
    expect(screen.queryByText(/opcional/i)).toBeNull()
    const input = screen.getByLabelText('E-mail do destinatário')
    expect(enviar()).toBeDisabled()
    await userEvent.type(input, '   ')
    expect(enviar()).toBeDisabled()
    await userEvent.type(input, 'f@example.com')
    expect(enviar()).toBeEnabled()
  })

  it('com email mostra o endereço', () => {
    render({ id: 'b-1', name: 'Fulano', email: 'f@example.com' })
    expect(destinatario()).toContain('f@example.com')
    expect(destinatario()).not.toContain('Nenhum e-mail cadastrado')
    expect(placeholder()).toBe('Deixe em branco para usar o e-mail cadastrado')
    expect(screen.getByLabelText('E-mail alternativo (opcional)')).toBe(campo())
    expect(enviar()).toBeEnabled()
  })
})

describe('SendVoucherEmailModal — acessibilidade', () => {
  it('o X tem nome acessível "Fechar" e "Beneficiário" não é rótulo de controle', () => {
    render({ id: 'b-1', name: 'Fulano', email: 'f@example.com' })
    expect(screen.getByRole('button', { name: 'Fechar' })).toBeInTheDocument()
    expect(screen.getByText('Beneficiário').tagName).not.toBe('LABEL')
  })
})

describe('SendVoucherEmailModal — sucesso', () => {
  it('o toast diz que o envio foi SOLICITADO e aparece em "Envios" em instantes; avisa onSent', async () => {
    const { sendVoucherEmail } = await import('../api/vouchers-api')
    const { notify } = await import('../../../components/@core/CustomToast')
    const success = vi.spyOn(notify, 'success').mockImplementation(() => undefined as never)
    vi.mocked(sendVoucherEmail).mockResolvedValue({ notificationId: 'n9' })
    const onSent = vi.fn()
    const onClose = vi.fn()
    renderWithProviders(
      <SendVoucherEmailModal
        voucher={{ ...base, beneficiary: { id: 'b', name: 'F', email: 'f@example.com' } }}
        onClose={onClose}
        onSent={onSent}
      />,
    )
    await userEvent.click(enviar())
    await vi.waitFor(() => expect(onSent).toHaveBeenCalledTimes(1))
    const [title, description] = success.mock.calls[0]
    expect(title).toMatch(/solicitado/i)
    expect(description).toMatch(/Envios/)
    expect(description).toMatch(/em instantes/)
    expect(`${title} ${description}`).not.toMatch(/enfileirad/i)
    expect(onClose).toHaveBeenCalled()
    success.mockRestore()
  })
})

describe('SendVoucherEmailModal — StrictMode', () => {
  it('sob <StrictMode> na raiz (efeitos montam, desmontam e remontam) o sucesso ainda fecha o modal', async () => {
    // O StrictMode desinscreve e reinscreve tudo no mount: o fechamento (callback
    // do `mutate`, que só roda com o observer inscrito) tem de sobreviver a isso.
    const { sendVoucherEmail } = await import('../api/vouchers-api')
    const { notify } = await import('../../../components/@core/CustomToast')
    const success = vi.spyOn(notify, 'success').mockImplementation(() => undefined as never)
    vi.mocked(sendVoucherEmail).mockResolvedValue({ notificationId: 'n-strict' })
    const onClose = vi.fn()
    renderWithProviders(
      <SendVoucherEmailModal
        voucher={{ ...base, beneficiary: { id: 'b', name: 'F', email: 'f@example.com' } }}
        onClose={onClose}
      />,
      { strictMode: true },
    )
    await userEvent.click(enviar())
    await vi.waitFor(() => expect(success).toHaveBeenCalled())
    expect(onClose).toHaveBeenCalledTimes(1)
    success.mockRestore()
  })
})

describe('SendVoucherEmailModal — erro', () => {
  it('trata o próprio erro: a mutation leva meta.skipGlobalErrorToast (sem isso o toast dobra)', async () => {
    const user = userEvent.setup()
    const queryClient = createTestQueryClient()
    vi.mocked(sendVoucherEmail).mockRejectedValueOnce(new Error('falhou'))
    renderWithProviders(
      <SendVoucherEmailModal
        voucher={{
          ...base,
          beneficiary: { id: 'b-1', name: 'Maria', email: 'maria@example.com' } as never,
        }}
        onClose={vi.fn()}
      />,
      { queryClient },
    )

    await user.click(enviar())

    const [mutation] = queryClient.getMutationCache().getAll()
    await waitFor(() => expect(mutation.state.status).toBe('error'))
    expect(mutation.meta).toMatchObject({ skipGlobalErrorToast: true })
  })
})

describe('SendVoucherEmailModal — código do voucher (PP-681)', () => {
  it('mostra o código quando a API o envia', () => {
    render({ id: 'b-1', name: 'Fulano' })
    expect(screen.getByText('K7M2QX')).toBeInTheDocument()
  })

  it('sem canConsumeByCode (code omitido) mostra "—" e nenhum botão de copiar', () => {
    const { code: _omitido, ...semCodigo } = base
    renderWithProviders(
      <SendVoucherEmailModal voucher={semCodigo as Voucher} onClose={vi.fn()} />,
    )
    expect(screen.queryByText('K7M2QX')).not.toBeInTheDocument()
    expect(document.querySelector('[data-slot="voucher-code-empty"]')).toHaveTextContent('—')
    expect(screen.queryByRole('button', { name: 'Copiar código' })).not.toBeInTheDocument()
  })
})
