import { useRef, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { PageHeader } from '../../components/@core/PageHeader'
import { notify } from '../../components/@core/CustomToast'
import { PasswordInput } from '../../components/common/PasswordInput'
import { FormError } from '../../features/auth/components/form'
import { emailFieldError } from '../../features/auth/components/email-field-rule'
import { useAuth } from '../../features/auth/context/use-auth'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { PASSWORD_MIN_LENGTH } from '../../features/auth/password-rules'
import { createOperator } from '../../features/team/api/team-api'
import { TemporaryPasswordDialog } from '../../features/team/components/TemporaryPasswordDialog'
import { generateCandidatePassword } from '../../features/users/api/users-api'
import {
  TEMPORARY_PASSWORD_MIN_LENGTH,
  TEMPORARY_PASSWORD_TTL_LONG,
  temporaryPasswordTooShortMessage,
} from '../../features/users/temporary-password'
import { normalizeError } from '../../lib/errors'
import { passwordLength } from '../../lib/password-length'
import { formatPhoneDisplay, phoneValidationMessage, toE164 } from '../../lib/phone'
import { queryKeys } from '../../lib/query/query-keys'

type PasswordMode = 'temporary' | 'defined'

const inputClass =
  'w-full rounded-2xl border border-border bg-page px-4 py-3 text-text-base font-semibold outline-none focus:border-primary'
const labelClass = 'text-sm font-bold text-text-muted'

/** O e-mail como a API compara a credencial: sem as pontas e sem caixa (PP-437). */
const normalizeEmail = (value: string) => value.trim().toLowerCase()

function passwordError(password: string, mode: PasswordMode, minLength: number): string | null {
  if (password === '') return 'Informe a senha.'
  if (/^\s|\s$/.test(password)) return 'A senha não pode começar nem terminar com espaço.'
  const length = passwordLength(password)
  if (mode === 'temporary') {
    return length < minLength ? temporaryPasswordTooShortMessage(minLength) : null
  }
  return length < PASSWORD_MIN_LENGTH
    ? `A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`
    : null
}

/**
 * `/parceiro/equipe/novo` (PP-647): cadastra um operador do estabelecimento,
 * com senha temporária gerada no servidor (editável) ou definida. O e-mail é o
 * login (PP-437), então vai também como `login` enquanto a API o aceitar.
 */
export function EquipeNovo() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const establishmentId = user?.establishmentId ?? user?.establishment?.id ?? null

  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [mode, setMode] = useState<PasswordMode>('temporary')
  const [password, setPassword] = useState('')
  const [passwordVisible, setPasswordVisible] = useState(false)
  const [serverMinLength, setServerMinLength] = useState<number | null>(null)
  const [generating, setGenerating] = useState(false)
  const [touched, setTouched] = useState(false)
  const [submitError, setSubmitError] = useState<string | null>(null)
  const [created, setCreated] = useState<{ id: string; email: string; password: string } | null>(
    null,
  )
  const generatingNow = useRef(false)
  // O modo vigente para a resposta do gerador, que chega depois de um await.
  const modeRef = useRef<PasswordMode>('temporary')

  const minLength = serverMinLength ?? TEMPORARY_PASSWORD_MIN_LENGTH
  const nameError = name.trim() === '' ? 'Informe o nome.' : null
  const emailError = emailFieldError(email)
  const phoneError = phoneValidationMessage(phone)
  const pwdError = passwordError(password, mode, minLength)
  const valid = !nameError && !emailError && !phoneError && !pwdError && Boolean(establishmentId)

  const create = useMutation({
    mutationFn: () => {
      const normalized = normalizeEmail(email)
      const phoneE164 = toE164(phone)
      return createOperator(establishmentId!, {
        name: name.trim(),
        email: normalized,
        login: normalized,
        ...(phoneE164 ? { phone: phoneE164 } : {}),
        password,
        ...(mode === 'temporary' ? { temporaryPassword: true as const } : {}),
      })
    },
    meta: { skipGlobalErrorToast: true },
    onSuccess: (member) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.team.lists() })
      if (mode === 'temporary') {
        // A senha existe em claro só aqui, em estado local, até o modal fechar.
        setCreated({ id: member.id, email: normalizeEmail(email), password })
      } else {
        notify.success('Operador cadastrado')
        navigate(`/parceiro/equipe/${encodeURIComponent(member.id)}`)
      }
      setPassword('')
    },
    onError: (err) => setSubmitError(normalizeError(err).message),
  })

  const handleGenerate = async () => {
    if (generatingNow.current) return
    generatingNow.current = true
    setGenerating(true)
    try {
      const result = await generateCandidatePassword()
      // Trocou para "Definir a senha" durante a geração: a resposta não escreve no campo do outro modo.
      if (modeRef.current !== 'temporary') return
      const candidate: unknown = result?.password
      if (typeof candidate !== 'string' || candidate === '' || candidate.trim() !== candidate) {
        notify.error('Erro ao gerar senha', 'O gerador devolveu uma senha inválida.')
        return
      }
      setPassword(candidate)
      setPasswordVisible(true)
      const length: unknown = result?.minLength
      if (typeof length === 'number' && Number.isInteger(length) && length > 0) {
        setServerMinLength(length)
      }
    } catch (err) {
      notify.error('Erro ao gerar senha', normalizeError(err).message)
    } finally {
      generatingNow.current = false
      setGenerating(false)
    }
  }

  const handleModeChange = (next: PasswordMode) => {
    if (next === mode) return
    modeRef.current = next
    setMode(next)
    setPassword('')
    setPasswordVisible(false)
    setSubmitError(null)
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setTouched(true)
    if (!valid || create.isPending) return
    setSubmitError(null)
    create.mutate()
  }

  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-10">
      <PageHeader
        breadcrumb={[
          { label: 'Início', to: PARTNER_HOME },
          { label: 'Equipe', to: '/parceiro/equipe' },
          { label: 'Novo operador' },
        ]}
        title="Novo operador"
        subtitle="O operador entra com o e-mail informado."
      />
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex max-w-xl flex-col gap-4 rounded-3xl border border-border bg-card p-8 shadow-sm"
      >
        <label htmlFor="op-name" className={labelClass}>
          Nome
        </label>
        <input
          id="op-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
          maxLength={120}
          className={inputClass}
        />
        <FormError message={touched ? nameError : null} />

        <label htmlFor="op-email" className={labelClass}>
          E-mail
        </label>
        <input
          id="op-email"
          type="text"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={255}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass}
        />
        <FormError message={touched ? emailError : null} />

        <label htmlFor="op-phone" className={labelClass}>
          Telefone (opcional)
        </label>
        <input
          id="op-phone"
          type="tel"
          inputMode="tel"
          autoComplete="off"
          placeholder="(11) 98765-4321"
          value={phone}
          onChange={(e) => setPhone(formatPhoneDisplay(e.target.value))}
          className={inputClass}
        />
        <FormError message={phoneError} />

        <fieldset className="flex flex-col gap-2">
          <legend className={labelClass}>Senha</legend>
          <label className="flex items-start gap-2 text-sm font-bold text-text-base">
            <input
              type="radio"
              name="password-mode"
              checked={mode === 'temporary'}
              onChange={() => handleModeChange('temporary')}
              className="mt-1 accent-primary"
            />
            <span>
              Senha temporária
              <span className="block font-medium text-text-muted">
                Gerada pelo sistema. Vale {TEMPORARY_PASSWORD_TTL_LONG} e o operador troca ao
                entrar.
              </span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm font-bold text-text-base">
            <input
              type="radio"
              name="password-mode"
              checked={mode === 'defined'}
              onChange={() => handleModeChange('defined')}
              className="mt-1 accent-primary"
            />
            <span>
              Definir a senha
              <span className="block font-medium text-text-muted">
                Mínimo de {PASSWORD_MIN_LENGTH} caracteres.
              </span>
            </span>
          </label>
        </fieldset>

        <label htmlFor="op-password" className={labelClass}>
          {mode === 'temporary' ? 'Senha temporária' : 'Senha'}
        </label>
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-page px-4 py-1 focus-within:border-primary">
          <PasswordInput
            id="op-password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            visible={passwordVisible}
            onVisibleChange={setPasswordVisible}
            className="w-full bg-transparent py-2 font-semibold text-text-base outline-none"
          />
        </div>
        {mode === 'temporary' && (
          <button
            type="button"
            onClick={() => void handleGenerate()}
            disabled={generating}
            className="cursor-pointer self-start rounded-2xl border border-border px-5 py-2.5 text-sm font-bold text-text-base disabled:opacity-60"
          >
            {generating ? 'Gerando…' : password ? 'Gerar outra senha' : 'Gerar senha'}
          </button>
        )}
        <FormError message={touched || password !== '' ? pwdError : null} />

        <FormError message={submitError} />
        <button
          type="submit"
          disabled={!valid || create.isPending}
          className="cursor-pointer self-end rounded-2xl bg-primary px-8 py-3 font-bold text-white hover:bg-primary-hover disabled:opacity-60"
        >
          {create.isPending ? 'Cadastrando…' : 'Cadastrar operador'}
        </button>
      </form>
      {created && (
        <TemporaryPasswordDialog
          email={created.email}
          password={created.password}
          title="Operador cadastrado"
          onClose={() => navigate(`/parceiro/equipe/${encodeURIComponent(created.id)}`)}
        />
      )}
    </div>
  )
}
