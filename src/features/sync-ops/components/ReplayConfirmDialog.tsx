import { useId, useState } from 'react'
import { Dialog } from '../../../components/common/Dialog'
import type { ReplayContext } from '../types/sync-ops.types'

interface ReplayConfirmDialogProps {
  context: ReplayContext
  count: number
  resourceLabel: string
  isGift: boolean
  isPending: boolean
  /** A frase segura do erro do POST (`replayErrorMessage`), se houver. */
  errorMessage: string | null
  /**
   * O POST falhou sem recusa segura (o gav-tse pode ter aceito): confirmar de
   * novo abriria um segundo job. O botão fica travado até o diálogo fechar.
   */
  locked: boolean
  onConfirm: () => void
  onClose: () => void
}

function FlagState({ name, on }: { name: string; on: boolean }) {
  return (
    <span
      data-testid={`flag-${name}`}
      className={on ? 'font-semibold text-red-600' : 'font-semibold text-text-base'}
    >
      {on ? 'LIGADO' : 'DESLIGADO'}
    </span>
  )
}

/**
 * A confirmação do reenvio (R2.10). Mostra o raio de impacto (N registros de
 * qual recurso), que é irreversível, o estado REAL do e-mail neste ambiente e
 * que linha fora do escopo não entra — e só confirma com o operador digitando
 * N. O erro do POST aparece AQUI (tratamento local, sem toast).
 */
export function ReplayConfirmDialog({
  context,
  count,
  resourceLabel,
  isGift,
  isPending,
  errorMessage,
  locked,
  onConfirm,
  onClose,
}: ReplayConfirmDialogProps) {
  const id = useId()
  const [typed, setTyped] = useState('')
  const matches = typed.trim() === String(count)
  const { voucherIssuedEmail, voucherCancelledEmail } = context.emailFlags
  const targets = context.issuedEmailTargets

  return (
    <Dialog
      title="Confirmar reenvio do TSE"
      onClose={onClose}
      dismissible={!isPending}
      actions={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="rounded-2xl border border-border px-5 py-3 text-sm font-bold text-text-base disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!matches || isPending || locked}
            className="rounded-2xl bg-red-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            {isPending ? 'Enviando…' : 'Confirmar reenvio'}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-base text-text-base">
          Você vai reenviar <strong>{count}</strong> {count === 1 ? 'registro' : 'registros'} de{' '}
          <strong>{resourceLabel}</strong> do TSE ao Elo.
        </p>

        <p>
          <strong className="text-text-base">Irreversível:</strong> depois de aceito, o reenvio roda
          até o fim no gav-tse — não há cancelamento.
        </p>

        <div
          className={
            isGift
              ? 'rounded-2xl border border-red-300 bg-red-50 p-4 text-red-800'
              : 'rounded-2xl border border-border p-4'
          }
        >
          <p>
            <strong>E-mail.</strong> Registro que não mudou não gera nada. Mas um brinde que{' '}
            <strong>entra no escopo agora</strong> vira voucher de verdade e pode mandar e-mail real
            ao beneficiário.
          </p>
          <ul className="mt-2 list-disc pl-5">
            <li>
              E-mail de voucher emitido (<code>voucherIssuedEmail</code>):{' '}
              <FlagState name="voucherIssuedEmail" on={voucherIssuedEmail} />
            </li>
            <li>
              E-mail de voucher cancelado (<code>voucherCancelledEmail</code>):{' '}
              <FlagState name="voucherCancelledEmail" on={voucherCancelledEmail} />
            </li>
          </ul>
          <div className="mt-2" data-testid="replay-email-targets">
            Empresas e unidades que a política deixa no escopo e que mandam e-mail na emissão (o
            filtro global de sincronização pode excluir algumas — aí o reenvio não as alcança):{' '}
            {targets.length === 0 ? (
              <strong>nenhuma</strong>
            ) : (
              <ul className="list-disc pl-5">
                {targets.map((t) => (
                  <li key={`${t.kind}-${t.id}`}>
                    {t.kind === 'COMPANY'
                      ? t.exceptUnits?.length
                        ? `${t.name} (exceto ${t.exceptUnits.join(', ')})`
                        : t.name
                      : `${t.name} (${t.companyName})`}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <p>
          Registro que hoje está fora do escopo ou do filtro de sincronização é reemitido pelo
          gav-tse mas <strong>não é ingerido</strong> pelo Elo.
        </p>

        <label className="flex flex-col gap-1" htmlFor={`${id}-typed`}>
          <span className="text-text-base">
            Digite <strong>{count}</strong> para confirmar
          </span>
          <input
            id={`${id}-typed`}
            aria-label={`Digite ${count} para confirmar`}
            inputMode="numeric"
            autoComplete="off"
            value={typed}
            disabled={isPending || locked}
            onChange={(e) => setTyped(e.target.value)}
            className="rounded-2xl border border-border bg-card px-4 py-3 text-sm font-bold text-text-base"
          />
        </label>

        {errorMessage && (
          <p role="alert" className="rounded-2xl bg-red-50 p-3 text-sm font-bold text-red-700">
            {errorMessage}
          </p>
        )}
      </div>
    </Dialog>
  )
}
