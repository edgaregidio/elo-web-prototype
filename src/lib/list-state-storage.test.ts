import { beforeEach, describe, expect, it } from 'vitest'
import {
  LIST_STATE_PREFIX,
  claimStoredListStates,
  readStoredListState,
  writeStoredListState,
} from './list-state-storage'

const KEY = `${LIST_STATE_PREFIX}/beneficiaries`

describe('claimStoredListStates', () => {
  beforeEach(() => window.sessionStorage.clear())

  it('keeps the filters of the account that already owns this tab', () => {
    claimStoredListStates('user-a')
    writeStoredListState(KEY, 'q=123')
    claimStoredListStates('user-a')
    expect(readStoredListState(KEY)).toBe('q=123')
  })

  // A restored or duplicated tab never ran a session teardown: the filters of
  // the previous account are still there when the next one signs in.
  it('forgets the filters left by another account', () => {
    claimStoredListStates('user-a')
    writeStoredListState(KEY, 'q=123')
    claimStoredListStates('user-b')
    expect(readStoredListState(KEY)).toBeNull()
  })

  it('forgets filters stored before any account claimed the tab', () => {
    writeStoredListState(KEY, 'q=123')
    claimStoredListStates('user-a')
    expect(readStoredListState(KEY)).toBeNull()
  })
})
