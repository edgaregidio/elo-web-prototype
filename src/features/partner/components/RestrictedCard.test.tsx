import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { RestrictedCard } from './RestrictedCard'

describe('RestrictedCard (PP-535)', () => {
  it('mostra o título do cartão e o texto genérico sem descrição', () => {
    render(<RestrictedCard />)
    expect(
      screen.getByRole('heading', { name: 'Disponível para o administrador do estabelecimento' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/Esta tela não está liberada para a sua conta\./)).toBeInTheDocument()
  })

  it('usa a descrição própria da tela quando vem por prop', () => {
    render(<RestrictedCard description="Os extratos não estão liberados." />)
    expect(screen.getByText(/Os extratos não estão liberados\./)).toBeInTheDocument()
    expect(screen.queryByText(/Esta tela não está liberada/)).not.toBeInTheDocument()
  })
})
