import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ReadVoucherResult, ValidationOutcome } from '../types/validation.types'
import { ValidationResult } from './ValidationResult'

const details = {
  id: 'v1',
  code: 'K7M2QX',
  status: 'CONSUMED',
  benefit: { id: 'b', name: 'Vale Refeição' },
  beneficiary: { id: 'p', name: 'Ana e Beto' },
  beneficiaryKind: 'COUPLE',
  valueSnapshotCents: 1999,
  issuedAt: '2026-01-10T12:00:00Z',
  expiresAt: '2026-12-20T12:00:00Z',
  consumedAt: '2026-03-05T12:00:00Z',
} as const

function make(
  outcome: ValidationOutcome,
  extra: Partial<ReadVoucherResult> = {},
): ReadVoucherResult {
  return { idempotency_key: 'k', validation_event_id: 'e', outcome, replayed: false, ...extra }
}

function setup(result: ReadVoucherResult, onConclude?: () => void) {
  const onRetry = vi.fn()
  render(<ValidationResult result={result} onRetry={onRetry} onConclude={onConclude} />)
  return { onRetry }
}

describe('ValidationResult', () => {
  it.each([
    ['SUCCESS', 'Brinde validado!'],
    ['ALREADY_CONSUMED', 'Já utilizado'],
    ['EXPIRED', 'Brinde expirado'],
    ['WRONG_ESTABLISHMENT', 'Local inválido'],
    ['UNKNOWN_CODE', 'Código inválido'],
    ['BLOCKED', 'Voucher bloqueado'],
  ] as const)('%s mostra o título', (outcome, title) => {
    setup(make(outcome))
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
  })

  it('sucesso: dados do voucher, valor em reais a partir de centavos e botão de concluir', () => {
    const onConclude = vi.fn()
    setup(make('SUCCESS', { voucher_details: details }), onConclude)
    expect(screen.getByText('Casal · Ana e Beto')).toBeInTheDocument()
    expect(screen.getByText('K7M2QX')).toBeInTheDocument()
    expect(screen.getByText(/19,99/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Concluir entrega' }))
    expect(onConclude).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull()
  })

  it('cortesia mostra "Cortesia" e nunca R$ 0,00; zero sem cortesia mostra R$ 0,00', () => {
    const { unmount } = render(
      <ValidationResult
        result={make('SUCCESS', {
          voucher_details: {
            ...details,
            valueSnapshotCents: 0,
            quantitativeReferenceSnapshot: true,
          },
        })}
        onRetry={vi.fn()}
      />,
    )
    expect(screen.getByText('Cortesia')).toBeInTheDocument()
    expect(screen.queryByText(/0,00/)).toBeNull()
    unmount()
    setup(
      make('SUCCESS', {
        voucher: {
          id: 'v',
          benefit_name: 'X',
          value_snapshot: 0,
          quantitative_reference: false,
          status: 'CONSUMED',
        },
      }),
    )
    expect(screen.getByText(/R\$\s0,00/)).toBeInTheDocument()
    expect(screen.queryByText('Cortesia')).toBeNull()
  })

  it('sem onConclude o botão de concluir não aparece', () => {
    setup(make('SUCCESS', { voucher_details: details }))
    expect(screen.queryByRole('button', { name: 'Concluir entrega' })).toBeNull()
  })

  it('sem dados do voucher a tela funciona (só o que a API enviou)', () => {
    setup(make('SUCCESS'))
    expect(screen.queryByText('Brinde')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Brinde validado!' })).toBeInTheDocument()
  })

  it('código ausente não é exigido; usa o resumo `voucher` quando não há detalhes', () => {
    setup(
      make('EXPIRED', {
        voucher: { id: 'v', benefit_name: 'Café', value_snapshot: 500, status: 'EXPIRED' },
      }),
    )
    expect(screen.getByText('Café')).toBeInTheDocument()
    expect(screen.getByText(/5,00/)).toBeInTheDocument()
    expect(screen.queryByText('Código')).toBeNull()
  })

  it('ALREADY_CONSUMED mostra a data de utilização só quando conhecida', () => {
    const { unmount } = render(
      <ValidationResult
        result={make('ALREADY_CONSUMED', { voucher_details: details })}
        onRetry={vi.fn()}
      />,
    )
    expect(screen.getByText('Data de utilização')).toBeInTheDocument()
    unmount()
    render(
      <ValidationResult
        result={make('ALREADY_CONSUMED', { voucher_details: { ...details, consumedAt: null } })}
        onRetry={vi.fn()}
      />,
    )
    expect(screen.queryByText('Data de utilização')).toBeNull()
  })

  it.each(['WRONG_ESTABLISHMENT', 'UNKNOWN_CODE'] as const)(
    '%s não exibe dados do voucher',
    (outcome) => {
      setup(
        make(outcome, {
          voucher_details: details,
          voucher: { id: 'v', benefit_name: 'Segredo', value_snapshot: 1, status: 'AVAILABLE' },
        }),
      )
      expect(screen.queryByText('Segredo')).toBeNull()
      expect(screen.queryByText('Vale Refeição')).toBeNull()
      expect(screen.queryByText('K7M2QX')).toBeNull()
    },
  )

  it('recusa tem "Tentar novamente"', () => {
    const { onRetry } = setup(make('EXPIRED'))
    fireEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(onRetry).toHaveBeenCalled()
  })

  it('rejection_reason troca o texto; desconhecido mantém o do outcome', () => {
    const { unmount } = render(
      <ValidationResult
        result={make('UNKNOWN_CODE', { rejection_reason: 'SIGNATURE_INVALID' })}
        onRetry={vi.fn()}
      />,
    )
    expect(screen.getByText('Este QR não foi emitido pela plataforma')).toBeInTheDocument()
    unmount()
    render(
      <ValidationResult
        result={make('UNKNOWN_CODE', { rejection_reason: 'XYZ' })}
        onRetry={vi.fn()}
      />,
    )
    expect(
      screen.getByText('Não encontramos esse código na base da GAV Resorts.'),
    ).toBeInTheDocument()
  })

  it('BLOCKED + status CANCELLED aparece como cancelado', () => {
    setup(
      make('BLOCKED', {
        voucher: { id: 'v', benefit_name: 'X', value_snapshot: 100, status: 'CANCELLED' },
      }),
    )
    expect(screen.getByRole('heading', { name: 'Voucher cancelado' })).toBeInTheDocument()
  })

  it('centavos inteiros viram reais exatos (sem erro de ponto flutuante)', () => {
    setup(make('SUCCESS', { voucher_details: { ...details, valueSnapshotCents: 1005 } }))
    expect(screen.getByText(/10,05/)).toBeInTheDocument()
  })
})
