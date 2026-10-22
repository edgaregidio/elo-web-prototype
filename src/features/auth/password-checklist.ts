import { passwordLength } from '../../lib/password-length'
import { PASSWORD_MIN_LENGTH } from './password-rules'

export interface PasswordRuleCheck {
  id: 'minLength' | 'matchesConfirmation' | 'differsFromCurrent'
  label: string
  met: boolean
}

/**
 * As regras da troca de senha, visíveis desde o início e marcadas conforme o
 * usuário digita (PP-258) — ao contrário de `validateNewPassword`, que só
 * roda no submit e devolve uma mensagem só. As três regras checáveis aqui são
 * exatamente as que `validateNewPassword` valida; a confirmação do servidor
 * (ex.: `PASSWORD_UNCHANGED` se a comparação mudar de regra um dia) continua
 * sendo a autoridade — isto é feedback ao vivo, não substitui o submit.
 *
 * `differsFromCurrent` só é significativa quando `currentPassword` não é
 * vazio (passo 1 já preenchido); com `currentPassword` vazio ela nunca marca,
 * o que é o comportamento certo: ainda não há o que comparar.
 */
export function evaluatePasswordRules(input: {
  newPassword: string
  confirmPassword: string
  currentPassword: string
}): PasswordRuleCheck[] {
  const length = passwordLength(input.newPassword)
  return [
    {
      id: 'minLength',
      label: `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres`,
      met: length >= PASSWORD_MIN_LENGTH,
    },
    {
      id: 'matchesConfirmation',
      label: 'Confirmação igual à nova senha',
      met: input.confirmPassword.length > 0 && input.newPassword === input.confirmPassword,
    },
    {
      id: 'differsFromCurrent',
      label: 'Diferente da senha atual',
      met:
        input.newPassword.length > 0 &&
        input.currentPassword.length > 0 &&
        input.newPassword !== input.currentPassword,
    },
  ]
}
