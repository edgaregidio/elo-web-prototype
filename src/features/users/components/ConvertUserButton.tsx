import { useState, type RefObject } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Dialog } from '../../../components/common/Dialog'
import { Combobox, PICKER_PAGE_SIZE } from '../../../components/common/Combobox'
import { notify } from '../../../components/@core/CustomToast'
import { isSessionEndError } from '../../../lib/api/api-client'
import { ApiError, isWriteOutcomeUnknown } from '../../../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { queryKeys } from '../../../lib/query/query-keys'
import { usePermission } from '../../auth/hooks/use-permission'
import { getEstablishment, listEstablishments } from '../../establishments/api/establishments-api'
import { listProfiles } from '../../profiles/api/profiles-api'
import { ProfilePicker } from '../../profiles/components/ProfilePicker'
import { convertUser } from '../api/users-api'
import { sameUserId } from '../same-user-id'
import { userGrantsKey } from '../user-grants'
import type { User } from '../types/user.types'
import { USER_CONVERSION_CODE_MESSAGES, USER_CONVERSION_STATUS_MESSAGES } from '../user-errors'
import { handleUserVersionConflict, USER_WRITE_CODE_MESSAGES } from '../user-version-conflict'

const buttonBase =
  'cursor-pointer rounded-xl px-4 py-2 text-sm font-bold disabled:cursor-not-allowed disabled:opacity-45'

/**
 * Depois do sucesso o formulário da página troca e o gatilho some, então o
 * foco cairia no `body`. O fallback do `Dialog` leva o foco ao título da página
 * (lido só no momento de focar, quando o formulário novo já montou).
 */
const pageHeadingFallback: RefObject<HTMLElement | null> = {
  get current() {
    const heading = document.querySelector<HTMLElement>('h1')
    heading?.setAttribute('tabindex', '-1')
    return heading
  },
  set current(_value) {},
}

/** Para onde a conta vai: uma conta com estabelecimento vira GAV, e vice-versa. */
function conversionTarget(user: Pick<User, 'establishmentId' | 'establishment'>) {
  return user.establishmentId || user.establishment ? 'gav' : 'partner'
}

/**
 * PP-378 — "Converter para usuário parceiro / GAV", na edição dos dois
 * formulários. Só quem tem `canManageMasterData` vê o botão, e nunca na
 * própria conta nem numa conta Pagana (a API recusa as duas com 403). "Para
 * GAV" só aparece para superadmin Pagana (a API recusa os demais).
 *
 * Estabelecimento e perfil seguem JUNTOS (`POST /users/{id}/conversion`, uma
 * transação). O modal diz o que se perde e que as sessões do usuário são
 * encerradas. No sucesso a conta nova entra no cache do detalhe e a rota
 * escolhe o formulário certo sozinha (com estabelecimento = parceiro).
 */
export function ConvertUserButton({ user }: { user: User }) {
  const { hasPermission, user: signedIn, isPagana: callerIsPagana } = usePermission()
  const [open, setOpen] = useState(false)
  if (!hasPermission('canManageMasterData') || user.pagana || sameUserId(user.id, signedIn?.id)) {
    return null
  }
  const target = conversionTarget(user)
  // "Para GAV" é ato central: a API recusa sempre (403
  // CENTRAL_MOVE_REQUIRES_SUPERADMIN) quem não é Pagana, então nem se oferece.
  if (target === 'gav' && !callerIsPagana) return null
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={`${buttonBase} w-full justify-center border border-amber-500/40 text-amber-800 hover:bg-amber-500/10 sm:w-auto sm:self-start dark:text-amber-300`}
      >
        {target === 'partner' ? 'Converter para usuário parceiro' : 'Converter para usuário GAV'}
      </button>
      {open && (
        <ConvertUserDialog
          key={`${user.id}:${target}`}
          user={user}
          target={target}
          isPagana={callerIsPagana}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
}

function ConvertUserDialog({
  user,
  target,
  isPagana,
  onClose,
}: {
  user: User
  target: 'gav' | 'partner'
  isPagana: boolean
  onClose: () => void
}) {
  const queryClient = useQueryClient()
  const [establishmentId, setEstablishmentId] = useState<string | null>(null)
  const [roleId, setRoleId] = useState('')
  // Padrão da API na ida para parceiro; só é enviado nela.
  const [appAccessEnabled, setAppAccessEnabled] = useState(true)
  const profilesQuery = useQuery({ queryKey: queryKeys.profiles.list(), queryFn: listProfiles })
  const toPartner = target === 'partner'
  const ready = roleId !== '' && (!toPartner || !!establishmentId)

  // O que a conversão mexe além do detalhe: listas, vínculos, cidades e as
  // concessões (as adicionais são revogadas).
  const refreshAccountSideData = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() })
    void queryClient.invalidateQueries({ queryKey: ['users', user.id, 'memberships'] })
    void queryClient.invalidateQueries({ queryKey: ['users', user.id, 'cities'] })
    void queryClient.invalidateQueries({ queryKey: userGrantsKey(user.id) })
    // Para parceiro, a API recusa os pedidos pendentes da conta.
    void queryClient.invalidateQueries({ queryKey: queryKeys.grantRequests.all })
  }

  const convert = useMutation({
    mutationFn: () =>
      convertUser(user.id, {
        establishmentId: toPartner ? establishmentId : null,
        roleId,
        ...(toPartner && { appAccessEnabled }),
        ...(user.version !== undefined && { version: user.version }),
      }),
    // Trata o próprio erro (toast com o texto da tela).
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (converted) => {
      onClose()
      await queryClient.cancelQueries({ queryKey: queryKeys.users.detail(user.id), exact: true })
      queryClient.setQueryData(queryKeys.users.detail(user.id), converted)
      refreshAccountSideData()
      notify.success(
        toPartner ? 'Usuário convertido para parceiro' : 'Usuário convertido para GAV',
        'As sessões do usuário foram encerradas; no próximo acesso ele vê só o que o novo perfil dá.',
      )
    },
    onError: (error) => {
      if (isSessionEndError(error)) return
      // Sem resposta confiável a conversão pode ter valido: relê a conta.
      if (isWriteOutcomeUnknown(error)) {
        void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(user.id) })
        refreshAccountSideData()
      }
      handleUserVersionConflict(queryClient, user.id, error)
      if (error instanceof ApiError) {
        // A conta já mudou de tipo (outra pessoa converteu): a tela está velha
        // e repetiria a mesma recusa. Relê a conta e fecha o modal.
        if (error.code === 'USER_CONVERSION_SAME_KIND') {
          void queryClient.invalidateQueries({ queryKey: queryKeys.users.detail(user.id) })
          void queryClient.invalidateQueries({ queryKey: queryKeys.users.lists() })
          onClose()
        }
        // A lista de perfis do modal está velha: relê para sumir o arquivado.
        if (error.code === 'PROFILE_ARCHIVED') {
          void queryClient.invalidateQueries({ queryKey: queryKeys.profiles.list() })
        }
      }
      notify.error(
        'Não foi possível converter o usuário',
        describeApiError(error, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            ...USER_WRITE_CODE_MESSAGES,
            ...USER_CONVERSION_CODE_MESSAGES,
          },
          byStatus: USER_CONVERSION_STATUS_MESSAGES,
          serverError: 'O servidor falhou ao converter. Tente novamente em instantes.',
          fallback: 'A conversão não foi feita. Nada foi alterado.',
        }),
      )
    },
  })

  return (
    <Dialog
      title={toPartner ? 'Converter para usuário parceiro?' : 'Converter para usuário GAV?'}
      dismissible={!convert.isPending}
      onClose={onClose}
      returnFocusFallback={pageHeadingFallback}
      actions={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={convert.isPending}
            className={`${buttonBase} border border-border text-text-base`}
          >
            Voltar
          </button>
          <button
            type="button"
            onClick={() => convert.mutate()}
            disabled={!ready || convert.isPending}
            className={`${buttonBase} bg-primary text-white hover:bg-primary-hover`}
          >
            {convert.isPending ? 'Convertendo...' : 'Converter'}
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {toPartner && (
          <div>
            <label htmlFor="convert-establishment" className="mb-2 block text-sm font-bold">
              Estabelecimento
            </label>
            <Combobox
              id="convert-establishment"
              namespace="convert-user-establishment"
              value={establishmentId}
              onChange={setEstablishmentId}
              fetchOptions={(search) =>
                listEstablishments({ search: search || undefined, limit: PICKER_PAGE_SIZE })
              }
              fetchById={getEstablishment}
              getId={(partner) => partner.id}
              getLabel={(partner) => partner.name}
              placeholder="Buscar parceiro..."
              disabled={convert.isPending}
            />
          </div>
        )}
        {toPartner && (
          <label className="flex items-center gap-2 text-sm font-bold">
            <input
              type="checkbox"
              checked={appAccessEnabled}
              onChange={(event) => setAppAccessEnabled(event.target.checked)}
              disabled={convert.isPending}
            />
            Permitir acesso ao app
          </label>
        )}
        {profilesQuery.isPending && (
          <p role="status" className="text-sm text-text-muted">
            Carregando perfis...
          </p>
        )}
        {profilesQuery.isError && (
          <p className="text-sm font-bold text-red-500">Não foi possível carregar os perfis.</p>
        )}
        {profilesQuery.isSuccess && (
          <ProfilePicker
            profiles={profilesQuery.data}
            kind={target}
            value={roleId}
            onChange={setRoleId}
            isPagana={isPagana}
            disabled={convert.isPending}
          />
        )}
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <p className="font-bold">O que muda</p>
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {toPartner ? (
              <>
                <li>
                  As permissões adicionais, os vínculos com empresas e as cidades são removidos.
                </li>
                <li>O usuário fica só com o perfil escolhido, no estabelecimento escolhido.</li>
              </>
            ) : (
              <>
                <li>
                  O acesso ao app é desligado; o usuário passa a ser GAV com o perfil escolhido.
                </li>
                <li>
                  A conta fica sem vínculos com empresas; um superadmin Pagana vincula depois. A
                  conversão não é desfeita automaticamente.
                </li>
              </>
            )}
            <li>As sessões do usuário são encerradas.</li>
            <li>Alterações não salvas no formulário desta página serão descartadas.</li>
          </ul>
        </div>
      </div>
    </Dialog>
  )
}
