import type { ComponentProps } from 'react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmProfilePermissionsModal } from './ConfirmProfilePermissionsModal'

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
    [0, 'Nenhum usuário tem este perfil agora'],
  ])('com %i usuário(s) diz "%s"', (userCount, text) => {
    render(<ConfirmProfilePermissionsModal {...base} added={[]} userCount={userCount} />)
    expect(screen.getByText(text)).toBeInTheDocument()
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
