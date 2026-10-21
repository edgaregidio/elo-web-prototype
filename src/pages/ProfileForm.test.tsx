import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes } from 'react-router-dom'
import { ProfileForm } from './ProfileForm'
import { getProfile, updateProfile } from '../features/profiles/api/profiles-api'
import { ApiError } from '../lib/api/api-error'
import { notify } from '../components/@core/CustomToast'
import type { PermissionProfile } from '../features/profiles/types/profile.types'
import { renderWithProviders, paganaUser } from '../test/renderWithProviders'

vi.mock('../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))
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

describe('ProfileForm — edição de um perfil existente (PP-368)', () => {
  const profile: PermissionProfile = {
    id: 'p1',
    name: 'OPERADOR',
    label: 'Operador',
    description: 'Opera',
    kind: 'gav',
    immutable: false,
    permissions: ['canReadQrCodeAndCode'],
    userCount: 3,
  }
  const renderEditing = () =>
    renderWithProviders(
      <Routes>
        <Route path="/perfis/:id" element={<ProfileForm />} />
      </Routes>,
      { user: paganaUser(), initialEntries: ['/perfis/p1'] },
    )

  beforeEach(() => {
    vi.mocked(getProfile).mockReset().mockResolvedValue(profile)
    vi.mocked(updateProfile)
      .mockReset()
      .mockResolvedValue({ ...profile, affectedUsers: 3 })
  })

  it('mudando as permissões, abre o modal com o diff e só salva ao confirmar', async () => {
    renderEditing()
    await screen.findByDisplayValue('Operador')
    await userEvent.click(screen.getByRole('checkbox', { name: /Ver histórico mensal/i }))
    await userEvent.click(screen.getByRole('checkbox', { name: /Ler QR Code e código/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))

    expect(
      screen.getByText('Esta alteração vale agora para 3 usuários e encerra as sessões deles'),
    ).toBeInTheDocument()
    expect(screen.getByTestId('profile-added')).toHaveTextContent('Ver histórico mensal')
    expect(screen.getByTestId('profile-removed')).toHaveTextContent('Ler QR Code e código')
    expect(updateProfile).not.toHaveBeenCalled()

    await userEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }))
    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith('p1', {
        label: 'Operador',
        description: 'Opera',
        permissions: ['canViewMonthlyHistory'],
      }),
    )
  })

  it('cancelar o modal não salva', async () => {
    renderEditing()
    await screen.findByDisplayValue('Operador')
    await userEvent.click(screen.getByRole('checkbox', { name: /Ver histórico mensal/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    expect(updateProfile).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('só rótulo/descrição: salva direto, sem modal', async () => {
    renderEditing()
    const label = await screen.findByDisplayValue('Operador')
    await userEvent.type(label, ' regional')
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await waitFor(() =>
      expect(updateProfile).toHaveBeenCalledWith('p1', {
        label: 'Operador regional',
        description: 'Opera',
        permissions: ['canReadQrCodeAndCode'],
      }),
    )
  })

  it('409 PERMISSION_REQUIRED_BY_GRANTED: fecha o modal e explica sem vazar o texto do servidor', async () => {
    vi.mocked(updateProfile).mockRejectedValue(
      new ApiError({
        message: 'raw backend text',
        status: 409,
        code: 'PERMISSION_REQUIRED_BY_GRANTED',
      }),
    )
    renderEditing()
    await screen.findByDisplayValue('Operador')
    await userEvent.click(screen.getByRole('checkbox', { name: /Ler QR Code e código/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }))

    await waitFor(() => expect(updateProfile).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await waitFor(() =>
      expect(notify.error).toHaveBeenCalledWith(
        'Não foi possível salvar o perfil',
        'Outra permissão deste perfil, ou a concessão adicional de algum usuário, depende de uma permissão que você tirou. Mantenha a permissão ou revogue a dependente antes.',
      ),
    )
  })

  it('criar um perfil não pede confirmação', async () => {
    vi.mocked(getProfile).mockReset()
    renderWithProviders(<ProfileForm />, { user: paganaUser() })
    await userEvent.type(screen.getByLabelText('Nome'), 'novo')
    await userEvent.type(screen.getByLabelText('Rótulo'), 'Novo')
    await userEvent.type(screen.getByLabelText('Descrição'), 'd')
    await userEvent.click(screen.getByRole('checkbox', { name: /Ver histórico mensal/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Salvar perfil' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
