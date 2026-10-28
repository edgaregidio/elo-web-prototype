import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmProfilePermissionsModal } from './ConfirmProfilePermissionsModal'

// O modal nomeia pelo catálogo em cache; aqui, só pelos rótulos legados.
vi.mock('../../auth/hooks/use-permission-presentation', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../auth/hooks/use-permission-presentation')>()
  return {
    ...actual,
    usePermissionPresentation: () => ({ labelOf: (name: string) => actual.permissionLabel(name) }),
  }
})

const base: ComponentProps<typeof ConfirmProfilePermissionsModal> = {
  added: ['canViewMonthlyHistory'],
  removed: [],
  onConfirm: vi.fn(),
  onCancel: vi.fn(),
}

describe('ConfirmProfilePermissionsModal', () => {
  it.each([
    [3, 'Esta alteração vale agora para 3 usuários e encerra as sessões deles'],
    [1, 'Esta alteração vale agora para 1 usuário e encerra a sessão dele'],
    [
      undefined,
      'Esta alteração vale agora para todos os usuários deste perfil e encerra as sessões deles',
    ],
    [0, 'Nenhum usuário será afetado agora.'],
  ])('com %i usuário(s) diz "%s"', (userCount, text) => {
    render(<ConfirmProfilePermissionsModal {...base} added={[]} userCount={userCount} />)
    expect(screen.getByText(text)).toBeInTheDocument()
  })

  it('avisa que a sessão de quem está logado também acaba, só quando vale', () => {
    const { rerender } = render(
      <ConfirmProfilePermissionsModal {...base} userCount={2} includesCurrentUser />,
    )
    expect(screen.getByText('Inclusive a sua: você precisará entrar de novo.')).toBeInTheDocument()
    rerender(<ConfirmProfilePermissionsModal {...base} userCount={2} />)
    expect(screen.queryByText(/Inclusive a sua/)).not.toBeInTheDocument()
  })

  it('confirma e cancela', async () => {
    const onConfirm = vi.fn()
    const onCancel = vi.fn()
    render(
      <ConfirmProfilePermissionsModal
        {...base}
        userCount={2}
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    )
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    expect(onCancel).toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Confirmar e salvar' }))
    expect(onConfirm).toHaveBeenCalled()
  })

  it('Escape cancela, exceto enquanto salva', async () => {
    const onCancel = vi.fn()
    const { rerender } = render(
      <ConfirmProfilePermissionsModal {...base} onCancel={onCancel} userCount={2} />,
    )
    await userEvent.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)

    onCancel.mockClear()
    rerender(<ConfirmProfilePermissionsModal {...base} onCancel={onCancel} userCount={2} pending />)
    await userEvent.keyboard('{Escape}')
    expect(onCancel).not.toHaveBeenCalled()
  })
})
