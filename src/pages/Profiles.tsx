import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Edit, Plus, Search, ShieldCheck } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { listProfiles } from '../features/profiles/api/profiles-api'
import { queryKeys } from '../lib/query/query-keys'
import { usePermission } from '../features/auth/hooks/use-permission'

type ProfileFilter = 'all' | 'gav' | 'partner'

export function Profiles() {
  const navigate = useNavigate()
  const { isPagana } = usePermission()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<ProfileFilter>('all')
  const profiles = useQuery({
    queryKey: queryKeys.profiles.list(),
    queryFn: listProfiles,
    enabled: isPagana,
  })

  const visibleProfiles = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('pt-BR')
    return (profiles.data ?? []).filter((profile) => {
      const matchesFilter = filter === 'all' || profile.kind === filter
      const matchesSearch =
        !normalizedSearch ||
        [profile.name, profile.label, profile.description]
          .join(' ')
          .toLocaleLowerCase('pt-BR')
          .includes(normalizedSearch)
      return matchesFilter && matchesSearch
    })
  }, [filter, profiles.data, search])

  return (
    <div className="flex flex-col gap-6 px-1 pb-10 animate-in fade-in slide-in-from-bottom-4 duration-500 md:gap-8">
      <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-3xl font-bold tracking-tighter text-text-base md:text-4xl">
            Perfis de acesso
          </h1>
          <p className="mt-1 text-sm font-medium text-text-muted md:text-base">
            Gerencie os templates de permissões disponíveis para os usuários.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/perfis/novo')}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-primary-hover"
        >
          <Plus size={18} /> Novo perfil
        </button>
      </div>

      <div className="flex flex-col gap-4 lg:flex-row">
        <div className="relative flex-1">
          <Search className="absolute top-1/2 left-4 -translate-y-1/2 text-text-muted" size={20} />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Nome, rótulo ou descrição do perfil..."
            className="w-full rounded-2xl border border-border bg-card/50 py-4 pr-4 pl-12 text-sm text-text-base outline-none transition-colors placeholder:text-text-muted focus:border-primary"
          />
        </div>
        <div className="flex items-center gap-1 overflow-x-auto rounded-2xl border border-border bg-card/50 p-1.5">
          {[
            { id: 'all', label: 'Todos' },
            { id: 'gav', label: 'Central GAV' },
            { id: 'partner', label: 'Parceiros' },
          ].map((tab) => {
            const active = filter === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id as ProfileFilter)}
                className={`cursor-pointer whitespace-nowrap rounded-xl px-4 py-2 text-xs font-bold transition-colors ${
                  active ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>
      </div>

      <section className="overflow-hidden rounded-[28px] border border-border bg-card/40 shadow-sm">
        {profiles.isError ? (
          <div className="p-10 text-center">
            <ShieldCheck className="mx-auto mb-3 text-red-500" size={28} />
            <h2 className="text-sm font-semibold text-text-base">
              Não foi possível carregar os perfis
            </h2>
            <p className="mt-1 text-sm text-text-muted">Tente novamente em alguns instantes.</p>
            <button
              type="button"
              onClick={() => void profiles.refetch()}
              className="mt-4 cursor-pointer text-sm font-semibold text-primary"
            >
              Tentar novamente
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-[760px] w-full text-left">
              <thead className="border-b border-border bg-page/60">
                <tr>
                  {['Perfil', 'Tipo', 'Permissões', 'Usuários', 'Status', 'Ações'].map(
                    (heading) => (
                      <th
                        key={heading}
                        className={`px-6 py-4 text-[11px] font-semibold uppercase tracking-wider text-text-muted ${heading === 'Ações' ? 'text-right' : ''}`}
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {profiles.isPending
                  ? Array.from({ length: 5 }, (_, index) => (
                      <tr key={index}>
                        {Array.from({ length: 6 }, (_, cellIndex) => (
                          <td key={cellIndex} className="px-6 py-5">
                            <div className="h-4 animate-pulse rounded-lg bg-border/60" />
                          </td>
                        ))}
                      </tr>
                    ))
                  : visibleProfiles.map((profile) => (
                      <tr key={profile.id} className="transition-colors hover:bg-primary/5">
                        <td className="px-6 py-5">
                          <div className="flex min-w-0 items-center gap-3">
                            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                              <ShieldCheck size={18} />
                            </div>
                            <div className="min-w-0">
                              <p
                                title={profile.label}
                                className="truncate text-sm font-bold text-text-base"
                              >
                                {profile.label}
                              </p>
                              <p
                                title={profile.description}
                                className="mt-0.5 line-clamp-2 max-w-md text-xs font-semibold leading-5 text-text-muted"
                              >
                                {profile.description}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                          {profile.kind === 'gav' ? 'Central GAV' : 'Parceiro'}
                        </td>
                        <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                          {profile.permissions?.length ?? 0} permissões
                        </td>
                        <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                          {profile.userCount ?? '—'}
                        </td>
                        <td className="px-6 py-5">
                          <span
                            className={`rounded-lg px-3 py-1 text-[10px] font-semibold uppercase ${profile.immutable ? 'bg-amber-500/10 text-amber-600' : 'bg-green-500/10 text-green-600'}`}
                          >
                            {profile.immutable ? 'Fixo' : 'Editável'}
                          </span>
                        </td>
                        <td className="px-6 py-5 text-right">
                          <button
                            type="button"
                            aria-label={`Editar perfil ${profile.label}`}
                            title="Editar perfil"
                            onClick={() => navigate(`/perfis/${profile.id}`)}
                            className="cursor-pointer rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary"
                          >
                            <Edit size={18} />
                          </button>
                        </td>
                      </tr>
                    ))}
              </tbody>
            </table>
            {!profiles.isPending && visibleProfiles.length === 0 && (
              <p className="p-10 text-center text-sm font-bold text-text-muted">
                Nenhum perfil encontrado.
              </p>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
