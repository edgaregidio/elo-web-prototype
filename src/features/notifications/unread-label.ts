/** O nome acessível do sino: "Notificações, N não lidas" (spec PP-24, §3). */
export function unreadLabel(unread: number): string {
  if (unread <= 0) return 'Notificações, nenhuma não lida'
  if (unread === 1) return 'Notificações, 1 não lida'
  return `Notificações, ${unread} não lidas`
}

export function badgeText(unread: number): string {
  return unread > 99 ? '99+' : String(unread)
}
