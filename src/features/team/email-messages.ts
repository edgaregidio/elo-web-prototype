/** O aviso depois de pedir a troca (PP-250): não vale na hora, o endereço novo recebe um link. */
export function emailChangeRequestedMessage(newEmail: string, currentEmail: string): string {
  return (
    `Pedido enviado para ${newEmail}. ` +
    `O operador continua entrando com ${currentEmail} até confirmar.`
  )
}

/** Sem e-mail atual a API grava o endereço direto (PP-419): não há link a confirmar. */
export function emailRegisteredMessage(email: string): string {
  return `${email} passa a ser o e-mail de acesso do operador.`
}
