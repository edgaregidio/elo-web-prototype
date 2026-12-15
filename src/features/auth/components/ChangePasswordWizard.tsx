import { useEffect, useRef, useState, type RefObject } from 'react'
import { CheckCircle2, Eye, EyeOff, KeyRound } from 'lucide-react'
import { notify } from '../../../components/@core/CustomToast'
import { useAuth } from '../context/use-auth'
import { usePasswordMutation } from '../hooks/use-password-mutation'
import {
  PASSWORD_MESSAGES,
  SessionEndedError,
  classifyPasswordChangeError,
  validateNewPassword,
} from '../password-rules'
import { PasswordRulesChecklist } from './PasswordRulesChecklist'
import { FormError } from './form'

type Step = 'current' | 'new' | 'success'

function PasswordField({
  id,
  label,
  value,
  onChange,
  disabled,
  autoComplete,
  inputRef,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  disabled: boolean
  autoComplete: 'current-password' | 'new-password'
  inputRef?: RefObject<HTMLInputElement | null>
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-[11px] font-bold uppercase tracking-[3px] text-primary">
        {label}
      </label>
      <div className="flex items-center gap-3 border-b-2 border-border focus-within:border-primary pb-4">
        <KeyRound size={20} className="text-text-muted shrink-0" aria-hidden="true" />
        <input
          id={id}
          ref={inputRef}
          type={visible ? 'text' : 'password'}
          autoComplete={autoComplete}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className="w-full text-lg outline-none bg-transparent text-text-base font-semibold"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? `Ocultar ${label.toLowerCase()}` : `Mostrar ${label.toLowerCase()}`}
          className="shrink-0 text-text-muted hover:text-primary cursor-pointer"
        >
          {visible ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </div>
  )
}

/**
 * Troca de senha guiada, em 3 passos (PP-258): senha atual → nova senha com
 * regras ao vivo → sucesso. Reaproveita `changeOwnPassword` e toda a árvore
 * de erro da PP-45/PP-203 (`classifyPasswordChangeError`) — só a navegação
 * entre passos é nova; o comportamento de sessão não muda.
 *
 * `onDone` fecha o wizard (volta o card "Senha" a mostrar o botão "Alterar
 * senha") — chamado ao sair do passo de sucesso.
 */
export function ChangePasswordWizard({ onDone }: { onDone: () => void }) {
  const { changeOwnPassword } = useAuth()
  const [step, setStep] = useState<Step>('current')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [currentError, setCurrentError] = useState<string | null>(null)
  const [newError, setNewError] = useState<string | null>(null)

  const firstFieldRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    firstFieldRef.current?.focus()
  }, [step])

  const change = usePasswordMutation(changeOwnPassword, {
    onSuccess: () => {
      notify.success('Senha alterada')
      setStep('success')
      setCurrentPassword('')
      setNewPassword('')
      setConfirmPassword('')
    },
    onError: (error) => {
      const failure = classifyPasswordChangeError(error)
      switch (failure.kind) {
        case 'field':
          setNewError(failure.message)
          break
        case 'currentInvalid':
          setCurrentError(PASSWORD_MESSAGES.currentInvalid)
          setStep('current')
          break
        case 'alreadyChanged':
          // O provider já encerrou a sessão e deixou o aviso no login.
          break
        case 'sessionEnded':
          if (!(error instanceof SessionEndedError)) {
            notify.error('Alterar senha', 'Não foi possível confirmar sua sessão. Tente de novo.')
          }
          break
        default:
          notify.error(
            'Alterar senha',
            'Não foi possível alterar a senha. Tente novamente em instantes.',
          )
      }
    },
  })

  const handleContinue = () => {
    if (!currentPassword) {
      setCurrentError(PASSWORD_MESSAGES.currentRequired)
      return
    }
    setCurrentError(null)
    setStep('new')
  }

  const handleSubmitNew = () => {
    const localError = validateNewPassword({
      newPassword,
      confirmPassword,
      isSameAsCurrent: (password) => password === currentPassword,
    })
    if (localError) {
      setNewError(localError)
      return
    }
    setNewError(null)
    change.submit({ currentPassword, newPassword, confirmPassword })
  }

  const handleRestart = () => {
    setStep('current')
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setCurrentError(null)
    setNewError(null)
    onDone()
  }

  if (step === 'success') {
    return (
      <div className="flex flex-col items-center text-center gap-4 py-6">
        <div className="w-16 h-16 rounded-full bg-green-100 text-green-600 flex items-center justify-center">
          <CheckCircle2 size={32} aria-hidden="true" />
        </div>
        <div>
          <h3 className="text-xl font-semibold text-text-base">Senha alterada</h3>
          <p className="text-text-muted font-medium mt-2 max-w-sm">
            Esta sessão continua normalmente. As outras sessões abertas com a senha anterior foram
            encerradas.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRestart}
          className="mt-2 cursor-pointer rounded-2xl bg-primary px-6 py-3 text-sm font-semibold text-white hover:bg-primary-hover transition-colors"
        >
          Voltar para Segurança
        </button>
      </div>
    )
  }

  if (step === 'new') {
    return (
      <div className="flex flex-col gap-5">
        <PasswordRulesChecklist
          newPassword={newPassword}
          confirmPassword={confirmPassword}
          currentPassword={currentPassword}
        />
        <PasswordField
          id="wizard-new"
          label="Nova senha"
          value={newPassword}
          onChange={setNewPassword}
          disabled={change.isPending}
          autoComplete="new-password"
          inputRef={firstFieldRef}
        />
        <PasswordField
          id="wizard-confirm"
          label="Confirmar nova senha"
          value={confirmPassword}
          onChange={setConfirmPassword}
          disabled={change.isPending}
          autoComplete="new-password"
        />
        <FormError message={newError} />
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => setStep('current')}
            disabled={change.isPending}
            className="cursor-pointer rounded-2xl border border-border px-6 py-3 text-sm font-semibold text-text-base disabled:opacity-50"
          >
            Voltar
          </button>
          <button
            type="button"
            onClick={handleSubmitNew}
            disabled={change.isPending}
            className="cursor-pointer rounded-2xl bg-primary px-6 py-3 text-sm font-semibold text-white hover:bg-primary-hover transition-colors disabled:opacity-60"
          >
            {change.isPending ? 'Enviando...' : 'Confirmar nova senha'}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <PasswordField
        id="wizard-current"
        label="Senha atual"
        value={currentPassword}
        onChange={setCurrentPassword}
        disabled={false}
        autoComplete="current-password"
        inputRef={firstFieldRef}
      />
      <FormError message={currentError} />
      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleContinue}
          className="cursor-pointer rounded-2xl bg-primary px-6 py-3 text-sm font-semibold text-white hover:bg-primary-hover transition-colors"
        >
          Continuar
        </button>
      </div>
    </div>
  )
}
