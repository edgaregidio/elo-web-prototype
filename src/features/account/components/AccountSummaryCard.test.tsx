import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AccountSummaryCard } from './AccountSummaryCard'
import type { AccountSummary } from '../types/account.types'

const base: AccountSummary = {
  establishmentId: 'e1',
  period: '2026-10',
  asOf: '2026-10-28T12:00:00.000Z',
  creditCount: 7,
  debitCount: 2,
  quantitativeCount: 0,
}
const full: AccountSummary = {
  ...base,
  currentBalanceCents: 12345,
  openingBalanceCents: 1000,
  creditsCents: 20000,
  debitsCents: 5000,
  closingBalanceCents: 16000,
}

const slot = (name: string) => document.querySelector(`[data-slot="${name}"]`)

describe('AccountSummaryCard', () => {
  it('mostra os valores como a API os devolveu, sem recalcular', () => {
    // closing propositalmente != opening + credits - debits: a tela não soma.
    render(<AccountSummaryCard summary={full} />)
    expect(screen.getByText('A receber pelo parceiro')).toBeInTheDocument()
    expect(slot('current-balance')).toHaveTextContent(/R\$\s*123,45/)
    const cards = slot('period-summary')!
    expect(cards).toHaveTextContent(/Saldo inicial\s*R\$\s*10,00/)
    expect(cards).toHaveTextContent(/Entradas\s*R\$\s*200,00\s*7 lançamento/)
    expect(cards).toHaveTextContent(/Saídas\s*R\$\s*50,00\s*2 lançamento/)
    expect(cards).toHaveTextContent(/Saldo final\s*R\$\s*160,00/)
  })

  it('resposta sem nenhuma chave de valor: só as contagens, nenhum R$', () => {
    render(<AccountSummaryCard summary={base} />)
    expect(slot('current-balance')).toBeNull()
    expect(screen.getByText(/7 lançamento/)).toBeInTheDocument()
    expect(screen.getByText(/2 lançamento/)).toBeInTheDocument()
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument()
    expect(screen.queryByText('Saldo inicial')).not.toBeInTheDocument()
    expect(screen.queryByText('Saldo final')).not.toBeInTheDocument()
  })

  it('só currentBalanceCents: o saldo atual aparece e nenhuma outra célula vira zero', () => {
    render(<AccountSummaryCard summary={{ ...base, currentBalanceCents: 5000 }} />)
    expect(slot('current-balance')).toHaveTextContent(/R\$\s*50,00/)
    const cards = slot('period-summary')!
    expect(cards).not.toHaveTextContent(/R\$/)
    expect(screen.queryByText('Saldo inicial')).not.toBeInTheDocument()
    expect(screen.queryByText('Saldo final')).not.toBeInTheDocument()
  })

  it('cada célula só aparece quando a própria chave existe', () => {
    render(
      <AccountSummaryCard summary={{ ...base, creditsCents: 900, closingBalanceCents: 100 }} />,
    )
    expect(screen.getByText('Entradas').parentElement).toHaveTextContent(/R\$\s*9,00/)
    expect(screen.getByText('Saídas').parentElement).not.toHaveTextContent(/R\$/)
    expect(screen.getByText('Saldo final')).toBeInTheDocument()
    expect(screen.queryByText('Saldo inicial')).not.toBeInTheDocument()
  })

  it('saldo negativo é "Crédito da GAV", sem sinal negativo', () => {
    render(
      <AccountSummaryCard
        summary={{ ...full, currentBalanceCents: -5000, closingBalanceCents: -300 }}
      />,
    )
    expect(screen.getAllByText('Crédito da GAV com o parceiro')).toHaveLength(2)
    expect(slot('current-balance')).toHaveAttribute('data-credit', 'true')
    expect(slot('current-balance')).toHaveTextContent(/R\$\s*50,00/)
    expect(document.body.textContent).not.toMatch(/-\s*R\$|R\$\s*-/)
  })

  it('hideValues esconde os valores mesmo que a resposta os traga', () => {
    render(<AccountSummaryCard summary={full} hideValues />)
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument()
    expect(screen.getByText(/7 lançamento/)).toBeInTheDocument()
  })
})
