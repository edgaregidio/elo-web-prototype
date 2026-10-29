import { useState } from 'react'
import { Dialog } from '../../../components/common/Dialog'
import { useLeaveGuard } from '../../../hooks/use-leave-guard'
import { copySecret } from '../../users/copy-secret'
import { TEMPORARY_PASSWORD_TTL_LONG } from '../../users/temporary-password'

interface TemporaryPasswordDialogProps {
  /** O e-mail com que o operador entra. */
  email: string | null
  /** A senha em claro: existe só aqui, em estado local, e nunca é guardada. */
  password: string
  title?: string
  onClose: () => void
}

/**
 * PP-647 — a senha temporária de um operador, mostrada UMA vez. Não fecha por
 * clique fora nem Esc, e "Fechar" só vale depois de copiar (ou de marcar que a
 * senha foi anotada, para quando a área de transferência não está disponível).
 */
export function TemporaryPasswordDialog({
  email,
  password,
  title = 'Senha temporária',
  onClose,
}: TemporaryPasswordDialogProps) {
  const [copied, setCopied] = useState(false)
  const [acknowledged, setAcknowledged] = useState(false)
  const canClose = copied || acknowledged
  useLeaveGuard(!canClose)

  const handleCopy = async () => {
    const ok = await copySecret(password, {
      success: 'Envie a senha ao operador por um canal seguro.',
      failure: 'Selecione e copie a senha manualmente antes de fechar.',
    })
    if (ok) setCopied(true)
  }

  return (
    <Dialog
      title={title}
      dismissible={false}
      onClose={onClose}
      actions={
        <>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="cursor-pointer rounded-2xl border border-border px-6 py-3 font-bold text-text-base"
          >
            Copiar
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={!canClose}
            className="cursor-pointer rounded-2xl bg-primary px-6 py-3 font-bold text-white disabled:opacity-50"
          >
            Fechar
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {email && (
          <p>
            E-mail de acesso: <strong className="break-all text-text-base">{email}</strong>
          </p>
        )}
        <p>
          Senha temporária:
          <span
            data-testid="temporary-password"
            className="mt-1 block select-all break-all rounded-2xl border border-border bg-page px-4 py-3 font-mono text-base font-bold text-text-base"
          >
            {password}
          </span>
        </p>
        <p>
          Válida por {TEMPORARY_PASSWORD_TTL_LONG}. O operador troca a senha ao entrar. Ela aparece
          só agora: copie e envie por um canal seguro.
        </p>
        <label className="flex items-center gap-2 font-bold text-text-base">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(event) => setAcknowledged(event.target.checked)}
            className="accent-primary"
          />
          Anotei a senha em outro lugar
        </label>
      </div>
    </Dialog>
  )
}
