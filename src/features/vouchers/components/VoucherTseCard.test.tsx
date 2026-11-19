import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { VoucherTseCard } from './VoucherTseCard'
import type { TseState, VoucherTseInfo } from '../types/voucher.types'

const { success } = vi.hoisted(() => ({ success: vi.fn() }))
vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { success, error: vi.fn() },
}))

const REQ = '2026-09-20T10:00:00.000Z'
const SET = '2026-09-20T10:05:00.000Z'

type Write = NonNullable<VoucherTseInfo['issuanceWrite']>
type Writeback = NonNullable<VoucherTseInfo['consumptionWriteback']>

const write = (o: Partial<Write>): Write => ({
  requestedAt: REQ,
  settledAt: null,
  applied: null,
  tseId: null,
  error: null,
  skippedReason: null,
  ...o,
})
const writeback = (o: Partial<Writeback>): Writeback => ({
  requestedAt: REQ,
  settledAt: null,
  applied: null,
  error: null,
  ...o,
})

function renderCard(state: TseState, o: Partial<VoucherTseInfo>) {
  render(
    <VoucherTseCard
      info={{ state, source: null, issuanceWrite: null, consumptionWriteback: null, ...o }}
    />,
  )
}

const has = (t: string) => screen.queryByText(t) !== null

describe('VoucherTseCard — emissão', () => {
  it('liquidada e aplicada (WRITTEN): "Emissão concluída"', () => {
    renderCard('WRITTEN', { issuanceWrite: write({ settledAt: SET, applied: true }) })
    expect(has('Gravado no TSE')).toBe(true)
    expect(has('Emissão solicitada')).toBe(true)
    expect(has('Emissão concluída')).toBe(true)
    expect(has('Emissão não aplicada')).toBe(false)
  })

  it('liquidada sem aplicar e sem erro (FAILED): "Emissão não aplicada", nunca "concluída"', () => {
    renderCard('FAILED', { issuanceWrite: write({ settledAt: SET, applied: false }) })
    expect(has('Falhou')).toBe(true)
    expect(has('Emissão não aplicada')).toBe(true)
    expect(has('Emissão concluída')).toBe(false)
  })

  it('com erro (FAILED): erro e "não aplicada"', () => {
    renderCard('FAILED', {
      issuanceWrite: write({ settledAt: SET, applied: false, error: 'timeout' }),
    })
    expect(has('Erro na emissão')).toBe(true)
    expect(has('Emissão não aplicada')).toBe(true)
    expect(has('Emissão concluída')).toBe(false)
  })

  it('não enviada (SKIPPED): só o motivo, sem "concluída" nem "não aplicada"', () => {
    renderCard('SKIPPED', {
      issuanceWrite: write({ settledAt: SET, applied: false, skippedReason: 'SEM_UNIDADE' }),
    })
    expect(has('Emissão não enviada')).toBe(true)
    expect(has('Emissão concluída')).toBe(false)
    expect(has('Emissão não aplicada')).toBe(false)
  })

  it('aberta (PENDING): só "Emissão solicitada"', () => {
    renderCard('PENDING', { issuanceWrite: write({}) })
    expect(has('Pendente')).toBe(true)
    expect(has('Emissão solicitada')).toBe(true)
    expect(has('Emissão concluída')).toBe(false)
    expect(has('Emissão não aplicada')).toBe(false)
  })

  it('liquidada sem `applied` e sem erro (dead terminal) → FAILED: "Falhou" + "Emissão encerrada"', () => {
    // API atual (voucher-tse-info.ts, 9d1b4693): linha liquidada nunca é
    // PENDING — `settledAt` sem `applied` e sem `error` deriva FAILED.
    renderCard('FAILED', { issuanceWrite: write({ settledAt: SET }) })
    expect(has('Falhou')).toBe(true)
    expect(has('Emissão encerrada')).toBe(true)
    expect(has('Pendente')).toBe(false)
    expect(has('Emissão concluída')).toBe(false)
  })

  it('API ANTIGA: a mesma linha vinha PENDING → "Pendente" + "encerrada" (limitação da ordem de deploy)', () => {
    // Antes de 9d1b4693 o `deriveTseState` devolvia PENDING para liquidada
    // com `applied` e `error` nulos. A Web só repete o `state` da API, então,
    // contra a API antiga, o badge e o rótulo se contradizem. Some quando a
    // API nova sobe (ordem de deploy: API antes da Web).
    renderCard('PENDING', { issuanceWrite: write({ settledAt: SET }) })
    expect(has('Pendente')).toBe(true)
    expect(has('Emissão encerrada')).toBe(true)
  })

  it('PERDIDA (404 no gav-tse: settledAt + applied null + error) → FAILED, "encerrada" e o erro', () => {
    // settleLostGiftWrite: liquida sem `applied` ("liquidado sem saber").
    renderCard('FAILED', {
      issuanceWrite: write({ settledAt: SET, error: 'gav-tse não conhece o comando (404)' }),
    })
    expect(has('Falhou')).toBe(true)
    expect(has('Emissão encerrada')).toBe(true)
    expect(has('Erro na emissão')).toBe(true)
    expect(has('Emissão concluída')).toBe(false)
    expect(has('Emissão não aplicada')).toBe(false)
  })

  it('succeeded sem tseId (applied true + error) → WRITTEN: "concluída com aviso" e o aviso, não "Erro"', () => {
    // settleGiftWrite: grava `error` e mantém applied:true; deriveTseState = WRITTEN.
    renderCard('WRITTEN', {
      issuanceWrite: write({ settledAt: SET, applied: true, error: 'concluiu sem tseId' }),
    })
    expect(has('Gravado no TSE')).toBe(true)
    expect(has('Emissão concluída com aviso')).toBe(true)
    expect(has('Aviso na emissão')).toBe(true)
    expect(screen.getByText('concluiu sem tseId')).toBeInTheDocument()
    expect(has('Emissão concluída')).toBe(false)
    expect(has('Erro na emissão')).toBe(false)
  })
})

describe('VoucherTseCard — baixa', () => {
  it('aplicada: "Baixa concluída"', () => {
    renderCard('MIRRORED', { consumptionWriteback: writeback({ settledAt: SET, applied: true }) })
    expect(has('Baixa solicitada')).toBe(true)
    expect(has('Baixa concluída')).toBe(true)
    expect(has('Baixa não aplicada')).toBe(false)
  })

  it('liquidada sem aplicar (ex.: o TSE já tinha baixado): "Baixa não aplicada"', () => {
    renderCard('MIRRORED', {
      consumptionWriteback: writeback({ settledAt: SET, applied: false }),
    })
    expect(has('Baixa não aplicada')).toBe(true)
    expect(has('Baixa concluída')).toBe(false)
  })

  it('aberta: só "Baixa solicitada"', () => {
    renderCard('MIRRORED', { consumptionWriteback: writeback({}) })
    expect(has('Baixa solicitada')).toBe(true)
    expect(has('Baixa concluída')).toBe(false)
    expect(has('Baixa não aplicada')).toBe(false)
  })

  it('PERDIDA (404: settledAt + applied null + error): "Baixa encerrada" e o erro', () => {
    // settleLost: `applied` fica nulo — não se sabe se a baixa chegou ao TSE.
    renderCard('MIRRORED', {
      consumptionWriteback: writeback({ settledAt: SET, error: 'desfecho perdido (404)' }),
    })
    expect(has('Baixa encerrada')).toBe(true)
    expect(has('Erro na baixa')).toBe(true)
    expect(has('Baixa concluída')).toBe(false)
    expect(has('Baixa não aplicada')).toBe(false)
  })

  it('com erro: "Erro na baixa" e nada de "concluída"', () => {
    renderCard('MIRRORED', {
      consumptionWriteback: writeback({ settledAt: SET, applied: false, error: 'x' }),
    })
    expect(has('Erro na baixa')).toBe(true)
    expect(has('Baixa concluída')).toBe(false)
  })
})

describe('VoucherTseCard — estado desconhecido', () => {
  it('estado futuro: rótulo cru e tom neutro (sem badge vazio nem "undefined" na classe)', () => {
    renderCard('FUTURO' as TseState, {})
    const badge = screen.getByText('FUTURO')
    expect(badge.className).not.toMatch(/undefined/)
    expect(badge.className).toMatch(/slate/)
  })
})

describe('VoucherTseCard — código do brinde (PP-879)', () => {
  const GIFT = '2611171530420000011709'

  it.each(['MIRRORED', 'WRITTEN', 'PENDING', 'SKIPPED', 'FAILED', 'NOT_APPLICABLE'] as TseState[])(
    'presente (%s): mostra o código inteiro, em monoespaçado, nas duas colunas',
    (state) => {
      renderCard(state, { giftCode: GIFT })
      expect(has('Código do brinde (TSE)')).toBe(true)
      const value = screen.getByText(GIFT)
      expect(value.className).toMatch(/font-mono/)
      expect(value.className).toMatch(/whitespace-nowrap/)
      // Sem `min-w-0` o item flex não encolhe e o `overflow-x-auto` não rola.
      expect(value.className).toMatch(/min-w-0/)
      expect(value.className).toMatch(/overflow-x-auto/)
      expect(value.closest('.col-span-2')).not.toBeNull()
    },
  )

  it('null: nada de código do brinde', () => {
    renderCard('WRITTEN', { giftCode: null })
    expect(has('Código do brinde (TSE)')).toBe(false)
    expect(screen.queryByRole('button', { name: 'Copiar código do brinde' })).toBeNull()
  })

  it('undefined (API anterior à PP-879): nada de código do brinde, sem quebrar', () => {
    renderCard('MIRRORED', {})
    expect(has('Espelhado do TSE')).toBe(true)
    expect(has('Código do brinde (TSE)')).toBe(false)
  })

  it('não é o código do voucher: rótulo próprio, cópia e aviso falam de brinde, não de voucher', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { clipboard: { writeText } })
    renderCard('WRITTEN', { giftCode: GIFT })

    // Nem o botão nem o texto do `VoucherCode` (código de 6 caracteres).
    expect(screen.queryByRole('button', { name: 'Copiar código' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Copiar código do brinde' }))
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(GIFT))
    expect(success).toHaveBeenCalledTimes(1)
    const [title, description] = success.mock.calls[0] as [string, string]
    expect(title).toBe('Código do brinde copiado!')
    expect(`${title} ${description}`).not.toMatch(/voucher/i)
    expect(description).toContain(GIFT)
  })
})
