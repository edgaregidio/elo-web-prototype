import type { BadgeTone } from '../../components/list/StatusBadge'
import type { TeamMember } from './types/team.types'

/** Os selos da linha, na ordem do card (PP-646). */
export function teamBadges(member: TeamMember): Array<{ label: string; tone: BadgeTone }> {
  const badges: Array<{ label: string; tone: BadgeTone }> = [
    member.active ? { label: 'Ativo', tone: 'green' } : { label: 'Inativo', tone: 'red' },
  ]
  if (member.appAccessEnabled === false) {
    badges.push({ label: 'Sem acesso ao aplicativo móvel', tone: 'slate' })
  }
  if (member.pendingEmail) badges.push({ label: 'E-mail pendente', tone: 'amber' })
  if (member.email === null) {
    badges.push({ label: 'Sem e-mail', tone: 'slate' })
  } else if (member.emailVerified === false) {
    badges.push({ label: 'E-mail não validado', tone: 'amber' })
  }
  return badges
}
