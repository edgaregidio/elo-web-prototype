import { describe, expect, it } from 'vitest'
import { changedPreferences, preferenceKey } from './preferences-diff'
import type { NotificationPreference } from './types/notification.types'

const saved: NotificationPreference[] = [
  { type: 'STATEMENT_APPROVED', channel: 'IN_APP', enabled: true, locked: false },
  { type: 'STATEMENT_APPROVED', channel: 'EMAIL', enabled: true, locked: false },
  { type: 'STATEMENT_REJECTED', channel: 'IN_APP', enabled: true, locked: true },
]

describe('changedPreferences', () => {
  it('sem rascunho não há mudança', () => {
    expect(changedPreferences(saved, {})).toEqual([])
  })

  it('manda só o que difere do salvo; voltar ao valor salvo não conta', () => {
    expect(
      changedPreferences(saved, {
        [preferenceKey('STATEMENT_APPROVED', 'EMAIL')]: false,
        [preferenceKey('STATEMENT_APPROVED', 'IN_APP')]: true,
      }),
    ).toEqual([{ type: 'STATEMENT_APPROVED', channel: 'EMAIL', enabled: false }])
  })

  it('nunca manda a célula travada, mesmo com um rascunho que a desliga', () => {
    expect(
      changedPreferences(saved, {
        [preferenceKey('STATEMENT_REJECTED', 'IN_APP')]: false,
        [preferenceKey('STATEMENT_APPROVED', 'EMAIL')]: false,
      }),
    ).toEqual([{ type: 'STATEMENT_APPROVED', channel: 'EMAIL', enabled: false }])
  })

  it('ignora chaves que não estão na matriz salva', () => {
    expect(changedPreferences(saved, { 'X:EMAIL': false })).toEqual([])
  })

  it('uma célula travada em QUALQUER canal nunca vai no PUT (a tela já a mostra travada)', () => {
    const lockedEmail: NotificationPreference[] = [
      { type: 'STATEMENT_REJECTED', channel: 'EMAIL', enabled: true, locked: true },
    ]
    expect(
      changedPreferences(lockedEmail, { [preferenceKey('STATEMENT_REJECTED', 'EMAIL')]: false }),
    ).toEqual([])
  })
})
