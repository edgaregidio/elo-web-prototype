import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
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
}

const TRAIL_SIZE = 5
/** Máximo que `GET /audit` aceita em `limit`. */
const AUDIT_PAGE_SIZE = 200
const AUDIT_MAX_PAGES = 3

interface PasswordTrail {
  entries: AuditEntry[]
  /** O teto de páginas acabou antes de juntar `TRAIL_SIZE` entradas: pode haver mais antigas. */
  truncated: boolean
}

/**
 * `GET /audit` não filtra por ação: pagina do mais recente para o mais antigo
 * até juntar `TRAIL_SIZE` entradas de senha, esgotar a lista ou bater o teto
 * de páginas — a trilha não some quando o usuário tem muita atividade de
 * outros tipos. A paginação é por `offset` sobre uma lista que cresce: uma
 * entrada nova entre duas requisições empurra a última da página anterior
 * para a seguinte, então as páginas são mescladas por `id`.
 * Se o teto acaba antes de completar a trilha, ela volta marcada como
 * `truncated` — a tela avisa em vez de sugerir que não há mais nada.
 * (O filtro por ação, que acabaria com a paginação e o teto, é do
 * voucher-api: `GET /audit` ainda não filtra por `action`.)
 */
async function fetchPasswordTrail(userId: string): Promise<PasswordTrail> {
  const found = new Map<string, AuditEntry>()
  let exhausted = false
  for (let pageIndex = 0; pageIndex < AUDIT_MAX_PAGES; pageIndex++) {
    const page = await listAudit({
      entity: 'User',
      entityId: userId,
      limit: AUDIT_PAGE_SIZE,
      offset: pageIndex * AUDIT_PAGE_SIZE,
    })
    const { items, total } = page
    for (const entry of items) {
      if (Object.hasOwn(PASSWORD_ACTIONS, entry.action) && !found.has(entry.id)) {
        found.set(entry.id, entry)
      }
    }
    // `total` diz quando a lista acabou — uma página cheia pode ser a última.
    if (pageIndex * AUDIT_PAGE_SIZE + items.length >= total || items.length === 0) exhausted = true
    if (found.size >= TRAIL_SIZE || exhausted) break
  }
  return {
    entries: [...found.values()].slice(0, TRAIL_SIZE),
    truncated: found.size < TRAIL_SIZE && !exhausted,
  }
}

const ERRORS = {
  byCode: {
    ...COMMON_API_ERROR_MESSAGES,
    USER_INACTIVE: 'Ative a conta antes de gerar uma senha temporária.',
    CANNOT_RESET_OWN_PASSWORD: 'Para trocar a sua própria senha, use Minha conta.',
  },
  byStatus: {
    403: 'Você não pode administrar a senha desta conta.',
    404: 'Este usuário não existe mais ou está fora do seu escopo.',
  },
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
 * Lido por `useSyncExternalStore`: o snapshot é calculado na hora em que o
 * React lê (uma validade ou um offset novos valem no mesmo render) e a
 * assinatura só acorda o componente quando a resposta pode mudar:
 * - um `setTimeout` até a validade (reagendado se disparar antes, ou se a
 *   validade passar do teto do `setTimeout`);
 * - `visibilitychange`/`focus`: um timer longo não dispara com a máquina
 *   dormindo nem é pontual em aba de segundo plano — ao voltar, reavalia.
 */
function useIsPast(expiresAt: string | null | undefined, offset: number): boolean {
  const expiresMs = expiresAt ? new Date(expiresAt).getTime() : null
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (expiresMs === null) return () => {}
      let timer: ReturnType<typeof setTimeout> | undefined
      const schedule = () => {
        clearTimeout(timer)
        const remaining = expiresMs - (Date.now() + offset)
        if (remaining <= 0) return
        timer = setTimeout(
          () => {
            onChange()
            schedule()
          },
          Math.min(remaining, MAX_TIMEOUT_MS),
        )
      }
      const wake = () => {
        if (document.visibilityState === 'hidden') return
        onChange()
        schedule()
      }
      schedule()
      document.addEventListener('visibilitychange', wake)
      window.addEventListener('focus', wake)
      return () => {
        clearTimeout(timer)
        document.removeEventListener('visibilitychange', wake)
        window.removeEventListener('focus', wake)
      }
    },
    [expiresMs, offset],
  )
  const isPast = () => expiresMs !== null && expiresMs <= Date.now() + offset
  return useSyncExternalStore(subscribe, isPast, isPast)
}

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
  const [dialog, setDialog] = useState<DialogState>(null)
  // `null` enquanto nenhuma resposta disse a hora do servidor: aí o selo não
  // afirma "válida"/"expirada" com base no relógio do navegador.
  const clockOffset = useServerClockOffset()
  const temporaryExpired = useIsPast(user.temporaryPasswordExpiresAt, clockOffset ?? 0)
  const heading = useRef<HTMLHeadingElement>(null)
  const temporaryButton = useRef<HTMLButtonElement>(null)
  const canViewAudit = hasPermission('canViewAudit')
  const isSelf = currentUser?.id === user.id

  const trail = useQuery({
    queryKey: queryKeys.audit.passwordTrail(user.id),
    queryFn: () => fetchPasswordTrail(user.id),
    enabled: canViewAudit && !isSelf && hasPermission('canManageUsers'),
    // Até 3 páginas por busca: não refaz a cada foco da janela. As ações de
    // senha desta tela invalidam a chave e a recarregam na hora.
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
  })

  const passwordEntries = trail.data?.entries ?? []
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
      // 409 (USER_INACTIVE) e 404 dizem que o cache está desatualizado (conta
      // desativada ou removida por outro admin): revalida para a tela refletir
      // o estado real (ex.: "Ative a conta primeiro").
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(user.id) })
    }
    notify.error('Senha e acesso', describeApiError(err, ERRORS))
  }

  const reset = useMutation({
    mutationFn: () => requirePasswordChange(user.id),
    onSuccess: () => {
      setDialog(null)
      notify.success('Troca de senha exigida')
      revalidate()
    },
    onError: (err) => handleError(err, 'reset'),
  })

  // Se a página sair com o "Gerar" em voo, o `onSuccess` ainda roda (callback
  // da mutation) e precisa saber que não há mais modal para mostrar a senha.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  const temporary = useMutation({
    mutationFn: () => issueTemporaryPassword(user.id),
    // TanStack v5 mantém `mutation.state.data` na mutation cache enquanto
    // montado e por `gcTime` depois — sem isto a senha em claro sobreviveria
    // ali mesmo depois do modal fechar. `reset()` no "Fechar" cuida do
    // enquanto-montado; um `gcTime` curto descarta o que sobra após o
    // unmount. Não é 0: com a mutation ainda em voo, o query-core reagenda o
    // GC a cada disparo, e 0 viraria um laço de timers até a resposta chegar.
    gcTime: 1000,
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.audit.forEntity('User', user.id) })
      if (!mounted.current) {
        // A página saiu com o "Gerar" em voo: a senha antiga já foi trocada e
        // a nova não tem onde aparecer (e não vai para lugar nenhum).
        void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(user.id) })
        notify.warning(
          'Senha temporária não exibida',
          'Uma senha temporária foi gerada depois que você saiu da página e não pôde ser mostrada. A senha anterior não vale mais. Gere outra.',
        )
        return
      }
      // Só a VALIDADE vai para o cache; a senha fica no estado do modal.
      // (Forma não-funcional: um updater de função nunca deve carregar a
      // senha em closure, nem que seja de passagem, para uma inspeção do
      // cache — como a que este bloco faz — nunca encontrar o segredo.)
      const detailKey = queryKeys.users.detail(user.id)
      const previous = queryClient.getQueryData<User>(detailKey)
      if (previous) {
        queryClient.setQueryData<User>(detailKey, {
          ...previous,
          mustChangePassword: true,
          temporaryPasswordExpiresAt: result.expiresAt,
        })
      }
      setDialog({ result })
    },
    onError: (err) => handleError(err, 'temporary'),
  })

  // Sair da página com o "Gerar" em voo perde a senha nova (a antiga já não
  // vale). O app usa <BrowserRouter> (não um data router), então `useBlocker`
  // não está disponível para segurar a navegação interna: fica o
  // `beforeunload` para fechar/recarregar a aba e, se a página sair mesmo
  // assim, o aviso no `onSuccess` da mutation.
  useEffect(() => {
    if (!temporary.isPending) return
    const confirmLeave = (event: BeforeUnloadEvent) => {
      event.preventDefault()
      // Navegadores antigos só pedem confirmação com `returnValue` preenchido.
      event.returnValue = ''
    }
    window.addEventListener('beforeunload', confirmLeave)
    return () => window.removeEventListener('beforeunload', confirmLeave)
  }, [temporary.isPending])

  const expiresAt = user.temporaryPasswordExpiresAt
  // A API recusa (403) as duas ações sobre uma conta Pagana vindas de quem
  // não é Pagana: nem oferece o botão.
  const paganaOnly = Boolean(user.pagana) && !isPagana
  const temporaryDisabled = paganaOnly || !user.active

  // O "Gerar" que fica desabilitado com o foco nele (ex.: 409 USER_INACTIVE
  // seguido do refetch que traz `active: false`) jogaria o foco no `body`:
  // leva-o ao título do bloco antes de o navegador fazer isso.
  useLayoutEffect(() => {
    if (temporaryDisabled && document.activeElement === temporaryButton.current) {
      heading.current?.focus()
    }
  }, [temporaryDisabled])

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
          onClick={() => setDialog('confirmReset')}
          disabled={paganaOnly}
          title={paganaHint}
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

      {canViewAudit && passwordEntries.length > 0 && (
        <ul className="mt-6 space-y-2 text-sm">
          {passwordEntries.map((entry) => (
            <AuditRow key={entry.id} entry={entry} who={authorOf(entry.actorUserId)} />
          ))}
        </ul>
      )}
      {canViewAudit && trail.data?.truncated && (
        <p className="mt-3 text-xs font-medium text-text-muted">
          {passwordEntries.length > 0
            ? 'Mostrando só as ações de senha mais recentes encontradas; pode haver outras mais antigas.'
            : 'Nenhuma ação de senha entre os eventos mais recentes da conta; pode haver outras mais antigas.'}
        </p>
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
          dismissible={!temporary.isPending}
          onClose={() => setDialog(null)}
          actions={
            <>
              <button
                type="button"
                className={`${buttonBase} border border-border`}
                disabled={temporary.isPending}
                onClick={() => setDialog(null)}
              >
                Cancelar
              </button>
              <button
                type="button"
                className={`${buttonBase} bg-primary text-white`}
                disabled={temporary.isPending}
                onClick={() => temporary.mutate()}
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

      {typeof dialog === 'object' && dialog !== null && (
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
                  temporary.reset()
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
/** Autor cujo `GET /users/{id}` falhou (404/403: removido ou fora do escopo). */
const UNKNOWN_AUTHOR = 'Usuário desconhecido'
/** Autor ainda carregando. */
const PENDING_AUTHOR = '…'

/**
 * Resolve UMA vez os autores distintos das entradas exibidas (em vez de uma
 * consulta por linha). O usuário-alvo — autor de `user.password_changed` —
 * vem da prop, sem requisição. Cada autor fica em `users.label(id)`, só o
 * rótulo: nunca semeia `users.detail`, a base do PATCH da página de edição.
 * Devolve o rótulo de cada `actorUserId`: nome, "Sistema" (null), um marcador
 * neutro enquanto carrega ou "Usuário desconhecido" se a leitura falhou —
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
    else if (result?.isError) labels.set(id, UNKNOWN_AUTHOR)
  })
  return (actorUserId) =>
    actorUserId === null ? SYSTEM_AUTHOR : (labels.get(actorUserId) ?? PENDING_AUTHOR)
}

function AuditRow({ entry, who }: { entry: AuditEntry; who: string }) {
  return (
    <li className="flex justify-between gap-4 text-text-muted">
      <span className="font-bold text-text-base">{PASSWORD_ACTIONS[entry.action]}</span>
      <span>
        {formatDateTime(entry.occurredAt)} · {who}
      </span>
    </li>
  )
}
