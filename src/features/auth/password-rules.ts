export const PASSWORD_MIN_LENGTH = 8

export const PASSWORD_MESSAGES = {
  tooShort: 'A senha precisa ter pelo menos 8 caracteres.',
  mismatch: 'As senhas não conferem.',
  unchanged: 'A nova senha precisa ser diferente da atual.',
  currentInvalid: 'Senha atual incorreta.',
  restrictedExpired: 'Sua sessão para trocar a senha expirou. Entre novamente.',
  temporaryExpired: 'Sua senha temporária expirou. Peça uma nova ao administrador.',
  adminRequired: 'Seu administrador pediu uma nova senha. Entre novamente.',
  sessionExpired: 'Sua sessão expirou. Entre novamente.',
} as const

/** Mesma regra da API (`ChangePasswordDto`), checada antes da chamada. */
export function validateNewPassword(input: {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}): string | null {
  if (input.newPassword.length < PASSWORD_MIN_LENGTH) return PASSWORD_MESSAGES.tooShort
  if (input.newPassword !== input.confirmPassword) return PASSWORD_MESSAGES.mismatch
  if (input.newPassword === input.currentPassword) return PASSWORD_MESSAGES.unchanged
  return null
}
