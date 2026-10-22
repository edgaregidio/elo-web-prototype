import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PasswordRulesChecklist } from './PasswordRulesChecklist'

describe('PasswordRulesChecklist', () => {
  it('mostra as três regras desde o início, nenhuma marcada', () => {
    render(<PasswordRulesChecklist newPassword="" confirmPassword="" currentPassword="" />)
    expect(screen.getByText('Pelo menos 8 caracteres')).toBeInTheDocument()
    expect(screen.getByText('Confirmação igual à nova senha')).toBeInTheDocument()
    expect(screen.getByText('Diferente da senha atual')).toBeInTheDocument()
    for (const li of screen.getAllByRole('listitem')) {
      expect(li).toHaveAttribute('data-met', 'false')
    }
  })

  it('marca cada regra ao vivo conforme os campos ficam válidos', () => {
    render(
      <PasswordRulesChecklist
        newPassword="nova-senha-123"
        confirmPassword="nova-senha-123"
        currentPassword="senha-atual-456"
      />,
    )
    for (const li of screen.getAllByRole('listitem')) {
      expect(li).toHaveAttribute('data-met', 'true')
    }
  })

  it('região é aria-live para o leitor de tela anunciar a mudança', () => {
    render(<PasswordRulesChecklist newPassword="" confirmPassword="" currentPassword="" />)
    expect(screen.getByRole('list')).toHaveAttribute('aria-live', 'polite')
  })
})
