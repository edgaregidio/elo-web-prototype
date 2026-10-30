import { Check, Circle } from 'lucide-react'
import { evaluatePasswordRules } from '../password-checklist'

/**
 * As regras da senha, visíveis desde o início e marcadas ao vivo (PP-258).
 * `aria-live="polite"` no container: cada regra que passa de pendente para
 * atendida é anunciada, sem precisar o usuário navegar até ela.
 */
export function PasswordRulesChecklist({
  newPassword,
  confirmPassword,
  currentPassword,
}: {
  newPassword: string
  confirmPassword: string
  currentPassword: string
}) {
  const rules = evaluatePasswordRules({ newPassword, confirmPassword, currentPassword })
  return (
    <ul aria-live="polite" className="flex flex-col gap-2">
      {rules.map((rule) => (
        <li
          key={rule.id}
          data-met={rule.met}
          className={`flex items-center gap-2 text-sm font-semibold transition-colors ${
            rule.met ? 'text-green-600' : 'text-text-muted'
          }`}
        >
          {rule.met ? (
            <Check size={16} className="shrink-0" aria-hidden="true" />
          ) : (
            <Circle size={16} className="shrink-0" aria-hidden="true" />
          )}
          {rule.label}
        </li>
      ))}
    </ul>
  )
}
