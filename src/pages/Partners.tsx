import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, MapPin, Play, Plus, Power, Search, Store, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { usePermission } from '../features/auth/hooks/use-permission'
import { Can } from '../features/auth/components/Can'
import { notify } from '../components/@core/CustomToast'
import { PaginationControl } from '../components/common/PaginationControl'
import {
  createEstablishment,
  deactivateEstablishment,
  listEstablishments,
  updateEstablishment,
} from '../features/establishments/api/establishments-api'
import type {
  CreateEstablishmentInput,
  Establishment,
} from '../features/establishments/types/establishment.types'
import { queryKeys } from '../lib/query/query-keys'
import { useEscapeKey } from '../hooks/use-escape-key'

type PartnerStatus = 'Todos' | 'Ativo' | 'Inativo'

const emptyForm: CreateEstablishmentInput = {
  name: '',
  document: '',
  city: '',
  segment: '',
  pixKey: '',
}

export function Partners() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { isPagana } = usePermission()
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<PartnerStatus>('Ativo')
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState<CreateEstablishmentInput>(emptyForm)
  const [statusTarget, setStatusTarget] = useState<Establishment | null>(null)

  useEscapeKey(() => setShowCreate(false), showCreate)
  useEscapeKey(() => setStatusTarget(null), !!statusTarget)

  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)

  const queryParams = useMemo(() => {
    return {
      limit,
      offset: (page - 1) * limit,
      search: searchTerm.trim() || undefined,
      active: statusFilter === 'Todos' ? undefined : statusFilter === 'Ativo',
    }
  }, [page, limit, searchTerm, statusFilter])

  const establishmentsQuery = useQuery({
    queryKey: queryKeys.establishments.list(queryParams),
    queryFn: () => listEstablishments(queryParams),
  })

  const partnersList = establishmentsQuery.data?.items ?? []
  const totalPartners = establishmentsQuery.data?.total ?? 0

  const createMutation = useMutation({
    mutationFn: createEstablishment,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.establishments.all })
      setForm(emptyForm)
      setShowCreate(false)
      notify.success('Parceiro criado', 'O estabelecimento foi cadastrado com sucesso.')
    },
    onError: () => notify.error('Falha ao criar parceiro', 'Revise os dados e tente novamente.'),
  })

  const statusMutation = useMutation({
    mutationFn: (partner: Establishment) =>
      partner.active
        ? deactivateEstablishment(partner.id)
        : updateEstablishment(partner.id, { active: true }),
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.establishments.all })
      setStatusTarget(null)
      notify.success(
        `Parceiro ${updated.active ? 'ativado' : 'desativado'}`,
        `O status do parceiro ${updated.name} foi atualizado.`,
      )
    },
    onError: () =>
      notify.error('Erro de atualização', 'Não foi possível alterar o status do parceiro.'),
  })

  const handleSearchChange = (value: string) => {
    setSearchTerm(value)
    setPage(1)
  }

  const handleStatusFilterChange = (filter: PartnerStatus) => {
    setStatusFilter(filter)
    setPage(1)
  }

  const handleLimitChange = (newLimit: number) => {
    setLimit(newLimit)
    setPage(1)
  }

  const handleCreateSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!isPagana) {
      notify.error('Acesso restrito', 'Apenas usuários Pagana podem criar parceiros.')
      return
    }
    if (!form.name || !form.document || !form.city || !form.segment) {
      notify.error('Campos obrigatórios', 'Preencha Nome, Documento, Cidade e Segmento.')
      return
    }

    createMutation.mutate({
      name: form.name.trim(),
      document: form.document.trim(),
      city: form.city.trim(),
      segment: form.segment.trim().toUpperCase(),
      pixKey: form.pixKey?.trim() || undefined,
    })
  }

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Parceiros Credenciados
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie os estabelecimentos parceiros e seus status de acesso.
          </p>
        </div>

        <Can perform="canManageMasterData" requirePagana>
          <button
            type="button"
            onClick={() => setShowCreate(true)}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover transition-colors"
          >
            <Plus size={18} /> Novo parceiro
          </button>
        </Can>
      </div>

      <div className="flex flex-col lg:flex-row gap-4">
        <div className="relative group flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={20} />
          <input
            value={searchTerm}
            onChange={(e) => handleSearchChange(e.target.value)}
            placeholder="Nome, documento, cidade ou segmento..."
            className="w-full bg-card/50 border border-border rounded-2xl py-4 pl-12 pr-4 outline-none focus:border-primary text-sm text-text-base"
          />
        </div>
        <div className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl">
          {(['Todos', 'Ativo', 'Inativo'] as PartnerStatus[]).map((filter) => (
            <button
              key={filter}
              onClick={() => handleStatusFilterChange(filter)}
              className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors ${
                statusFilter === filter
                  ? 'bg-primary text-white'
                  : 'text-text-muted hover:bg-primary/10'
              }`}
            >
              {filter}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-[28px] border border-border bg-card/40 shadow-sm">
        {establishmentsQuery.isPending && (
          <p className="p-10 text-center text-sm font-bold text-text-muted">
            Carregando parceiros...
          </p>
        )}

        {establishmentsQuery.isError && (
          <div className="p-10 text-center">
            <p className="text-sm font-bold text-red-500">
              Não foi possível carregar os estabelecimentos.
            </p>
            <button
              type="button"
              onClick={() => void establishmentsQuery.refetch()}
              className="mt-3 text-sm font-black text-primary"
            >
              Tentar novamente
            </button>
          </div>
        )}

        {establishmentsQuery.isSuccess && (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left">
                <thead className="bg-page/60 border-b border-border">
                  <tr>
                    {[
                      'Parceiro',
                      'Documento',
                      'Cidade / UF',
                      'Segmento',
                      'Status',
                      ...(isPagana ? ['Ações'] : []),
                    ].map((label) => (
                      <th
                        key={label}
                        className="px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted"
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {partnersList.map((partner) => (
                    <tr
                      key={partner.id}
                      className="hover:bg-primary/5 transition-colors cursor-pointer"
                      onClick={() => navigate(`/partners/${partner.id}`)}
                    >
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <Store size={18} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-black text-text-base truncate">{partner.name}</p>
                            <p className="mt-0.5 text-xs text-text-muted font-medium truncate">
                              ID: {partner.id}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                        {partner.document || '—'}
                      </td>

                      <td className="px-6 py-5 text-sm font-bold text-text-base">
                        <div className="flex items-center gap-2">
                          <MapPin size={15} className="shrink-0 text-text-muted" />
                          <span className="truncate">{partner.city || '—'}</span>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                        {partner.segment || '—'}
                      </td>

                      <td className="px-6 py-5">
                        <span
                          className={`rounded-lg px-3 py-1.5 text-[10px] font-black uppercase ${
                            partner.active
                              ? 'bg-green-500/10 text-green-500'
                              : 'bg-red-500/10 text-red-500'
                          }`}
                        >
                          {partner.active ? 'Ativo' : 'Inativo'}
                        </span>
                      </td>

                      {isPagana && (
                        <td className="px-6 py-5" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => setStatusTarget(partner)}
                            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                              partner.active
                                ? 'bg-red-500/10 text-red-500 hover:bg-red-500/20'
                                : 'bg-green-500/10 text-green-500 hover:bg-green-500/20'
                            }`}
                          >
                            {partner.active ? <Power size={14} /> : <Play size={14} />}
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {partnersList.length === 0 && (
                <p className="p-10 text-center text-sm font-bold text-text-muted">
                  Nenhum parceiro encontrado.
                </p>
              )}
            </div>

            <PaginationControl
              total={totalPartners}
              page={page}
              limit={limit}
              onPageChange={setPage}
              onLimitChange={handleLimitChange}
            />
          </>
        )}
      </div>

      {/* Modal Criar Parceiro */}
      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-6 md:p-8 shadow-2xl space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-black uppercase tracking-tighter text-text-base">
                  Novo Parceiro Credenciado
                </h2>
                <p className="text-xs text-text-muted font-medium mt-1">
                  Cadastre um novo estabelecimento comercial na rede.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="size-8 rounded-xl bg-input flex items-center justify-center text-text-muted hover:text-text-base"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">
                  Nome do Estabelecimento *
                </label>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex: Restaurante Sabor Caipira"
                  className="w-full bg-input border border-border rounded-xl px-4 py-3 text-sm text-text-base outline-none focus:border-primary"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">
                    Documento (CNPJ/CPF) *
                  </label>
                  <input
                    required
                    value={form.document}
                    onChange={(e) => setForm({ ...form, document: e.target.value })}
                    placeholder="00.000.000/0001-00"
                    className="w-full bg-input border border-border rounded-xl px-4 py-3 text-sm text-text-base outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">
                    Cidade / UF *
                  </label>
                  <input
                    required
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder="Caldas Novas - GO"
                    className="w-full bg-input border border-border rounded-xl px-4 py-3 text-sm text-text-base outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">
                    Segmento *
                  </label>
                  <input
                    required
                    value={form.segment}
                    onChange={(e) => setForm({ ...form, segment: e.target.value })}
                    placeholder="Ex: RESTAURANT, HOTEL"
                    className="w-full bg-input border border-border rounded-xl px-4 py-3 text-sm text-text-base outline-none focus:border-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-text-muted mb-1.5">
                    Chave PIX
                  </label>
                  <input
                    value={form.pixKey ?? ''}
                    onChange={(e) => setForm({ ...form, pixKey: e.target.value })}
                    placeholder="E-mail, CNPJ ou aleatória"
                    className="w-full bg-input border border-border rounded-xl px-4 py-3 text-sm text-text-base outline-none focus:border-primary"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-border">
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-5 py-2.5 rounded-xl border border-border text-xs font-bold text-text-muted hover:bg-input"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending}
                  className="px-5 py-2.5 rounded-xl bg-primary text-xs font-bold text-white hover:bg-primary-hover disabled:opacity-50"
                >
                  {createMutation.isPending ? 'Salvando...' : 'Salvar parceiro'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Confirmar Alteração de Status */}
      {statusTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="w-full max-w-md rounded-3xl border border-border bg-card p-6 shadow-2xl space-y-4 text-center">
            <div className="mx-auto size-12 rounded-2xl bg-amber-500/10 text-amber-500 flex items-center justify-center">
              <AlertCircle size={24} />
            </div>

            <h3 className="text-lg font-black uppercase tracking-tighter text-text-base">
              {statusTarget.active ? 'Desativar Parceiro' : 'Ativar Parceiro'}
            </h3>

            <p className="text-xs text-text-muted leading-relaxed">
              Tem certeza de que deseja {statusTarget.active ? 'desativar' : 'ativar'} o acesso do
              parceiro <strong className="text-text-base">{statusTarget.name}</strong>?
            </p>

            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                className="px-5 py-2.5 rounded-xl border border-border text-xs font-bold text-text-muted hover:bg-input"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={statusMutation.isPending}
                onClick={() => statusMutation.mutate(statusTarget)}
                className={`px-5 py-2.5 rounded-xl text-xs font-bold text-white transition-colors ${
                  statusTarget.active
                    ? 'bg-red-500 hover:bg-red-600'
                    : 'bg-green-500 hover:bg-green-600'
                }`}
              >
                {statusMutation.isPending ? 'Processando...' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
