import { FormError } from './AuthPageShell'
import { KeyRound } from 'lucide-react'

interface NewPasswordFieldsProps {
  /** Prefixo dos `id` dos inputs — cada tela tem o seu (`forced`, `reset`). */
  idPrefix: string
  newPassword: string
  confirmPassword: string
  onNewPasswordChange: (value: string) => void
  onConfirmPasswordChange: (value: string) => void
  error: string | null
  /** Campos desabilitados (ex.: envio em voo). */
  disabled?: boolean
}

/**
 * "Nova senha" + "Confirmar nova senha" + o erro do campo, comuns às telas que
 * definem uma senha sem pedir a atual (troca obrigatória e redefinição pelo
 * link). Só a apresentação: a validação é `validateNewPassword` e o envio é de
 * cada tela.
 */
export function NewPasswordFields({
  idPrefix,
  newPassword,
  confirmPassword,
  onNewPasswordChange,
  onConfirmPasswordChange,
  error,
  disabled = false,
}: NewPasswordFieldsProps) {
  return (
    <>
      <PasswordField
        id={`${idPrefix}-new`}
        label="Nova senha"
        value={newPassword}
        onChange={onNewPasswordChange}
        disabled={disabled}
      />
      <PasswordField
        id={`${idPrefix}-confirm`}
        label="Confirmar nova senha"
        value={confirmPassword}
        onChange={onConfirmPasswordChange}
        disabled={disabled}
      />
      <FormError message={error} />
    </>
  )
}

function PasswordField({
  id,
  label,
  value,
  onChange,
  disabled,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  disabled: boolean
}) {
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[11px] font-bold uppercase tracking-[3px] text-primary">
        {label}
      </label>
      <div className="flex items-center border-b-2 border-border focus-within:border-primary pb-4">
        <KeyRound size={20} className="text-text-muted mr-4" />
        <input
          id={id}
          type="password"
          autoComplete="new-password"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="w-full text-lg outline-none bg-transparent text-text-base font-semibold"
        />
      </div>
    </div>
  )
}
