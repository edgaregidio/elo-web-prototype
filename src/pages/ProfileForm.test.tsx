import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ProfileForm } from './ProfileForm'
import { renderWithProviders, paganaUser } from '../test/renderWithProviders'

vi.mock('../features/profiles/api/profiles-api', () => ({
  getProfile: vi.fn(),
  createProfile: vi.fn(),
  updateProfile: vi.fn(),
  archiveProfile: vi.fn(),
}))

describe('ProfileForm', () => {
  it('blocks GAV permissions for a partner profile', async () => {
    renderWithProviders(<ProfileForm />, { user: paganaUser() })
    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'partner')
    expect(screen.getByRole('checkbox', { name: /Gerenciar dados mestres/i })).toBeDisabled()
  })

  it('unticks GAV permissions already selected when the profile becomes a partner one', async () => {
    renderWithProviders(<ProfileForm />, { user: paganaUser() })
    const gavFlag = screen.getByRole('checkbox', { name: /Gerenciar dados mestres/i })
    await userEvent.click(gavFlag)
    expect(gavFlag).toBeChecked()

    await userEvent.selectOptions(screen.getByLabelText('Tipo'), 'partner')

    // Left ticked, it would be disabled (so impossible to untick) and sent
    // to an API that refuses it for a partner profile.
    expect(gavFlag).not.toBeChecked()
    expect(gavFlag).toBeDisabled()
  })
})
