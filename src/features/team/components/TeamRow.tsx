import { StatusBadge } from '../../../components/list/StatusBadge'
import { teamBadges } from '../team-badges'
import type { TeamMember } from '../types/team.types'

/** O nome (com fallback para o e-mail), o e-mail e os selos de um operador. */
export function TeamRow({ member }: { member: TeamMember }) {
  const display = member.name?.trim() || member.email || 'Sem nome'
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-bold text-text-base">{display}</span>
      {member.email && display !== member.email && (
        <span className="text-xs font-medium text-text-muted break-all">{member.email}</span>
      )}
      <div className="flex flex-wrap gap-1.5">
        {teamBadges(member).map((badge) => (
          <StatusBadge key={badge.label} tone={badge.tone} label={badge.label} />
        ))}
      </div>
    </div>
  )
}
