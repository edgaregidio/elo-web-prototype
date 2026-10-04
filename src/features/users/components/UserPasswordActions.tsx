import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import { OWN_PASSWORD_HINT, USER_ACCESS_STATUS_MESSAGES } from '../user-errors'
import { KeyRound, Timer } from 'lucide-react'
import { usePermission } from '../../auth/hooks/use-permission'
import { getUser, issueTemporaryPassword, requirePasswordChange } from '../api/users-api'
import { listAudit, type AuditEntry } from '../../audit/api/audit-api'
import { queryKeys } from '../../../lib/query/query-keys'
import { notify } from '../../../components/@core/CustomToast'
import { ApiError } from '../../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { useServerClockOffset } from '../../../lib/api/server-clock'
import { formatDateTime } from '../../../lib/format'
import { TEMPORARY_PASSWORD_TTL_LONG, TEMPORARY_PASSWORD_TTL_SHORT } from '../temporary-password'
import type { TemporaryPasswordResponse, User } from '../types/user.types'
import { Dialog } from '../../../components/common/Dialog'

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
 * A conta tem senha temporária pendente: o caminho é gerar outra. `active`
 * desconhecido (ex.: o 409, que diz que o cache está velho) cobre os dois casos.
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
    // Neutra: o `active` em cache pode estar velho (o 409 diz justamente que
    // a conta mudou), então a mensagem cobre os dois casos.
    TEMPORARY_PASSWORD_PENDING: temporaryPendingMessage(undefined),
    CANNOT_RESET_OWN_PASSWORD: OWN_PASSWORD_HINT,
  },
  byStatus: USER_ACCESS_STATUS_MESSAGES,
  fallback: 'Não foi possível concluir a ação de senha.',
}

async function copyPassword(password: string) {
  try {
    await navigator.clipboard.writeText(password)
    notify.success('Senha copiada', 'A senha temporária foi copiada para a área de transferência.')
  } catch {
    notify.error(
      'Erro ao copiar',
      'Não foi possível copiar a senha. Copie manualmente antes de fechar.',
    )
  }
}

/** Maior atraso que `setTimeout` aceita (2^31 - 1 ms, ~24,8 dias). */
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * `expiresAt` já passou, no relógio do servidor (`Date.now() + offset`)?
 * Um store pequeno por validade/offset: o booleano é calculado na primeira
 * leitura e GUARDADO; só a assinatura o recalcula (e avisa o React quando
 * muda), então leituras seguidas devolvem sempre o mesmo valor:
 * - um `setTimeout` até a validade (reagendado se disparar antes, ou se a
 *   validade passar do teto do `setTimeout`);
 * - `visibilitychange`/`focus`: um timer longo não dispara com a máquina
 *   dormindo nem é pontual em aba de segundo plano — ao voltar, reavalia.
 */
function useIsPast(expiresAt: string | null | undefined, offset: number): boolean {
  const parsed = expiresAt ? new Date(expiresAt).getTime() : NaN
  // Data inválida não tem "depois": sem isto o timer viraria NaN (0 ms) e
  // dispararia sem parar.
  const expiresMs = Number.isFinite(parsed) ? parsed : null
  const store = useMemo(() => {
    // Objeto mutável (e não `let`): o valor guardado muda fora do render.
    const cache: { value: boolean | null } = { value: null }
    const compute = () => expiresMs !== null && expiresMs <= Date.now() + offset
    const get = () => (cache.value ??= compute())
    const subscribe = (onChange: () => void) => {
      if (expiresMs === null) return () => {}
      let timer: ReturnType<typeof setTimeout> | undefined
      const refresh = () => {
        const next = compute()
        if (next !== cache.value) {
          cache.value = next
          onChange()
        }
        clearTimeout(timer)
        if (next) return stop()
        const remaining = expiresMs - (Date.now() + offset)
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
  }, [expiresMs, offset])
  return useSyncExternalStore(store.subscribe, store.get, store.get)
}

const CHANGE_ALREADY_REQUIRED_HINT = 'A troca já está exigida'
const LEAVE_WITH_SECRET_MESSAGE =
  'A senha temporária ainda está na tela e não será mostrada de novo. Sair mesmo assim?'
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
export function UserPasswordActions({ user }: { user: User }) {
  const { user: currentUser, hasPermission, isPagana } = usePermission()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [dialog, setDialog] = useState<DialogState>(null)
  // `null` enquanto nenhuma resposta disse a hora do servidor: aí o selo não
  // afirma "válida"/"expirada" com base no relógio do navegador.
  const clockOffset = useServerClockOffset()
  const temporaryExpired = useIsPast(user.temporaryPasswordExpiresAt, clockOffset ?? 0)
  const heading = useRef<HTMLHeadingElement>(null)
  const temporaryButton = useRef<HTMLButtonElement>(null)
  const resetButton = useRef<HTMLButtonElement>(null)
  const canViewAudit = hasPermission('canViewAudit')
  const isSelf = currentUser?.id === user.id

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
      // 409 (USER_INACTIVE, TEMPORARY_PASSWORD_PENDING) e 404 dizem que o
      // cache está desatualizado (conta mudada ou removida por outro admin):
      // revalida para a tela refletir o estado real.
      revalidate()
    }
    notify.error('Senha e acesso', describeApiError(err, ERRORS))
  }

  const reset = useMutation({
    mutationFn: () => requirePasswordChange(user.id),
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
  })

  // "Gerar" fora do React Query: a senha em claro nunca passa pela mutation
  // cache — vai direto da resposta para o estado do modal. A checagem de
  // montagem cobre a página que saiu com a geração em voo.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])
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
        })
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.audit.forEntity('User', user.id) })
      setDialog({ result })
    } catch (err) {
      if (mounted.current) handleError(err, 'temporary')
    } finally {
      issuingNow.current = false
      if (mounted.current) setIssuing(false)
    }
  }

  // Sair da página com o "Gerar" em voo perde a senha nova (a antiga já não
  // vale). O app usa <BrowserRouter> (não um data router), então `useBlocker`
  // não está disponível: fica o `beforeunload` para fechar/recarregar a aba,
  // a guarda do "Voltar" abaixo e, se a página sair mesmo assim, o aviso
  // quando a geração termina.
  // O mesmo vale com o modal da senha aberto: fechar a aba perde a senha.
  const showingSecret = typeof dialog === 'object' && dialog !== null
  const guardLeave = issuing || showingSecret
  // Saída já confirmada pelo "Voltar": o `beforeunload` não pergunta de novo.
  const leaveConfirmed = useRef(false)
  useEffect(() => {
    if (!guardLeave) return
    const confirmLeave = (event: BeforeUnloadEvent) => {
      if (leaveConfirmed.current) return
      event.preventDefault()
      // Navegadores antigos só pedem confirmação com `returnValue` preenchido.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', confirmLeave)
    return () => window.removeEventListener('beforeunload', confirmLeave)
  }, [guardLeave])

  // "Voltar" do navegador com a senha na tela: o modal cobre a página (links
  // inertes), então só o histórico tira o operador daqui. Uma entrada extra
  // com o MESMO endereço absorve o primeiro "Voltar"; ele confirma antes de
  // sair de verdade. Fechado o modal, a entrada extra sai do histórico.
  // (Dívida: com data router, `useBlocker` substitui este mecanismo.)
  useEffect(() => {
    if (!showingSecret) return
    let leaving = false
    const href = window.location.href
    // Aba aberta direto nesta página: não há para onde "voltar".
    const hasPrevious = window.history.length > 1
    window.history.pushState(window.history.state, '', href)
    const onPopState = () => {
      if (window.confirm(LEAVE_WITH_SECRET_MESSAGE)) {
        leaving = true
        leaveConfirmed.current = true
        if (hasPrevious) window.history.back()
        else navigate('/users', { replace: true })
      } else {
        window.history.pushState(window.history.state, '', href)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('popstate', onPopState)
      // Só se ainda estamos na entrada extra (uma navegação por outro motivo,
      // ex.: sessão encerrada, já trocou o endereço).
      if (!leaving && window.location.href === href) window.history.back()
    }
  }, [showingSecret, navigate])

  const expiresAt = user.temporaryPasswordExpiresAt
  // A API recusa (403) as duas ações sobre uma conta Pagana vindas de quem
  // não é Pagana: nem oferece o botão.
  const paganaOnly = Boolean(user.pagana) && !isPagana
  const temporaryDisabled = paganaOnly || !user.active
  // Com senha temporária (vigente ou vencida) a API recusa a marcação
  // (409 TEMPORARY_PASSWORD_PENDING): o caminho é gerar outra.
  // Já marcada, marcar de novo não muda nada (204 sem efeito).
  const resetDisabled = paganaOnly || Boolean(expiresAt) || Boolean(user.mustChangePassword)

  // Um botão que fica desabilitado com o foco nele (ex.: 409 seguido do
  // refetch que traz a conta inativa ou com temporária) jogaria o foco no
  // `body`: leva-o ao título do bloco antes de o navegador fazer isso.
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
        <h2 className="text-lg font-black uppercase tracking-tighter text-text-base">
          Senha e acesso
        </h2>
        <p className="mt-1 text-sm font-medium text-text-muted">
          Para trocar a sua senha, use{' '}
          <Link to="/conta" className="font-bold text-primary hover:underline">
            Minha conta
          </Link>
          .
        </p>
      </section>
    )
  }

  const paganaHint = paganaOnly ? PAGANA_ONLY_HINT : undefined
  const temporaryValid = Boolean(expiresAt) && !temporaryExpired
  const temporaryBadge = !expiresAt
    ? null
    : clockOffset === null
      ? // Hora do servidor desconhecida: só o horário, sem afirmar validade.
        `Senha temporária com validade até ${formatDateTime(expiresAt)}`
      : temporaryValid
        ? `Senha temporária válida até ${formatDateTime(expiresAt)}`
        : 'Senha temporária expirada'

  return (
    <section className="rounded-3xl border border-border bg-card p-8 shadow-sm">
      <h2
        ref={heading}
        tabIndex={-1}
        className="text-lg font-black uppercase tracking-tighter text-text-base outline-none"
      >
        Senha e acesso
      </h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {user.mustChangePassword && (
          <span className="rounded-lg bg-amber-500/10 px-3 py-1 text-[10px] font-black uppercase text-amber-600">
            Troca de senha pendente
          </span>
        )}
        {temporaryBadge && (
          <span className="rounded-lg bg-primary/10 px-3 py-1 text-[10px] font-black uppercase text-primary">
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
            (expiresAt
              ? temporaryPendingMessage(user.active)
              : user.mustChangePassword
                ? CHANGE_ALREADY_REQUIRED_HINT
                : undefined)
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

      {expiresAt && !paganaOnly && (
        // O motivo de "Exigir nova senha" estar desabilitado, visível (não só
        // no tooltip) e com o caminho que resolve.
        <p className="mt-3 text-xs font-medium text-text-muted">
          {temporaryPendingMessage(user.active)}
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
                onClick={() => reset.mutate()}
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
                onClick={() => void copyPassword(dialog.result.temporaryPassword)}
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

function authorLabel(entry: AuditEntry, authorOf: (actorUserId: string | null) => string): string {
  if (entry.action === 'user.password_reset_requested' && entry.actorUserId === null) {
    return RECOVERY_SCREEN_AUTHOR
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
        // Nome vazio ("") cai para o login: nunca um rótulo em branco.
        return actor.name || actor.login
      },
      retry: false,
      // Nome de autor quase não muda: não refaz a cada foco nem a cada visita.
      staleTime: 30 * 60_000,
      refetchOnWindowFocus: false,
    })),
  })
  const labels = new Map<string, string>()
  labels.set(target.id, target.name || target.login)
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
