import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../../lib/api/api-error'
import {
  CODE_NOT_ALLOWED_MESSAGE,
  QrInput,
  RETRY_INTERVAL_MS,
  SAME_PAYLOAD_COOLDOWN_MS,
  UNRECOGNIZED_SCAN_MESSAGE,
} from './QrInput'

const QR = 'eyJ2IjoxfQ.c2ln'

function setup(canConsumeByCode = false, onRead = vi.fn().mockResolvedValue({})) {
  render(<QrInput canConsumeByCode={canConsumeByCode} onRead={onRead} />)
  const input = screen.getByLabelText('Leitura do QR') as HTMLInputElement
  return { input, onRead }
}

function scan(input: HTMLElement, text: string, key = 'Enter') {
  fireEvent.change(input, { target: { value: text } })
  fireEvent.keyDown(input, { key })
}

describe('QrInput', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('abre com o foco no campo', () => {
    const { input } = setup()
    expect(input).toHaveFocus()
  })

  it.each(['Enter', 'Tab'])('%s dispara um único READ com o payload íntegro', async (key) => {
    const { input, onRead } = setup()
    await act(async () => scan(input, QR, key))
    expect(onRead).toHaveBeenCalledTimes(1)
    expect(onRead).toHaveBeenCalledWith({ method: 'QR', qr_payload: QR })
    expect(input.value).toBe('')
  })

  it('Esc limpa o campo', () => {
    const { input } = setup()
    fireEvent.change(input, { target: { value: 'abc' } })
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(input.value).toBe('')
  })

  it('recusa leitura não reconhecida sem chamar a API', async () => {
    const { input, onRead } = setup()
    await act(async () => scan(input, 'lixo'))
    expect(onRead).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(UNRECOGNIZED_SCAN_MESSAGE)
  })

  it('recusa código sem canConsumeByCode, com a orientação, sem chamar a API', async () => {
    const { input, onRead } = setup(false)
    await act(async () => scan(input, 'K7M2QX'))
    expect(onRead).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(CODE_NOT_ALLOWED_MESSAGE)
  })

  it('com showCodeHint, o placeholder diz que aceita o código digitado (PP-881)', () => {
    render(<QrInput canConsumeByCode showCodeHint onRead={vi.fn()} />)
    expect(screen.getByLabelText('Leitura do QR')).toHaveAttribute(
      'placeholder',
      'Digite o código (6 caracteres) ou leia o QR',
    )
    expect(screen.getByLabelText('Leitura do QR')).toHaveAccessibleDescription(
      'Aceita o código do voucher (6 caracteres) digitado, seguido de Enter.',
    )
  })

  it('sem showCodeHint, o placeholder fala só do QR, mesmo com canConsumeByCode', () => {
    const { input } = setup(true)
    expect(input).toHaveAttribute('placeholder', 'Aponte a pistola para o QR do voucher')
    expect(input).not.toHaveAttribute('aria-describedby')
  })

  it('aceita código com canConsumeByCode', async () => {
    const { input, onRead } = setup(true)
    await act(async () => scan(input, 'k7m2qx'))
    expect(onRead).toHaveBeenCalledWith({ method: 'CODE', code: 'K7M2QX' })
  })

  it('duplo Enter (requisição em voo) gera um POST só', async () => {
    let resolve!: (v: unknown) => void
    const onRead = vi.fn(() => new Promise((r) => (resolve = r)))
    const { input } = setup(false, onRead)
    fireEvent.change(input, { target: { value: QR } })
    fireEvent.keyDown(input, { key: 'Enter' })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onRead).toHaveBeenCalledTimes(1)
    await act(async () => resolve({}))
  })

  it('mesmo payload em 3 s é ignorado; depois da janela lê de novo', async () => {
    const { input, onRead } = setup()
    await act(async () => scan(input, QR))
    await act(async () => scan(input, QR))
    expect(onRead).toHaveBeenCalledTimes(1)
    act(() => {
      vi.advanceTimersByTime(SAME_PAYLOAD_COOLDOWN_MS)
    })
    await act(async () => scan(input, QR))
    expect(onRead).toHaveBeenCalledTimes(2)
  })

  it('payload diferente dentro da janela é lido', async () => {
    const { input, onRead } = setup()
    await act(async () => scan(input, QR))
    await act(async () => scan(input, 'eyJ2IjoyfQ.c2ln'))
    expect(onRead).toHaveBeenCalledTimes(2)
  })

  it('falha transitória mantém o payload no campo e retenta a cada 10 s', async () => {
    const onRead = vi
      .fn()
      .mockRejectedValueOnce(new ApiError({ message: 'boom', status: 503 }))
      .mockResolvedValueOnce({})
    const { input } = setup(false, onRead)
    await act(async () => scan(input, QR))
    expect(input.value).toBe(QR)
    expect(onRead).toHaveBeenCalledTimes(1)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RETRY_INTERVAL_MS)
    })
    expect(onRead).toHaveBeenCalledTimes(2)
    expect(input.value).toBe('')
  })

  it('erro não transitório limpa o campo e não retenta', async () => {
    const onRead = vi.fn().mockRejectedValue(new ApiError({ message: 'nope', status: 403 }))
    const { input } = setup(false, onRead)
    await act(async () => scan(input, QR))
    expect(input.value).toBe('')
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RETRY_INTERVAL_MS * 2)
    })
    expect(onRead).toHaveBeenCalledTimes(1)
  })

  it('Esc cancela a nova tentativa pendente', async () => {
    const onRead = vi.fn().mockRejectedValue(new ApiError({ message: 'boom', status: 503 }))
    const { input } = setup(false, onRead)
    await act(async () => scan(input, QR))
    fireEvent.keyDown(input, { key: 'Escape' })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(RETRY_INTERVAL_MS)
    })
    expect(onRead).toHaveBeenCalledTimes(1)
  })
})
