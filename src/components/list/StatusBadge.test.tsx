import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { StatusBadge } from './StatusBadge'

describe('StatusBadge', () => {
  it('renders the label and applies the tone class', () => {
    render(<StatusBadge tone="green" label="Disponível" />)
    const badge = screen.getByText('Disponível')
    expect(badge).toBeInTheDocument()
    expect(badge.className).toContain('text-green-600')
  })

  it('o tom quantitative usa o token próprio, não uma cor de status', () => {
    render(<StatusBadge tone="quantitative" label="Referência quantitativa" />)
    const badge = screen.getByText('Referência quantitativa')
    expect(badge.className).toContain('text-quantitative')
    expect(badge.className).not.toMatch(/green|amber|red|slate/)
  })

  it('com dica, o selo é um botão focável e a dica é a sua descrição acessível, mesmo fechado', () => {
    render(<StatusBadge tone="quantitative" label="Referência quantitativa" hint="Sem valor" />)
    const badge = screen.getByRole('button', { name: 'Referência quantitativa' })
    expect(badge).toHaveAttribute('type', 'button')
    expect(badge).toHaveAccessibleDescription('Sem valor')
    expect(badge).not.toHaveAttribute('aria-label')
    // O balão visível não fica no DOM enquanto fechado: dentro de uma tabela
    // com `overflow-x-auto`, um balão oculto por opacidade ainda contava para
    // o overflow e criava barra de rolagem fantasma na última linha.
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('o balão abre no foco pelo teclado e fecha com Escape, sem perder a descrição', () => {
    render(<StatusBadge tone="quantitative" label="Referência quantitativa" hint="Sem valor" />)
    const badge = screen.getByRole('button', { name: 'Referência quantitativa' })

    fireEvent.focus(badge)
    expect(screen.getByRole('tooltip')).toHaveTextContent('Sem valor')

    fireEvent.keyDown(badge, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(badge).toHaveAccessibleDescription('Sem valor')

    fireEvent.blur(badge)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('o balão abre no hover e fecha quando o ponteiro sai; depois do Escape, voltar abre de novo', () => {
    render(<StatusBadge tone="quantitative" label="Referência quantitativa" hint="Sem valor" />)
    const badge = screen.getByRole('button', { name: 'Referência quantitativa' })
    const wrapper = badge.parentElement!

    fireEvent.mouseEnter(wrapper)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()

    fireEvent.keyDown(badge, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()

    fireEvent.mouseLeave(wrapper)
    fireEvent.mouseEnter(wrapper)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()

    fireEvent.mouseLeave(wrapper)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('Escape que fecha o balão não chega aos atalhos globais da página (review da PR #140)', () => {
    const onWindowEscape = vi.fn()
    window.addEventListener('keydown', onWindowEscape)
    render(<StatusBadge tone="quantitative" label="Referência quantitativa" hint="Sem valor" />)
    const badge = screen.getByRole('button', { name: 'Referência quantitativa' })

    fireEvent.focus(badge)
    fireEvent.keyDown(badge, { key: 'Escape' })
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(onWindowEscape).not.toHaveBeenCalled()

    // Com o balão já fechado, o Escape segue o caminho normal da página.
    fireEvent.keyDown(badge, { key: 'Escape' })
    expect(onWindowEscape).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', onWindowEscape)
  })

  it('o balão vai para o body (portal), fora do contêiner de scroll da tabela', () => {
    const { container } = render(
      <div style={{ overflow: 'auto' }}>
        <StatusBadge tone="quantitative" label="Referência quantitativa" hint="Sem valor" />
      </div>,
    )
    const badge = screen.getByRole('button', { name: 'Referência quantitativa' })
    fireEvent.focus(badge)
    const tooltip = screen.getByRole('tooltip')
    expect(container.contains(tooltip)).toBe(false)
    expect(tooltip.className).toContain('fixed')
    expect(badge).toHaveAccessibleDescription('Sem valor')
  })

  it('o botão do selo deixa o clique passar para a linha da tabela', () => {
    render(<StatusBadge tone="quantitative" label="Referência quantitativa" hint="Sem valor" />)
    expect(screen.getByRole('button', { name: 'Referência quantitativa' })).toHaveAttribute(
      'data-row-passthrough',
    )
  })

  it('Enter/Espaço no selo (clique sem ponteiro) não sobe para a linha da tabela', () => {
    const onRowClick = vi.fn()
    render(
      <div onClick={onRowClick}>
        <StatusBadge tone="quantitative" label="Referência quantitativa" hint="Sem valor" />
      </div>,
    )
    const badge = screen.getByRole('button', { name: 'Referência quantitativa' })
    // Teclado: o navegador dispara `click` com `detail === 0`.
    fireEvent.click(badge, { detail: 0 })
    expect(onRowClick).not.toHaveBeenCalled()
    // Ponteiro: `detail >= 1`, segue para a linha.
    fireEvent.click(badge, { detail: 1 })
    expect(onRowClick).toHaveBeenCalledTimes(1)
  })

  it('o balão fecha quando a página (ou um contêiner) rola, em vez de ficar solto', () => {
    render(<StatusBadge tone="quantitative" label="Referência quantitativa" hint="Sem valor" />)
    const badge = screen.getByRole('button', { name: 'Referência quantitativa' })
    fireEvent.focus(badge)
    expect(screen.getByRole('tooltip')).toBeInTheDocument()
    fireEvent.scroll(window)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    expect(badge).toHaveAccessibleDescription('Sem valor')
  })

  it('sem dica, o selo é texto simples: sem botão, sem foco, sem descrição', () => {
    render(<StatusBadge tone="green" label="Disponível" />)
    const badge = screen.getByText('Disponível')
    expect(badge.tagName).toBe('SPAN')
    expect(badge).not.toHaveAttribute('title')
    expect(badge).not.toHaveAttribute('tabindex')
    expect(badge).not.toHaveAttribute('aria-describedby')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })
})
