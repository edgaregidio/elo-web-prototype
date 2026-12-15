import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { PageHeader } from '../../components/@core/PageHeader'
import { StatusBadge } from '../../components/list/StatusBadge'
import { EmailVerifiedBadge } from '../../features/auth/components/EmailVerifiedBadge'
import { useAuth } from '../../features/auth/context/use-auth'
import { PARTNER_HOME } from '../../features/auth/permissions/first-allowed-route'
import { getOperator } from '../../features/team/api/team-api'
import { CancelOperatorPendingEmail } from '../../features/team/components/CancelOperatorPendingEmail'
import { GenerateTemporaryPasswordDialog } from '../../features/team/components/GenerateTemporaryPasswordDialog'
import { OperatorEmailDialog } from '../../features/team/components/OperatorEmailDialog'
import { RequirePasswordChangeDialog } from '../../features/team/components/RequirePasswordChangeDialog'
import { OperatorToggles } from '../../features/team/components/OperatorToggles'
import { teamBadges } from '../../features/team/team-badges'
import { PendingEmailNotice } from '../../features/users/components/PendingEmailNotice'
import { ApiError } from '../../lib/api/api-error'
import { normalizeError } from '../../lib/errors'
import { fromE164ToDisplay } from '../../lib/phone'
import { queryKeys } from '../../lib/query/query-keys'

const TEAM_ROUTE = '/parceiro/equipe'

function BackToTeam() {
  return (
    <Link to={TEAM_ROUTE} className="text-sm font-bold text-primary hover:underline">
      Voltar para a equipe
    </Link>
  )
}

/**
 * `/parceiro/equipe/:id` (PP-729): o operador aberto por id
 * (`GET /establishments/:id/users/:userId`), sem depender do objeto da lista.
 * As ações de e-mail e de senha entram nas histórias seguintes do épico.
 */
export function EquipeDetalhe() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const [emailOpen, setEmailOpen] = useState(false)
  const [passwordDialog, setPasswordDialog] = useState<'require' | 'temporary' | null>(null)
  const establishmentId = user?.establishmentId ?? user?.establishment?.id ?? null

  const query = useQuery({
    queryKey: queryKeys.team.detail(id),
    queryFn: () => getOperator(establishmentId!, id),
    enabled: Boolean(establishmentId) && id !== '',
  })

  const header = (title: string) => (
    <PageHeader
      breadcrumb={[
        { label: 'Início', to: PARTNER_HOME },
        { label: 'Equipe', to: TEAM_ROUTE },
        { label: title },
      ]}
      title={title}
    />
  )

  if (query.isPending) {
    return (
      <div className="flex flex-col gap-6 px-1 pb-10">
        {header('Operador')}
        <p role="status" className="text-sm font-medium text-text-muted">
          Carregando operador…
        </p>
      </div>
    )
  }

  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404
    return (
      <div className="flex flex-col gap-6 px-1 pb-10">
        {header(notFound ? 'Operador não encontrado' : 'Operador')}
        <div role="alert" className="flex flex-col items-start gap-3">
          <p className="text-sm font-semibold text-text-base">
            {notFound ? 'Operador não encontrado.' : normalizeError(query.error).message}
          </p>
          {!notFound && (
            <button
              type="button"
              onClick={() => void query.refetch()}
              className="cursor-pointer rounded-2xl border border-border px-5 py-2.5 text-sm font-bold text-text-base"
            >
              Tentar novamente
            </button>
          )}
          <BackToTeam />
        </div>
      </div>
    )
  }

  const member = query.data
  const displayName = member.name?.trim() || member.email || 'Operador'
  const phone = fromE164ToDisplay(member.phone)

  return (
    <div className="flex flex-col gap-6 md:gap-8 px-1 pb-10">
      {header(displayName)}
      <section
        aria-label="Dados do operador"
        className="flex max-w-xl flex-col gap-3 rounded-3xl border border-border bg-card p-6 shadow-sm"
      >
        <div className="flex flex-wrap gap-1.5">
          {teamBadges(member).map((badge) => (
            <StatusBadge key={badge.label} tone={badge.tone} label={badge.label} />
          ))}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="font-bold text-text-muted">E-mail</dt>
          <dd className="flex flex-wrap items-center gap-2 font-semibold text-text-base">
            {member.email ? (
              <>
                <span className="break-all">{member.email}</span>
                <EmailVerifiedBadge email={member.email} emailVerified={member.emailVerified} />
              </>
            ) : (
              'Sem e-mail'
            )}
          </dd>
          <dt className="font-bold text-text-muted">Telefone</dt>
          <dd className="font-semibold text-text-base">{phone || 'Não informado'}</dd>
          <dt className="font-bold text-text-muted">Perfil</dt>
          <dd className="font-semibold text-text-base">{member.profile.label}</dd>
        </dl>
        <PendingEmailNotice
          pendingEmail={member.pendingEmail}
          hasCurrentEmail={Boolean(member.email)}
          inactive={!member.active}
        />
        {establishmentId && (
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setEmailOpen(true)}
              className="cursor-pointer self-start rounded-xl border border-border px-4 py-2 text-sm font-bold text-text-base hover:bg-primary/10"
            >
              {member.email ? 'Trocar e-mail' : 'Cadastrar e-mail'}
            </button>
            <CancelOperatorPendingEmail establishmentId={establishmentId} member={member} />
          </div>
        )}
      </section>
      {establishmentId && <OperatorToggles establishmentId={establishmentId} member={member} />}
      <section
        aria-label="Senha do operador"
        className="flex max-w-xl flex-col gap-3 rounded-3xl border border-border bg-card p-6 shadow-sm"
      >
        <h2 className="text-lg font-semibold uppercase tracking-tighter text-text-base">Senha</h2>
        {!member.email && (
          <div role="note" className="flex flex-col items-start gap-2">
            <p className="text-sm font-semibold text-text-muted">
              Cadastre um e-mail de acesso antes de mexer na senha.
            </p>
            <button
              type="button"
              onClick={() => setEmailOpen(true)}
              className="cursor-pointer rounded-xl border border-border px-4 py-2 text-sm font-bold text-text-base hover:bg-primary/10"
            >
              Cadastrar e-mail
            </button>
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={!member.email}
            onClick={() => setPasswordDialog('require')}
            className="cursor-pointer rounded-xl border border-border px-4 py-2 text-sm font-bold text-text-base hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Exigir nova senha
          </button>
          <button
            type="button"
            // Conta inativa responde 409 USER_INACTIVE: como no painel da GAV, nem convida o clique.
            disabled={!member.email || !member.active}
            title={
              !member.active ? 'Ative a conta antes de gerar uma senha temporária.' : undefined
            }
            onClick={() => setPasswordDialog('temporary')}
            className="cursor-pointer rounded-xl border border-border px-4 py-2 text-sm font-bold text-text-base hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Gerar senha temporária
          </button>
        </div>
      </section>
      {passwordDialog === 'require' && establishmentId && (
        <RequirePasswordChangeDialog
          establishmentId={establishmentId}
          member={member}
          onClose={() => setPasswordDialog(null)}
        />
      )}
      {passwordDialog === 'temporary' && establishmentId && (
        <GenerateTemporaryPasswordDialog
          establishmentId={establishmentId}
          member={member}
          onClose={() => setPasswordDialog(null)}
        />
      )}
      {emailOpen && establishmentId && (
        <OperatorEmailDialog
          establishmentId={establishmentId}
          member={member}
          onClose={() => setEmailOpen(false)}
        />
      )}
    </div>
  )
}
