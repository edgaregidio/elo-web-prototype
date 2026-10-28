import { render, screen, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import type { Voucher } from '../types/voucher.types'
import { ConsumedVouchersTable, type ConsumedVoucherColumn } from './ConsumedVouchersTable'

const DETAILED: ConsumedVoucherColumn[] = [
  { id: 'code', label: 'Código' },
  { id: 'issuedAt', label: 'Emissão' },
  { id: 'consumedAt', label: 'Uso' },
  { id: 'beneficiary', label: 'Cliente' },
  { id: 'establishment', label: 'Parceiro' },
]

const STATEMENT: ConsumedVoucherColumn[] = [
  { id: 'code', label: 'Código' },
  { id: 'issuedAt', label: 'Emissão' },
  { id: 'consumedAt', label: 'Uso' },
  { id: 'beneficiary', label: 'Beneficiário' },
  { id: 'beneficiaryKind', label: 'Tipo' },
  { id: 'benefit', label: 'Benefício' },
]

function voucher(overrides: Partial<Voucher> = {}): Voucher {
  return {
    id: 'v-1',
    code: 'ABC123',
    status: 'CONSUMED',
    valueSnapshotCents: 15000,
    issuedAt: '2026-07-01T12:00:00.000Z',
    expiresAt: '2026-12-31T12:00:00.000Z',
    consumedAt: '2026-07-10T15:00:00.000Z',
    beneficiary: { id: 'b-1', name: 'Ana e Beto' } as Voucher['beneficiary'],
    beneficiaryKind: 'COUPLE',
    benefit: { id: 'bf-1', name: 'Jantar' },
    establishment: { id: 'e-1', name: 'LUGANO' } as Voucher['establishment'],
    ...overrides,
  }
}

function headers() {
  return screen.getAllByRole('columnheader').map((th) => th.textContent)
}

describe('ConsumedVouchersTable', () => {
  const base = {
    offset: 0,
    total: 1,
    isPending: false,
    emptyMessage: 'Nada aqui.',
    totalLabel: 'Total do recorte',
  }

  it('renderiza as colunas do extrato detalhado, com o valor por último', () => {
    render(<ConsumedVouchersTable {...base} items={[voucher()]} columns={DETAILED} />)
    expect(headers()).toEqual(['Código', 'Emissão', 'Uso', 'Cliente', 'Parceiro', 'Valor'])
    const row = screen.getAllByRole('row').find((r) => r.dataset.slot === 'voucher-row')!
    expect(within(row).getByText('LUGANO')).toBeInTheDocument()
  })

  it('renderiza as colunas da página do extrato: tipo e benefício no lugar do parceiro', () => {
    render(<ConsumedVouchersTable {...base} items={[voucher()]} columns={STATEMENT} />)
    expect(headers()).toEqual([
      'Código',
      'Emissão',
      'Uso',
      'Beneficiário',
      'Tipo',
      'Benefício',
      'Valor',
    ])
    const row = screen.getAllByRole('row').find((r) => r.dataset.slot === 'voucher-row')!
    expect(within(row).getByText('Casal')).toBeInTheDocument()
    expect(within(row).getByText('Jantar')).toBeInTheDocument()
    expect(within(row).queryByText('LUGANO')).not.toBeInTheDocument()
  })

  it('um tipo de beneficiário desconhecido vira traço, não célula vazia', () => {
    render(
      <ConsumedVouchersTable
        {...base}
        items={[voucher({ beneficiaryKind: 'NOVO_TIPO' as Voucher['beneficiaryKind'] })]}
        columns={[{ id: 'beneficiaryKind', label: 'Tipo' }]}
      />,
    )
    const row = screen.getAllByRole('row').find((r) => r.dataset.slot === 'voucher-row')!
    expect(within(row).getAllByRole('cell')[0]).toHaveTextContent('—')
  })

  it('o subtotal do dia ocupa todas as colunas menos a do valor', () => {
    render(<ConsumedVouchersTable {...base} items={[voucher()]} columns={STATEMENT} />)
    const subtotal = screen.getAllByRole('row').find((r) => r.dataset.slot === 'day-subtotal')!
    expect(subtotal.querySelector('td')?.getAttribute('colspan')).toBe(String(STATEMENT.length))
  })

  it('o rodapé mostra o total da API, não a soma da página', () => {
    render(
      <ConsumedVouchersTable
        {...base}
        items={[voucher()]}
        total={40}
        totals={{ count: 40, sumCents: 600000, quantitativeCount: 2 }}
        columns={STATEMENT}
        totalLabel="Total do mês"
      />,
    )
    expect(screen.getByText('Total do mês (40 vouchers)')).toBeInTheDocument()
    expect(screen.getByText(/R\$\s*6\.000,00/)).toBeInTheDocument()
    expect(screen.getByText(/2 voucher\(s\) de referência quantitativa/)).toBeInTheDocument()
  })

  it('uma referência quantitativa mostra o rótulo no lugar do valor e não soma no subtotal', () => {
    render(
      <ConsumedVouchersTable
        {...base}
        items={[
          voucher({ id: 'a', valueSnapshotCents: 1000 }),
          voucher({ id: 'q', valueSnapshotCents: 9999, quantitativeReferenceSnapshot: true }),
        ]}
        total={2}
        columns={STATEMENT}
      />,
    )
    const q = screen.getAllByRole('row').find((r) => r.dataset.slot === 'quantitative-row')!
    expect(within(q).getByText('Referência quantitativa')).toBeInTheDocument()
    const subtotal = screen.getAllByRole('row').find((r) => r.dataset.slot === 'day-subtotal')!
    expect(subtotal).toHaveTextContent(/R\$\s*10,00/)
  })

  it('sem showValues não há coluna Valor, subtotal nem soma; só a contagem', () => {
    render(
      <ConsumedVouchersTable
        {...base}
        items={[voucher()]}
        totals={{ count: 1, sumCents: 15000, quantitativeCount: 0 }}
        columns={STATEMENT}
        showValues={false}
        totalLabel="Total do mês"
      />,
    )
    expect(headers()).not.toContain('Valor')
    expect(screen.queryByText(/R\$/)).not.toBeInTheDocument()
    expect(screen.queryAllByRole('row').some((r) => r.dataset.slot === 'day-subtotal')).toBe(false)
    expect(screen.getByText('Total do mês (1 vouchers)')).toBeInTheDocument()
  })

  it('mostra a mensagem de vazio sem linhas', () => {
    render(<ConsumedVouchersTable {...base} items={[]} total={0} columns={STATEMENT} />)
    expect(screen.getByText('Nada aqui.')).toBeInTheDocument()
  })
})
