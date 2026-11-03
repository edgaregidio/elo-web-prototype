import { waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { paganaUser, renderWithProviders } from '../../../test/renderWithProviders'
import { useListPreferences } from '../../../hooks/use-list-preferences'
import { LIST_IDS } from '../../../components/list/list-ids'
import { BeneficiaryList } from './BeneficiaryList'
import { BENEFICIARY_LIST_PRESETS, type BeneficiaryListPresetId } from './beneficiary-list-presets'

vi.mock('../api/beneficiaries-api', () => ({
  listBeneficiaries: vi.fn(() => Promise.resolve({ items: [], total: 0, limit: 10, offset: 0 })),
  createBeneficiary: vi.fn(),
  updateBeneficiary: vi.fn(),
}))

// O `DataTable` real repassa o `listId` que recebeu para `useListPreferences`
// — espionar o hook confirma qual `listId` cada página entregou à tabela.
vi.mock('../../../hooks/use-list-preferences', () => ({
  useListPreferences: vi.fn(() => ({
    columnOrder: undefined,
    hiddenColumns: [],
    setPreference: vi.fn(),
    resetToDefault: vi.fn(),
    isLoading: false,
  })),
}))

describe('BeneficiaryList — listId por preset (PP-468)', () => {
  beforeEach(() => vi.mocked(useListPreferences).mockClear())

  it.each([
    ['pj', LIST_IDS.beneficiariesPj],
    ['casais', LIST_IDS.beneficiariesCasais],
    ['funcionarios', LIST_IDS.beneficiariesFuncionarios],
  ] as const satisfies readonly (readonly [BeneficiaryListPresetId, string])[])(
    'preset %s usa o listId %s',
    async (presetId, expected) => {
      renderWithProviders(<BeneficiaryList preset={BENEFICIARY_LIST_PRESETS[presetId]} />, {
        user: paganaUser(),
      })
      await waitFor(() => expect(useListPreferences).toHaveBeenCalled())
      const ids = new Set(vi.mocked(useListPreferences).mock.calls.map(([id]) => id))
      expect([...ids]).toEqual([expected])
    },
  )

  it('os três listIds são distintos', () => {
    const ids = [
      LIST_IDS.beneficiariesPj,
      LIST_IDS.beneficiariesCasais,
      LIST_IDS.beneficiariesFuncionarios,
    ]
    expect(new Set(ids).size).toBe(3)
  })
})
