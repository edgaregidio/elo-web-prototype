import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AttachmentLink } from './AttachmentLink'
import type { StatementAttachment } from '../../statements/types/statement.types'

const present = (over: Partial<StatementAttachment> = {}): StatementAttachment => ({
  key: 'k',
  status: 'PRESENT',
  url: 'https://storage.example/nf.pdf?sig=1',
  attachedAt: '2026-11-02T13:30:00.000Z',
  attachedBy: { id: 'u1', origin: 'PARTNER' },
  ...over,
})

afterEach(() => vi.restoreAllMocks())

describe('AttachmentLink', () => {
  it('attachment null não renderiza nada', () => {
    const { container } = render(<AttachmentLink attachment={null} onRefresh={vi.fn()} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('PRESENT: link em nova aba com data, sem "enviado pela GAV" para o parceiro', () => {
    render(<AttachmentLink attachment={present()} onRefresh={vi.fn()} />)
    const link = screen.getByRole('link', { name: 'Ver nota fiscal enviada' })
    expect(link).toHaveAttribute('href', 'https://storage.example/nf.pdf?sig=1')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link).toHaveAttribute('rel', 'noopener')
    expect(screen.getByText(/Enviada em 02\/11\/2026/)).toBeInTheDocument()
    expect(screen.queryByText(/enviado pela GAV/)).not.toBeInTheDocument()
  })

  it('origem CENTRAL mostra "enviado pela GAV"', () => {
    render(
      <AttachmentLink
        attachment={present({ attachedBy: { id: 'c1', origin: 'CENTRAL' } })}
        onRefresh={vi.fn()}
      />,
    )
    expect(screen.getByText(/enviado pela GAV/)).toBeInTheDocument()
  })

  it('ABSENT: mensagem própria, sem link nem "tentar de novo"', () => {
    render(
      <AttachmentLink
        attachment={present({ status: 'ABSENT', url: undefined })}
        onRefresh={vi.fn()}
      />,
    )
    expect(screen.getByText('Arquivo não encontrado no armazenamento')).toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('UNAVAILABLE: mensagem distinta e "Tentar de novo" refaz o detalhe', () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined)
    render(
      <AttachmentLink
        attachment={present({
          status: 'UNAVAILABLE',
          url: undefined,
          error: 'STORAGE_UNAVAILABLE',
        })}
        onRefresh={onRefresh}
      />,
    )
    expect(screen.getByText('Não foi possível verificar o anexo agora')).toBeInTheDocument()
    expect(screen.queryByText('Arquivo não encontrado no armazenamento')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }))
    expect(onRefresh).toHaveBeenCalledTimes(1)
  })

  it('URL ainda válida: o clique não refaz o detalhe', () => {
    const onRefresh = vi.fn()
    const expiresAt = new Date(Date.now() + 60_000).toISOString()
    render(<AttachmentLink attachment={present({ expiresAt })} onRefresh={onRefresh} />)
    fireEvent.click(screen.getByRole('link', { name: 'Ver nota fiscal enviada' }))
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('URL vencida: refaz o detalhe e abre a URL nova, não a vencida', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null)
    const fresh = present({ url: 'https://storage.example/nf.pdf?sig=2' })
    const onRefresh = vi.fn().mockResolvedValue(fresh)
    const expiresAt = new Date(Date.now() - 1000).toISOString()
    render(<AttachmentLink attachment={present({ expiresAt })} onRefresh={onRefresh} />)

    fireEvent.click(screen.getByRole('link', { name: 'Ver nota fiscal enviada' }))

    expect(onRefresh).toHaveBeenCalledTimes(1)
    await vi.waitFor(() =>
      expect(open).toHaveBeenCalledWith(
        'https://storage.example/nf.pdf?sig=2',
        '_blank',
        'noopener',
      ),
    )
  })

  it('URL vencida: a aba abre no clique (antes do refetch) e recebe o endereço novo depois', async () => {
    const tab = { location: { href: '' }, close: vi.fn(), opener: {} }
    const open = vi.spyOn(window, 'open').mockReturnValue(tab as never)
    let resolve!: (value: ReturnType<typeof present>) => void
    const onRefresh = vi.fn().mockReturnValue(new Promise((r) => (resolve = r)))
    const expiresAt = new Date(Date.now() - 1000).toISOString()
    render(<AttachmentLink attachment={present({ expiresAt })} onRefresh={onRefresh} />)

    fireEvent.click(screen.getByRole('link', { name: 'Ver nota fiscal enviada' }))

    // Ainda dentro do gesto: a aba já existe e o refetch não terminou.
    expect(open).toHaveBeenCalledWith('', '_blank')
    expect(tab.location.href).toBe('')
    resolve(present({ url: 'https://storage.example/nf.pdf?sig=3' }))
    await vi.waitFor(() => expect(tab.location.href).toBe('https://storage.example/nf.pdf?sig=3'))
    expect(tab.opener).toBeNull()
    expect(tab.close).not.toHaveBeenCalled()
  })

  it('URL vencida sem URL nova: fecha a aba em branco em vez de deixá-la aberta', async () => {
    const tab = { location: { href: '' }, close: vi.fn(), opener: {} }
    vi.spyOn(window, 'open').mockReturnValue(tab as never)
    const onRefresh = vi.fn().mockResolvedValue(null)
    const expiresAt = new Date(Date.now() - 1000).toISOString()
    render(<AttachmentLink attachment={present({ expiresAt })} onRefresh={onRefresh} />)

    fireEvent.click(screen.getByRole('link', { name: 'Ver nota fiscal enviada' }))

    await vi.waitFor(() => expect(tab.close).toHaveBeenCalled())
  })
})
