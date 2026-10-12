import { createRef } from 'react'
import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { PageHeader } from './PageHeader'

function renderHeader(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>)
}

describe('PageHeader', () => {
  it('renders the breadcrumb with links for entries that have `to`, and the last as the current page', () => {
    renderHeader(
      <PageHeader
        breadcrumb={[
          { label: 'Início', to: '/' },
          { label: 'Parceiros', to: '/parceiros' },
          { label: 'LUGANO' },
        ]}
        title="LUGANO"
      />,
    )

    const nav = screen.getByRole('navigation', { name: 'Trilha' })
    const inicio = within(nav).getByRole('link', { name: 'Início' })
    expect(inicio).toHaveAttribute('href', '/')
    const parceiros = within(nav).getByRole('link', { name: 'Parceiros' })
    expect(parceiros).toHaveAttribute('href', '/parceiros')

    const current = within(nav).getByText('LUGANO')
    expect(current).toHaveAttribute('aria-current', 'page')
    expect(current.tagName).not.toBe('A')
  })

  it('does not link a middle crumb without `to`', () => {
    renderHeader(
      <PageHeader
        breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Brindes' }, { label: 'PJ' }]}
        title="Prestadores PJ"
      />,
    )
    const nav = screen.getByRole('navigation', { name: 'Trilha' })
    expect(within(nav).queryByRole('link', { name: 'Brindes' })).not.toBeInTheDocument()
    expect(within(nav).getByText('Brindes').tagName).toBe('SPAN')
  })

  it('never links the last crumb, even when it carries `to` (single-crumb Início)', () => {
    renderHeader(<PageHeader breadcrumb={[{ label: 'Início', to: '/' }]} title="Início" />)
    const nav = screen.getByRole('navigation', { name: 'Trilha' })
    expect(within(nav).queryByRole('link', { name: 'Início' })).not.toBeInTheDocument()
    expect(within(nav).getByText('Início')).toHaveAttribute('aria-current', 'page')
  })

  it('renders the title as an h1, subtitle, badges and actions', () => {
    renderHeader(
      <PageHeader
        breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Vouchers' }]}
        title="Vouchers"
        subtitle="Acompanhe os vouchers emitidos."
        badges={<span data-testid="badge">Sincronizado do TSE</span>}
        primaryAction={<button type="button">Novo Voucher</button>}
        secondaryActions={<button type="button">Exportar</button>}
      />,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Vouchers' })).toBeInTheDocument()
    expect(screen.getByText('Acompanhe os vouchers emitidos.')).toBeInTheDocument()
    expect(screen.getByTestId('badge')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Novo Voucher' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Exportar' })).toBeInTheDocument()
  })

  it('forwards titleRef and gives the h1 tabIndex=-1 for programmatic focus', () => {
    const titleRef = createRef<HTMLHeadingElement>()
    renderHeader(
      <PageHeader
        breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Casais' }]}
        title="Casais"
        titleRef={titleRef}
      />,
    )
    const heading = screen.getByRole('heading', { level: 1, name: 'Casais' })
    expect(titleRef.current).toBe(heading)
    expect(heading).toHaveAttribute('tabindex', '-1')
    titleRef.current?.focus()
    expect(document.activeElement).toBe(heading)
  })

  it('leaves tabIndex unset when no titleRef is given', () => {
    renderHeader(
      <PageHeader breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Usuários' }]} title="Usuários" />,
    )
    const heading = screen.getByRole('heading', { level: 1, name: 'Usuários' })
    expect(heading).not.toHaveAttribute('tabindex')
  })
})
