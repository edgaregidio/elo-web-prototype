import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Validar } from './Validar'
import { readVoucher } from '../../features/validation/api/validations-api'

const cam = vi.hoisted(() => ({
  mounts: 0,
  unmounts: 0,
  emit: null as null | ((p: string) => void),
  blocked: null as string | null,
}))

vi.mock('../../features/auth/hooks/use-permission', () => ({
  usePermission: () => ({ can: () => false }),
}))
vi.mock('../../features/validation/api/validations-api', () => ({
  readVoucher: vi.fn(),
  consumeVoucher: vi.fn(),
}))
vi.mock('../../features/vouchers/api/vouchers-api', () => ({ getVoucher: vi.fn() }))
vi.mock('../../features/validation/components/CameraScanner', async () => {
  const React = await import('react')
  return {
    CameraScanner: (props: { onRead: (p: string) => void; blockedPayload?: string | null }) => {
      cam.emit = props.onRead
      cam.blocked = props.blockedPayload ?? null
      React.useEffect(() => {
        cam.mounts++
        return () => {
          cam.unmounts++
        }
      }, [])
      return <div data-testid="camera" />
    },
  }
})

const QR = 'eyJ2IjoxfQ.c2ln'

function renderPage() {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <Validar />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('Validar com webcam', () => {
  beforeEach(() => {
    window.localStorage.clear()
    cam.mounts = 0
    cam.unmounts = 0
    vi.mocked(readVoucher).mockReset()
  })

  it('abre em Pistola e a escolha de Webcam fica lembrada', () => {
    renderPage()
    expect(screen.getByLabelText('Leitura do QR')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Webcam' }))
    expect(screen.getByTestId('camera')).toBeInTheDocument()
    expect(window.localStorage.getItem('pagana.partner.scan-mode')).toBe('webcam')
  })

  it('lembra a webcam ao reabrir e funciona sem localStorage', () => {
    window.localStorage.setItem('pagana.partner.scan-mode', 'webcam')
    renderPage()
    expect(screen.getByTestId('camera')).toBeInTheDocument()
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked')
    })
    fireEvent.click(screen.getByRole('button', { name: 'Pistola' }))
    expect(screen.getByLabelText('Leitura do QR')).toBeInTheDocument()
    spy.mockRestore()
  })

  it('o QR da webcam faz um READ, desliga a câmera no resultado e bloqueia o payload', async () => {
    window.localStorage.setItem('pagana.partner.scan-mode', 'webcam')
    vi.mocked(readVoucher).mockResolvedValue({ outcome: 'ALREADY_USED' } as never)
    renderPage()
    await act(async () => {
      cam.emit?.(QR)
      cam.emit?.(QR)
    })
    await waitFor(() => expect(screen.queryByTestId('camera')).toBeNull())
    expect(readVoucher).toHaveBeenCalledTimes(1)
    expect(vi.mocked(readVoucher).mock.calls[0][0]).toMatchObject({ method: 'QR', qr_payload: QR })
    expect(cam.unmounts).toBeGreaterThan(0)
    fireEvent.click(
      screen.getByRole('button', { name: /Ler outro|Tentar|Nova leitura|Ler novamente/i }),
    )
    expect(screen.getByTestId('camera')).toBeInTheDocument()
    expect(cam.blocked).toBe(QR)
  })
})
