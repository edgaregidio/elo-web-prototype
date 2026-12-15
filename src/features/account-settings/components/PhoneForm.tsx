import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { notify } from '../../../components/@core/CustomToast'
import { Dialog } from '../../../components/common/Dialog'
import { FormError } from '../../auth/components/form'
import { normalizeError } from '../../../lib/errors'
import {
  formatPhoneDisplay,
  fromE164ToDisplay,
  phoneValidationMessage,
  toE164,
} from '../../../lib/phone'
import { useAuth } from '../../auth/context/use-auth'
import { updateMeApi } from '../../auth/api/auth-api'

const inputClass =
  'w-full rounded-2xl border border-border bg-page px-4 py-3 text-text-base font-semibold outline-none focus:border-primary'

/**
 * PP-747 — "Telefone de contato" em `/conta`. Só celular brasileiro com DDD;
 * vai à API em E.164. Campo vazio com telefone salvo é remoção explícita,
 * depois de confirmar.
 */
export function PhoneForm() {
  const { user, refreshProfile } = useAuth()
  const savedPhone = user?.phone?.trim() || null
  // `null` = campo intocado: mostra o telefone salvo, mesmo que o perfil chegue
  // (ou mude) depois da primeira renderização. Sem isso o campo nascia vazio e
  // "Salvar" abria a confirmação de remover um telefone que o operador nem viu.
  const [draft, setDraft] = useState<string | null>(null)
  const value = draft ?? fromE164ToDisplay(savedPhone)
  const [error, setError] = useState<string | null>(null)
  const [confirmingRemoval, setConfirmingRemoval] = useState(false)

  const save = useMutation({
    mutationFn: (phone: string | null) => updateMeApi({ phone }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (_data, phone) => {
      setError(null)
      setConfirmingRemoval(false)
      await refreshProfile()
      setDraft(null)
      notify.success(phone === null ? 'Telefone removido' : 'Telefone alterado')
    },
    onError: (err) => {
      setConfirmingRemoval(false)
      setError(normalizeError(err).message)
    },
  })

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (save.isPending) return
    const digits = value.replace(/\D/g, '')
    if (digits.length === 0) {
      if (savedPhone) {
        setError(null)
        setConfirmingRemoval(true)
      } else {
        setError('Informe um telefone para salvar.')
      }
      return
    }
    const invalid = phoneValidationMessage(value)
    if (invalid) {
      setError(invalid)
      return
    }
    setError(null)
    const e164 = toE164(value)
    // Nada mudou: não há o que gravar nem avisar.
    if (e164 === savedPhone) return
    save.mutate(e164)
  }

  return (
    <section
      aria-labelledby="account-phone-title"
      className="rounded-3xl border border-border bg-card p-8 shadow-sm"
    >
      <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
        <h2
          id="account-phone-title"
          className="text-lg font-semibold uppercase tracking-tighter text-text-base"
        >
          Telefone de contato
        </h2>
        <label htmlFor="account-phone" className="text-sm font-bold text-text-muted">
          Celular com DDD
        </label>
        <input
          id="account-phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="(11) 98765-4321"
          value={value}
          onChange={(e) => {
            setDraft(formatPhoneDisplay(e.target.value))
            setError(null)
          }}
          aria-invalid={error ? true : undefined}
          className={inputClass}
        />
        <FormError message={error} />
        <button
          type="submit"
          disabled={save.isPending}
          className="self-end cursor-pointer bg-primary hover:bg-primary-hover disabled:opacity-60 text-white px-8 py-3 rounded-2xl font-bold"
        >
          Salvar telefone
        </button>
      </form>
      {confirmingRemoval && (
        <Dialog
          title="Remover telefone?"
          onClose={() => setConfirmingRemoval(false)}
          dismissible={!save.isPending}
          actions={
            <>
              <button
                type="button"
                onClick={() => setConfirmingRemoval(false)}
                disabled={save.isPending}
                className="cursor-pointer rounded-2xl border border-border px-6 py-3 font-bold text-text-base disabled:opacity-60"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => save.mutate(null)}
                disabled={save.isPending}
                className="cursor-pointer rounded-2xl bg-red-600 px-6 py-3 font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                Remover telefone
              </button>
            </>
          }
        >
          O telefone de contato será apagado da sua conta.
        </Dialog>
      )}
    </section>
  )
}
