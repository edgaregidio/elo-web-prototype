import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { OWN_PASSWORD_HINT, USER_ACCESS_STATUS_MESSAGES } from '../user-errors'
import { KeyRound, Timer } from 'lucide-react'
import { usePermission } from '../../auth/hooks/use-permission'
import { getUser, issueTemporaryPassword, requirePasswordChange } from '../api/users-api'
import { listAudit, type AuditEntry } from '../../audit/api/audit-api'
import { queryKeys } from '../../../lib/query/query-keys'
import { notify } from '../../../components/@core/CustomToast'
import { ApiError } from '../../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { formatDateTime } from '../../../lib/format'
import { TEMPORARY_PASSWORD_TTL_LONG, TEMPORARY_PASSWORD_TTL_SHORT } from '../temporary-password'
import type { TemporaryPasswordResponse, User } from '../types/user.types'
import { Dialog } from '../../../components/common/Dialog'
import { copySecret } from '../copy-secret'
import { sameUserId } from '../same-user-id'
import { useMountedRef } from '../../../hooks/use-mounted-ref'
import { useLeaveGuard } from '../../../hooks/use-leave-guard'

const PASSWORD_ACTIONS: Record<string, string> = {
  'user.password_change_required': 'Troca de senha exigida',
  'user.temporary_password_issued': 'Senha temporária gerada',
  'user.password_changed': 'Senha alterada pelo usuário',
  // Redefinição pelo link do e-mail (PP-40).
  'user.password_reset_requested': 'Redefinição por e-mail solicitada',
  'user.password_reset_completed': 'Senha redefinida por e-mail',
  // Senha digitada por um administrador (PATCH /users/{id} ou CLI de emergência).
  'user.password_set_by_admin': 'Senha definida por administrador',
}

/** Rótulo de uma ação da trilha; uma ação nova no servidor não some da lista. */
const actionLabel = (action: string) =>
  // `hasOwn`: "constructor" e afins não podem casar com o protótipo.
  Object.hasOwn(PASSWORD_ACTIONS, action) ? PASSWORD_ACTIONS[action] : 'Ação de senha'

const TRAIL_SIZE = 5

/**
 * As últimas `TRAIL_SIZE` ações de senha do usuário, numa chamada só: o
 * `GET /audit` filtra por `action` no servidor (multi), então não há
 * paginação, mesclagem nem teto no cliente.
 */
async function fetchPasswordTrail(userId: string): Promise<AuditEntry[]> {
  const { items } = await listAudit({
    entity: 'User',
    entityId: userId,
    actions: Object.keys(PASSWORD_ACTIONS),
    limit: TRAIL_SIZE,
  })
  // O filtro é do servidor (o voucher-api com `action` no GET /audit sobe
  // antes desta tela).
  return items
}

/**
 * Mensagem transitória do 409 que a API de ANTES da PP-241
 * (`pagana-catalog-apps#399`, ainda não mergeado) manda ao "Exigir" com uma
 * temporária em aberto. Sem esta entrada, `describeApiError` cai no
 * fallback genérico se este PR subir antes do #399 — remover só depois do
 * #399 estar em produção.
 */
function temporaryPendingMessage(active: boolean | undefined): string {
  const base = 'Esta conta tem uma senha temporária pendente'
  if (active === undefined) {
    return `${base}: gere uma nova senha temporária; se a conta estiver inativa, ative-a primeiro.`
  }
  return active
    ? `${base}: para trocá-la, gere uma nova senha temporária.`
    : `${base} e está inativa: ative a conta e gere uma nova senha temporária.`
}

const ERRORS = {
  byCode: {
    ...COMMON_API_ERROR_MESSAGES,
    USER_INACTIVE: 'Ative a conta antes de gerar uma senha temporária.',
    // Transitório (ver `temporaryPendingMessage`): a API de antes do #399
    // ainda pode mandar este código enquanto os dois não estiverem no ar.
    TEMPORARY_PASSWORD_PENDING: temporaryPendingMessage(undefined),
    CANNOT_RESET_OWN_PASSWORD: OWN_PASSWORD_HINT,
  },
  byStatus: USER_ACCESS_STATUS_MESSAGES,
  fallback: 'Não foi possível concluir a ação de senha.',
}

/** Maior atraso que `setTimeout` aceita (2^31 - 1 ms, ~24,8 dias). */
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * A senha temporária já venceu? (PP-243) O servidor manda o restante em
 * segundos NO MOMENTO da resposta (`temporaryPasswordExpiresInSeconds`); esta
 * tela ancora um prazo local a partir do instante em que ESSE valor chegou
 * (`receivedAt`, o `dataUpdatedAt` da query) e cronometra a partir dali —
 * nunca compara relógios, e nunca reancora num `Date.now()` lido depois
 * (remontar com o mesmo valor em cache não pode reiniciar a contagem).
 * Mesmo mecanismo de antes (a PP-243 substitui o offset do servidor por este
 * número), timer e tudo:
 * - um `setTimeout` até o prazo (reagendado se disparar antes, ou se o prazo
 *   passar do teto do `setTimeout`);
 * - `visibilitychange`/`focus`: um timer longo não dispara com a máquina
 *   dormindo nem é pontual em aba de segundo plano — ao voltar, reavalia.
 *
 * Sem o terceiro estado "desconhecida" de antes: a resposta já chega
 * resolvida, nunca há uma janela em que a tela tem a validade mas não sabe
 * se ela já passou.
 *
 * `Date.now()` só aparece dentro de `compute`, que só roda por
 * `useSyncExternalStore` (`get`/`subscribe`) — a leitura de uma fonte externa
 * mutável é exatamente para o que esse hook existe; não é o corpo puro do
 * `useMemo` decidindo o valor.
 */
function useExpiry(
  expiresInSeconds: number | null | undefined,
  receivedAt: number,
): 'none' | 'valid' | 'expired' {
  // Número não-finito (NaN, Infinity): sem isto o timer viraria NaN (0 ms) e
  // dispararia sem parar.
  const seconds =
    expiresInSeconds != null && Number.isFinite(expiresInSeconds) ? expiresInSeconds : null
  const store = useMemo(() => {
    if (seconds === null) return { get: () => false, subscribe: () => () => {} }
    const deadline = receivedAt + seconds * 1000
    // Objeto mutável (e não `let`): o valor guardado muda fora do render.
    const cache: { value: boolean | null } = { value: null }
    const compute = () => Date.now() >= deadline
    const get = () => (cache.value ??= compute())
    const subscribe = (onChange: () => void) => {
      let timer: ReturnType<typeof setTimeout> | undefined
      const refresh = () => {
        const next = compute()
        if (next !== cache.value) {
          cache.value = next
          onChange()
        }
        clearTimeout(timer)
        if (next) return stop()
        const remaining = deadline - Date.now()
        timer = setTimeout(refresh, Math.min(remaining, MAX_TIMEOUT_MS))
      }
      const wake = () => {
        if (document.visibilityState !== 'hidden') refresh()
      }
      function stop() {
        clearTimeout(timer)
        document.removeEventListener('visibilitychange', wake)
        window.removeEventListener('focus', wake)
      }
      refresh()
      // Já vencida: nada mais a vigiar.
      if (cache.value) return () => {}
      document.addEventListener('visibilitychange', wake)
      window.addEventListener('focus', wake)
      return stop
    }
    return { get, subscribe }
  }, [seconds, receivedAt])
  const past = useSyncExternalStore(store.subscribe, store.get, store.get)
  if (seconds === null) return 'none'
  return past ? 'expired' : 'valid'
}

const CHANGE_ALREADY_REQUIRED_HINT = 'A troca já está exigida'
const PAGANA_ONLY_HINT = 'Só um operador Pagana administra a senha desta conta'

type DialogState =
  'confirmReset' | 'confirmTemporary' | { result: TemporaryPasswordResponse } | null

const buttonBase =
  'flex cursor-pointer items-center gap-2 rounded-2xl px-5 py-3 text-sm font-bold transition-all disabled:cursor-not-allowed disabled:opacity-50'

/**
 * Bloco "Senha e acesso" da página de um usuário (PP-46). O administrador
 * nunca vê nem define a senha de ninguém: ou exige a troca, ou gera uma
 * temporária que aparece UMA vez — só no estado deste componente.
 */
export function UserPasswordActions({
  user,
  temporaryPasswordReceivedAt,
}: {
  user: User
  /**
   * Quando `user.temporaryPasswordExpiresInSeconds` chegou do servidor — o
   * `dataUpdatedAt` da consulta do usuário na página chamadora (PP-243).
   * Sem isto, `useExpiry` ancoraria no instante em que ESTE componente
   * monta: reabrir a mesma página com a MESMA resposta em cache (sem
   * refetch) reiniciaria a contagem do zero. Opcional só para não quebrar
   * quem monta este componente isolado (teste) — toda página de produção
   * deve passar o valor real.
   */
  temporaryPasswordReceivedAt?: number
}) {
  const { user: currentUser, hasPermission, isPagana } = usePermission()
  const queryClient = useQueryClient()
  const [dialog, setDialog] = useState<DialogState>(null)
  const [mountedAt] = useState(() => Date.now())
  const expiry = useExpiry(
    user.temporaryPasswordExpiresInSeconds,
    temporaryPasswordReceivedAt ?? mountedAt,
  )
  const heading = useRef<HTMLHeadingElement>(null)
  const temporaryButton = useRef<HTMLButtonElement>(null)
  const resetButton = useRef<HTMLButtonElement>(null)
  const canViewAudit = hasPermission('canViewAudit')
  const isSelf = sameUserId(currentUser?.id, user.id)

  const trail = useQuery({
    queryKey: queryKeys.audit.passwordTrail(user.id),
    queryFn: () => fetchPasswordTrail(user.id),
    enabled: canViewAudit && !isSelf && hasPermission('canManageUsers'),
    // Não refaz a cada foco da janela. As ações de
    // senha desta tela invalidam a chave e a recarregam na hora.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  })

  const passwordEntries = trail.data ?? []
  const authorOf = useActorNames(passwordEntries, user)

  const revalidate = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(user.id) })
    void queryClient.invalidateQueries({ queryKey: queryKeys.audit.forEntity('User', user.id) })
  }

  const handleError = (err: unknown, action: 'reset' | 'temporary') => {
    setDialog(null)
    // Rede/timeout ou 5xx: a requisição pode ter sido aplicada no servidor e
    // a resposta, perdida. O estado real é desconhecido — revalida e, no
    // "Gerar", avisa que a senha anterior pode já não valer.
    const outcomeUnknown = !(err instanceof ApiError) || err.isNetworkError || err.isServerError
    if (outcomeUnknown) {
      revalidate()
      if (action === 'temporary') {
        notify.error(
          'Senha e acesso',
          `${describeApiError(err, ERRORS)} A senha anterior pode já ter sido invalidada: confira o estado da conta antes de gerar outra.`,
        )
        return
      }
    } else if (err.status === 409 || err.status === 404) {
      // 404 diz que o cache está desatualizado (conta removida por outro
      // admin). No "Gerar", 409 é USER_INACTIVE (cache com a conta ainda
      // ativa). No "Exigir", a API (PP-241, pagana-catalog-apps#399) não
      // documenta mais 409 nenhum — chegando um, é inesperado; revalida por
      // precaução, não porque algum 409 seja esperado nesse caminho.
      revalidate()
    }
    notify.error('Senha e acesso', describeApiError(err, ERRORS))
  }

  // Trava síncrona contra clique duplo no "Confirmar" (o `isPending` só chega
  // no render seguinte), como a do "Gerar".
  const requiringNow = useRef(false)
  const reset = useMutation({
    mutationFn: () => requirePasswordChange(user.id),
    onSettled: () => {
      requiringNow.current = false
    },
    onSuccess: () => {
      setDialog(null)
      notify.success('Troca de senha exigida')
      // A marca entra no cache na hora (o "Exigir" fica desabilitado sem
      // esperar o refetch).
      queryClient.setQueryData<User>(queryKeys.users.detail(user.id), (previous) =>
        previous ? { ...previous, mustChangePassword: true } : previous,
      )
      revalidate()
    },
    onError: (err) => handleError(err, 'reset'),
    // `handleError` já mostra todo erro desta ação: sem isto, o toast global
    // do `MutationCache` repetiria a recusa por cima.
    meta: { skipGlobalErrorToast: true },
  })

  // "Gerar" fora do React Query: a senha em claro nunca passa pela mutation
  // cache — vai direto da resposta para o estado do modal. A checagem de
  // montagem cobre a página que saiu com a geração em voo.
  const mounted = useMountedRef()
  const [issuing, setIssuing] = useState(false)
  // Trava síncrona: o `issuing` só chega no render seguinte.
  const issuingNow = useRef(false)

  async function issueTemporary() {
    if (issuingNow.current) return
    issuingNow.current = true
    setIssuing(true)
    try {
      const result = await issueTemporaryPassword(user.id)
      if (!mounted.current) {
        // A página saiu com o "Gerar" em voo: a senha antiga já foi trocada e
        // a nova não tem onde aparecer (e não vai para lugar nenhum).
        revalidate()
        notify.warning(
          'Senha temporária não exibida',
          'Uma senha temporária foi gerada depois que você saiu da página e não pôde ser mostrada. A senha anterior não vale mais. Gere outra.',
        )
        return
      }
      // Só a VALIDADE vai para o cache; a senha fica no estado do modal.
      // (Forma não-funcional: um updater de função nunca deve carregar a
      // senha em closure, nem que seja de passagem.)
      const detailKey = queryKeys.users.detail(user.id)
      const previous = queryClient.getQueryData<User>(detailKey)
      if (previous) {
        queryClient.setQueryData<User>(detailKey, {
          ...previous,
          mustChangePassword: true,
          temporaryPasswordExpiresAt: result.expiresAt,
          temporaryPasswordExpiresInSeconds: result.expiresInSeconds,
        })
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.audit.forEntity('User', user.id) })
      setDialog({ result })
    } catch (err) {
      if (mounted.current) handleError(err, 'temporary')
      else if (!(err instanceof ApiError) || err.isNetworkError || err.isServerError) {
        // Saiu da página com o "Gerar" em voo e o resultado é incerto: o aviso
        // sai mesmo assim, como no caminho de sucesso.
        notify.warning(
          'Senha temporária incerta',
          'A senha temporária pode ter sido gerada e a anterior invalidada; confira o usuário.',
        )
      }
    } finally {
      issuingNow.current = false
      if (mounted.current) setIssuing(false)
    }
  }

  // Fechar/recarregar a aba, Voltar ou navegar pelo menu com o "Gerar" em
  // voo ou com a senha na tela perde a senha nova (a antiga já não vale),
  // e os dois casos pedem confirmação (PP-244, dentro do próprio hook);
  // perdida a senha, o remédio é gerar outra.
  const showingSecret = typeof dialog === 'object' && dialog !== null
  useLeaveGuard(issuing || showingSecret)

  const expiresAt = user.temporaryPasswordExpiresAt
  // A API recusa (403) as duas ações sobre uma conta Pagana vindas de quem
  // não é Pagana: nem oferece o botão.
  const paganaOnly = Boolean(user.pagana) && !isPagana
  const temporaryDisabled = paganaOnly || !user.active
  // Já marcada (com ou sem senha temporária em aberto), marcar de novo não
  // muda nada (204 sem efeito, PP-241) — desabilitado só pra não convidar um
  // clique que não faz nada, não porque a API recusaria. `Boolean(expiresAt)`
  // é defensivo: a API nunca manda essa combinação (#399 documenta
  // `temporaryPasswordExpiresAt` como "never non-null without
  // mustChangePassword"), mas um cache desatualizado poderia — sem isto, um
  // clique nesse estado anômalo pareceria sucesso (204 sem efeito) com o
  // diálogo prometendo encerrar sessões que não serão encerradas.
  const resetDisabled = paganaOnly || Boolean(expiresAt) || Boolean(user.mustChangePassword)

  // Um botão que fica desabilitado com o foco nele (ex.: 409 seguido do
  // refetch que traz a conta inativa ou já marcada pra troca) jogaria o
  // foco no `body`: leva-o ao título do bloco antes de o navegador fazer isso.
  useLayoutEffect(() => {
    const active = document.activeElement
    if (
      (temporaryDisabled && active === temporaryButton.current) ||
      (resetDisabled && active === resetButton.current)
    ) {
      heading.current?.focus()
    }
  }, [temporaryDisabled, resetDisabled])

  if (!hasPermission('canManageUsers')) return null

  if (isSelf) {
    return (
      <section className="rounded-3xl border border-border bg-card p-8 shadow-sm">
        <h2 className="text-lg font-semibold uppercase tracking-tighter text-text-base">
          Senha e acesso
        </h2>
        <p className="mt-1 text-sm font-medium text-text-muted">
          {OWN_PASSWORD_HINT}{' '}
          <Link to="/meu-painel/seguranca" className="font-bold text-primary hover:underline">
            Abrir Segurança
          </Link>
        </p>
      </section>
    )
  }

  const paganaHint = paganaOnly ? PAGANA_ONLY_HINT : undefined
  // `expiresAt` ilegível (defensivo: vem desacoplado de `expiry` desde a
  // PP-243, que passou a cronometrar por `temporaryPasswordExpiresInSeconds`)
  // nunca chega a `formatDateTime` — sem isto o selo mostraria "Invalid Date".
  const expiresAtReadable = Boolean(expiresAt) && Number.isFinite(new Date(expiresAt!).getTime())
  const temporaryBadge = !expiresAt
    ? null
    : !expiresAtReadable
      ? 'Senha temporária com validade desconhecida'
      : expiry === 'none'
        ? `Senha temporária com validade até ${formatDateTime(expiresAt)}`
        : expiry === 'valid'
          ? `Senha temporária válida até ${formatDateTime(expiresAt)}`
          : 'Senha temporária expirada'

  return (
    <section className="rounded-3xl border border-border bg-card p-8 shadow-sm">
      <h2
        ref={heading}
        tabIndex={-1}
        className="text-lg font-semibold uppercase tracking-tighter text-text-base outline-none"
      >
        Senha e acesso
      </h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {user.mustChangePassword && (
          <span className="rounded-lg bg-amber-500/10 px-3 py-1 text-[10px] font-semibold uppercase text-amber-600">
            Troca de senha pendente
          </span>
        )}
        {temporaryBadge && (
          <span className="rounded-lg bg-primary/10 px-3 py-1 text-[10px] font-semibold uppercase text-primary">
            {temporaryBadge}
          </span>
        )}
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          type="button"
          ref={resetButton}
          onClick={() => setDialog('confirmReset')}
          disabled={resetDisabled}
          title={
            paganaHint ??
            (user.mustChangePassword || expiresAt ? CHANGE_ALREADY_REQUIRED_HINT : undefined)
          }
          className={`${buttonBase} bg-primary text-white hover:bg-primary-hover`}
        >
          <KeyRound size={16} /> Exigir nova senha no próximo login
        </button>
        <button
          type="button"
          ref={temporaryButton}
          onClick={() => setDialog('confirmTemporary')}
          disabled={temporaryDisabled}
          title={paganaHint ?? (user.active ? undefined : 'Ative a conta primeiro')}
          className={`${buttonBase} border border-border text-text-base hover:bg-border/40`}
        >
          <Timer size={16} /> Gerar senha temporária ({TEMPORARY_PASSWORD_TTL_SHORT})
        </button>
      </div>

      {expiry === 'expired' && !paganaOnly && (
        // A temporária venceu: a conta fica sem acesso (TEMPORARY_PASSWORD_EXPIRED
        // no login) até alguém gerar outra — #399 mantém este remédio mesmo com
        // `mustChangePassword` já true, então o "Exigir" desabilitado (achado #2)
        // não pode ser a única orientação visível.
        <p className="mt-3 text-xs font-medium text-text-muted">
          A senha temporária venceu: gere uma nova (ative a conta antes, se estiver inativa).
        </p>
      )}

      {canViewAudit && trail.isError && (
        <p className="mt-6 text-xs font-medium text-text-muted">
          Não foi possível carregar o histórico de senha.
        </p>
      )}
      {canViewAudit && passwordEntries.length > 0 && (
        <ul className="mt-6 space-y-2 text-sm">
          {passwordEntries.map((entry) => (
            <AuditRow key={entry.id} entry={entry} who={authorLabel(entry, authorOf)} />
          ))}
        </ul>
      )}

      {dialog === 'confirmReset' && (
        <Dialog
          title="Exigir nova senha"
          returnFocusFallback={heading}
          dismissible={!reset.isPending}
          onClose={() => setDialog(null)}
          actions={
            <>
              <button
                type="button"
                className={`${buttonBase} border border-border`}
                disabled={reset.isPending}
                onClick={() => setDialog(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={`${buttonBase} bg-primary text-white`}
                disabled={reset.isPending}
                onClick={() => {
                  if (requiringNow.current) return
                  requiringNow.current = true
                  reset.mutate()
                }}
              >
                Confirmar
              </button>
            </>
          }
        >
          O usuário continuará entrando com a senha atual e será obrigado a criar uma nova. As
          sessões abertas dele serão encerradas.
        </Dialog>
      )}

      {dialog === 'confirmTemporary' && (
        <Dialog
          title="Gerar senha temporária"
          returnFocusFallback={heading}
          dismissible={!issuing}
          onClose={() => setDialog(null)}
          actions={
            <>
              <button
                type="button"
                className={`${buttonBase} border border-border`}
                disabled={issuing}
                onClick={() => setDialog(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={`${buttonBase} bg-primary text-white`}
                disabled={issuing}
                onClick={() => void issueTemporary()}
              >
                Gerar
              </button>
            </>
          }
        >
          A senha atual deixa de funcionar agora. A nova vale por {TEMPORARY_PASSWORD_TTL_LONG}, e
          no primeiro login o usuário terá de criar a própria.
        </Dialog>
      )}

      {showingSecret && (
        <Dialog
          title="Senha temporária gerada"
          returnFocusFallback={heading}
          dismissible={false}
          onClose={() => setDialog(null)}
          actions={
            <>
              <button
                type="button"
                className={`${buttonBase} border border-border`}
                onClick={() =>
                  void copySecret(dialog.result.temporaryPassword, {
                    success: 'A senha temporária foi copiada para a área de transferência.',
                    failure: 'Não foi possível copiar a senha. Copie manualmente antes de fechar.',
                  })
                }
              >
                Copiar
              </button>
              <button
                type="button"
                className={`${buttonBase} bg-primary text-white`}
                onClick={() => {
                  setDialog(null)
                }}
              >
                Fechar
              </button>
            </>
          }
        >
          <p>
            Senha temporária gerada. Ela vale até {formatDateTime(dialog.result.expiresAt)} e só
            aparece agora — copie e entregue ao usuário.
          </p>
          <p className="my-4 select-all rounded-xl bg-border/40 p-4 text-center font-mono text-lg tracking-wider text-text-base">
            {dialog.result.temporaryPassword}
          </p>
          <p className="font-bold">Esta senha não será mostrada de novo.</p>
        </Dialog>
      )}
    </section>
  )
}

/** Autor de uma entrada sem `actorUserId`: ação do próprio sistema. */
const SYSTEM_AUTHOR = 'Sistema'
/** Senha definida pela CLI de emergência (`author: 'break_glass'`, sem ator). */
const BREAK_GLASS_AUTHOR = 'Recuperação de emergência'
/** Pedido de redefinição sem ator: veio da tela pública de recuperação. */
const RECOVERY_SCREEN_AUTHOR = 'Pedido pela tela de recuperação'
/** Redefinição concluída sem ator: o próprio usuário, pelo link do e-mail. */
const RESET_LINK_AUTHOR = 'Pelo link de redefinição'

function authorLabel(entry: AuditEntry, authorOf: (actorUserId: string | null) => string): string {
  if (entry.action === 'user.password_reset_requested' && entry.actorUserId === null) {
    return RECOVERY_SCREEN_AUTHOR
  }
  if (entry.action === 'user.password_reset_completed' && entry.actorUserId === null) {
    return RESET_LINK_AUTHOR
  }
  if (
    entry.action === 'user.password_set_by_admin' &&
    (entry.payload?.author === 'break_glass' || entry.actorUserId === null)
  ) {
    return BREAK_GLASS_AUTHOR
  }
  return authorOf(entry.actorUserId)
}
/** Autor cujo `GET /users/{id}` deu 403/404: removido ou fora do escopo. */
const OUT_OF_SCOPE_AUTHOR = 'Outro administrador'
/** Autor cuja leitura falhou por outro motivo (rede, 5xx). */
const UNKNOWN_AUTHOR = 'Usuário desconhecido'
/** Autor ainda carregando. */
const PENDING_AUTHOR = '…'

/**
 * Resolve UMA vez os autores distintos das entradas exibidas (em vez de uma
 * consulta por linha). O usuário-alvo — autor de `user.password_changed` —
 * vem da prop, sem requisição. Cada autor fica em `users.label(id)`, só o
 * rótulo: nunca semeia `users.detail`, a base do PATCH da página de edição.
 * Devolve o rótulo de cada `actorUserId`: nome, "Sistema" (null), um marcador
 * neutro enquanto carrega, "Outro administrador" (403/404) ou "Usuário
 * desconhecido" se a leitura falhou —
 * nunca um "Administrador" inventado.
 */
function useActorNames(
  entries: AuditEntry[],
  target: User,
): (actorUserId: string | null) => string {
  const actorIds = [
    ...new Set(
      entries
        .map((entry) => entry.actorUserId)
        .filter((id): id is string => Boolean(id) && id !== target.id),
    ),
  ]
  const results = useQueries({
    queries: actorIds.map((id) => ({
      queryKey: queryKeys.users.label(id),
      queryFn: async () => {
        const actor = await getUser(id)
        // Nome vazio ("") cai para o e-mail (PP-250: a identidade) e, numa
        // conta legada sem e-mail, para o login: nunca um rótulo em branco.
        return actor.name || actor.email || actor.login
      },
      retry: false,
      // Nome de autor quase não muda: não refaz a cada foco nem a cada visita.
      staleTime: 30 * 60_000,
      refetchOnWindowFocus: false,
    })),
  })
  const labels = new Map<string, string>()
  labels.set(target.id, target.name || target.email || target.login)
  actorIds.forEach((id, index) => {
    const result = results[index]
    if (result?.data !== undefined) labels.set(id, result.data)
    else if (result?.isError) {
      const outOfScope =
        result.error instanceof ApiError &&
        (result.error.status === 403 || result.error.status === 404)
      labels.set(id, outOfScope ? OUT_OF_SCOPE_AUTHOR : UNKNOWN_AUTHOR)
    }
  })
  return (actorUserId) =>
    actorUserId === null ? SYSTEM_AUTHOR : (labels.get(actorUserId) ?? PENDING_AUTHOR)
}

function AuditRow({ entry, who }: { entry: AuditEntry; who: string }) {
  return (
    <li className="flex justify-between gap-4 text-text-muted">
      <span className="font-bold text-text-base">{actionLabel(entry.action)}</span>
      <span>
        {formatDateTime(entry.occurredAt)} · {who}
      </span>
    </li>
  )
}
