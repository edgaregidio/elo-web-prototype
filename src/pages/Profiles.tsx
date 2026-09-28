import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Plus, ShieldCheck } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { listProfiles } from '../features/profiles/api/profiles-api'
import { usePermission } from '../features/auth/hooks/use-permission'

export function Profiles() {
  const navigate = useNavigate()
  const { isPagana } = usePermission()
  const profiles = useQuery({ queryKey: ['profiles'], queryFn: listProfiles, enabled: isPagana })

  return (
    <main className="space-y-6 p-6 lg:p-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-bold text-primary">Administração</p>
          <h1 className="text-3xl font-black text-text-base">Perfis de permissões</h1>
          <p className="mt-1 text-sm text-text-muted">Templates de acesso gerenciados pela Pagana.</p>
        </div>
        <button type="button" onClick={() => navigate('/perfis/novo')} className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-3 font-bold text-white">
          <Plus size={18} /> Novo perfil
        </button>
      </header>
      {profiles.isError ? (
        <section className="rounded-3xl border border-amber-200 bg-amber-50 p-8 text-amber-900">
          <ShieldCheck className="mb-3" />
          <h2 className="font-black">Não foi possível carregar os perfis</h2>
          <p className="mt-2 text-sm">Confira se a API da PP-47 já está disponível e tente novamente.</p>
        </section>
      ) : (
        <section className="overflow-hidden rounded-3xl border border-border bg-card">
          {profiles.isPending ? <p className="p-8 text-sm text-text-muted">Carregando perfis…</p> : (
            <div className="divide-y divide-border">
              {profiles.data?.map((profile) => (
                <button key={profile.id} type="button" onClick={() => navigate(`/perfis/${profile.id}`)} className="flex w-full items-center gap-4 p-6 text-left hover:bg-primary/5">
                  <ShieldCheck className="text-primary" />
                  <span className="min-w-0 flex-1"><strong className="block text-text-base">{profile.label}</strong><small className="text-text-muted">{profile.kind === 'gav' ? 'Central GAV' : 'Parceiro'} · {profile.permissions?.length ?? 0} permissões</small></span>
                  <span className="rounded-full bg-page px-3 py-1 text-xs font-bold text-text-muted">{profile.immutable ? 'Fixo' : 'Editável'}</span><ChevronRight size={18} className="text-text-muted" />
                </button>
              ))}
              {!profiles.data?.length && <p className="p-8 text-sm text-text-muted">Nenhum perfil encontrado.</p>}
            </div>
          )}
        </section>
      )}
    </main>
  )
}
