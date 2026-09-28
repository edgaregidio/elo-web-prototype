import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ProfileForm } from './ProfileForm'
import { renderWithProviders, paganaUser } from '../test/renderWithProviders'

vi.mock('../features/profiles/api/profiles-api', () => ({
  getProfile: vi.fn(), createProfile: vi.fn(), updateProfile: vi.fn(), archiveProfile: vi.fn(),
}))

describe('ProfileForm', () => {
  it('blocks GAV permissions for a partner profile', async () => {
    renderWithProviders(<ProfileForm />, { user: paganaUser() })
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'partner')
    expect(screen.getByRole('checkbox', { name: /Gerenciar dados mestres/i })).toBeDisabled()
  })
})
