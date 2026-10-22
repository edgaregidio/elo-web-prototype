import { screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PermissionProfile } from '../features/profiles/types/profile.types'
import { Profiles } from './Profiles'
import { listProfiles } from '../features/profiles/api/profiles-api'
import { renderWithProviders, paganaUser } from '../test/renderWithProviders'

vi.mock('../features/profiles/api/profiles-api', () => ({ listProfiles: vi.fn() }))

const base = { description: 'd', kind: 'gav', immutable: false, permissions: [] } satisfies Omit<
  PermissionProfile,
  'id' | 'name' | 'label'
>

describe('Profiles — coluna Usuários (PP-368)', () => {
  beforeEach(() => {
    vi.mocked(listProfiles).mockResolvedValue([
      { ...base, id: 'a', name: 'A', label: 'Com contagem', userCount: 7 },
      { ...base, id: 'b', name: 'B', label: 'Sem contagem' },
    ])
  })

  it('mostra userCount, e "—" quando a API não o informa', async () => {
    renderWithProviders(<Profiles />, { user: paganaUser() })
    expect(await screen.findByRole('columnheader', { name: 'Usuários' })).toBeInTheDocument()
    const withCount = (await screen.findByText('Com contagem')).closest('tr')!
    const without = screen.getByText('Sem contagem').closest('tr')!
    expect(withCount).toHaveTextContent('7')
    expect(without).toHaveTextContent('—')
  })
})
