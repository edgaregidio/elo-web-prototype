import { useEffect, useRef, useState } from 'react'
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

/**
 * `GET /audit` não filtra por ação: pagina do mais recente para o mais antigo
 * até juntar `TRAIL_SIZE` entradas de senha, esgotar a lista ou bater o teto
 * de páginas — a trilha não some quando o usuário tem muita atividade de
 * outros tipos. A paginação é por `offset` sobre uma lista que cresce: uma
 * entrada nova entre duas requisições empurra a última da página anterior
 * para a seguinte, então as páginas são mescladas por `id`.
 * (O filtro por ação, que acabaria com a paginação, é do voucher-api.)
 */
async function fetchPasswordTrail(userId: string): Promise<AuditEntry[]> {
  const found = new Map<string, AuditEntry>()
  for (let pageIndex = 0; pageIndex < AUDIT_MAX_PAGES; pageIndex++) {
    const { items } = await listAudit({
      entity: 'User',
      entityId: userId,
      limit: AUDIT_PAGE_SIZE,
      offset: pageIndex * AUDIT_PAGE_SIZE,
    })
    for (const entry of items) {
      if (Object.hasOwn(PASSWORD_ACTIONS, entry.action) && !found.has(entry.id)) {
        found.set(entry.id, entry)
      }
    }
    if (found.size >= TRAIL_SIZE || items.length < AUDIT_PAGE_SIZE) break
  }
  return [...found.values()].slice(0, TRAIL_SIZE)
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
    notify.error('Erro ao copiar', 'Não foi possível copiar a senha. Copie manualmente antes de fechar.')
  }
}

const hourOf = (iso: string) =>
  new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

/** Maior atraso que `setTimeout` aceita (2^31 - 1 ms, ~24,8 dias). */
const MAX_TIMEOUT_MS = 2 ** 31 - 1

/**
 * "Agora" que se atualiza sozinho quando `expiresAt` é ultrapassado. O
 * `setState` só roda no callback de um `setTimeout` (a regra
 * `react-hooks/set-state-in-effect` proíbe fazê-lo no corpo do effect):
 * - validade já vencida quando chega (ex.: refetch no foco da janela): timer
 *   de 0 ms, para o `now` deixar de ser o da montagem;
 * - timer que dispara antes da hora (ou acima do teto do `setTimeout`):
 *   reagenda enquanto `Date.now()` < validade.
 * Reagenda do zero quando `expiresAt` muda (ex.: nova senha temporária).
 */
function useNow(expiresAt: string | null | undefined): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!expiresAt) return
    const expiresMs = new Date(expiresAt).getTime()
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      const remaining = Math.max(expiresMs - Date.now(), 0)
      timer = setTimeout(tick, Math.min(remaining, MAX_TIMEOUT_MS))
    }
    const tick = () => {
      const current = Date.now()
      setNow(current)
      if (current < expiresMs) schedule()
    }
    schedule()
    return () => clearTimeout(timer)
  }, [expiresAt])
  return now
}

const PAGANA_ONLY_HINT = 'Só um operador Pagana administra a senha desta conta'

type DialogState = 'confirmReset' | 'confirmTemporary' | { result: TemporaryPasswordResponse } | null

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
  const now = useNow(user.temporaryPasswordExpiresAt)
  const canViewAudit = hasPermission('canViewAudit')
  const isSelf = currentUser?.id === user.id

  const trail = useQuery({
    queryKey: queryKeys.audit.passwordTrail(user.id),
    queryFn: () => fetchPasswordTrail(user.id),
    enabled: canViewAudit && !isSelf && hasPermission('canManageUsers'),
  })

  const passwordEntries = trail.data ?? []
  const authorOf = useActorNames(passwordEntries, user)

  const onError = (err: unknown) => {
    setDialog(null)
    notify.error('Senha e acesso', describeApiError(err, ERRORS))
    // 409 (USER_INACTIVE) e 404 dizem que o cache está desatualizado (conta
    // desativada ou removida por outro admin): revalida para a tela refletir
    // o estado real (ex.: "Ative a conta primeiro").
    if (err instanceof ApiError && (err.status === 409 || err.status === 404)) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(user.id) })
    }
  }

  const reset = useMutation({
    mutationFn: () => requirePasswordChange(user.id),
    onSuccess: () => {
      setDialog(null)
      notify.success('Troca de senha exigida')
      void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(user.id) })
      void queryClient.invalidateQueries({ queryKey: queryKeys.audit.forEntity('User', user.id) })
    },
    onError,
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
    // enquanto-montado; `gcTime: 0` garante que nada sobra após o unmount.
    gcTime: 0,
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
    onError,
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

  if (!hasPermission('canManageUsers')) return null

  if (isSelf) {
    return (
      <section className="rounded-3xl border border-border bg-card p-8 shadow-sm">
        <h2 className="text-lg font-black uppercase tracking-tighter text-text-base">Senha e acesso</h2>
        <p className="mt-1 text-sm font-medium text-text-muted">
          Para trocar a sua senha, use{' '}
          <Link to="/conta" className="font-bold text-primary hover:underline">Minha conta</Link>.
        </p>
      </section>
    )
  }

  const expiresAt = user.temporaryPasswordExpiresAt
  // A API recusa (403) as duas ações sobre uma conta Pagana vindas de quem
  // não é Pagana: nem oferece o botão.
  const paganaOnly = Boolean(user.pagana) && !isPagana
  const paganaHint = paganaOnly ? PAGANA_ONLY_HINT : undefined
  const temporaryValid = expiresAt ? new Date(expiresAt).getTime() > now : false

  return (
    <section className="rounded-3xl border border-border bg-card p-8 shadow-sm">
      <h2 className="text-lg font-black uppercase tracking-tighter text-text-base">Senha e acesso</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {user.mustChangePassword && (
          <span className="rounded-lg bg-amber-500/10 px-3 py-1 text-[10px] font-black uppercase text-amber-600">
            Troca de senha pendente
          </span>
        )}
        {expiresAt && (
          <span className="rounded-lg bg-primary/10 px-3 py-1 text-[10px] font-black uppercase text-primary">
            {temporaryValid ? `Senha temporária válida até ${hourOf(expiresAt)}` : 'Senha temporária expirada'}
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
          onClick={() => setDialog('confirmTemporary')}
          disabled={paganaOnly || !user.active}
          title={paganaHint ?? (user.active ? undefined : 'Ative a conta primeiro')}
          className={`${buttonBase} border border-border text-text-base hover:bg-border/40`}
        >
          <Timer size={16} /> Gerar senha temporária (2 h)
        </button>
      </div>

      {canViewAudit && passwordEntries.length > 0 && (
        <ul className="mt-6 space-y-2 text-sm">
          {passwordEntries.map((entry) => (
            <AuditRow key={entry.id} entry={entry} who={authorOf(entry.actorUserId)} />
          ))}
        </ul>
      )}

      {dialog === 'confirmReset' && (
        <Dialog
          title="Exigir nova senha"
          dismissible={!reset.isPending}
          onClose={() => setDialog(null)}
          actions={
            <>
              <button type="button" className={`${buttonBase} border border-border`} disabled={reset.isPending} onClick={() => setDialog(null)}>Cancelar</button>
              <button type="button" className={`${buttonBase} bg-primary text-white`} disabled={reset.isPending} onClick={() => reset.mutate()}>Confirmar</button>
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
          dismissible={!temporary.isPending}
          onClose={() => setDialog(null)}
          actions={
            <>
              <button type="button" className={`${buttonBase} border border-border`} disabled={temporary.isPending} onClick={() => setDialog(null)}>Cancelar</button>
              <button type="button" className={`${buttonBase} bg-primary text-white`} disabled={temporary.isPending} onClick={() => temporary.mutate()}>Gerar</button>
            </>
          }
        >
          A senha atual deixa de funcionar agora. A nova vale por 2 horas, e no primeiro login o
          usuário terá de criar a própria.
        </Dialog>
      )}

      {typeof dialog === 'object' && dialog !== null && (
        <Dialog
          title="Senha temporária gerada"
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
            Senha temporária gerada. Ela vale até {hourOf(dialog.result.expiresAt)} e só aparece
            agora — copie e entregue ao usuário.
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
 * vem da prop, sem requisição (e sem refetch da chave que o formulário usa).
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
      queryKey: queryKeys.users.detail(id),
      queryFn: () => getUser(id),
      retry: false,
    })),
  })
  const labels = new Map<string, string>()
  labels.set(target.id, target.name ?? target.login)
  actorIds.forEach((id, index) => {
    const result = results[index]
    if (result?.data) labels.set(id, result.data.name ?? result.data.login)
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
        {new Date(entry.occurredAt).toLocaleString('pt-BR')} · {who}
      </span>
    </li>
  )
}
