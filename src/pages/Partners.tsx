import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, CheckCircle, MapPin, Plus, Power, Search, Store, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { notify } from '../components/@core/CustomToast'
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
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<PartnerStatus>('Ativo')
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState<CreateEstablishmentInput>(emptyForm)
  const [statusTarget, setStatusTarget] = useState<Establishment | null>(null)

  const establishmentsQuery = useQuery({
    queryKey: queryKeys.establishments.list(),
    queryFn: listEstablishments,
  })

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
      notify.success(updated.active ? 'Parceiro ativado' : 'Parceiro desativado')
    },
    onError: () => notify.error('Falha ao alterar status do parceiro'),
  })

  const filteredPartners = useMemo(() => {
    const normalize = (text: string) =>
      text
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
    const search = normalize(searchTerm)

    return (establishmentsQuery.data ?? [])
      .filter((partner) => {
        const matchesStatus =
          statusFilter === 'Todos' || partner.active === (statusFilter === 'Ativo')
        const matchesSearch =
          !search ||
          normalize(partner.name).includes(search) ||
          normalize(partner.city).includes(search) ||
          normalize(partner.document).includes(search)
        return matchesStatus && matchesSearch
      })
      .sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name))
  }, [establishmentsQuery.data, searchTerm, statusFilter])

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    createMutation.mutate({
      ...form,
      name: form.name.trim(),
      document: form.document.trim(),
      city: form.city.trim(),
      segment: form.segment.trim(),
      pixKey: form.pixKey?.trim() || undefined,
    })
  }

  const handleOpenDetails = (establishmentId: string) => {
    navigate(`/partners/${establishmentId}`)
  }

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Parceiros
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie os estabelecimentos parceiros.
          </p>
        </div>
        <button
          onClick={() => setShowCreate(true)}
          className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover"
        >
          <Plus size={18} /> Novo parceiro
        </button>
      </div>

      <div className="flex flex-col lg:flex-row gap-4">
        <div className="relative group flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={20} />
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Nome, cidade ou CNPJ..."
            className="w-full bg-card/50 border border-border rounded-2xl py-4 pl-12 pr-4 outline-none focus:border-primary text-sm text-text-base"
          />
        </div>
        <div className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl">
          {(['Todos', 'Ativo', 'Inativo'] as PartnerStatus[]).map((filter) => (
            <button
              key={filter}
              onClick={() => setStatusFilter(filter)}
              className={`px-4 py-2 rounded-xl text-xs font-bold ${statusFilter === filter ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'}`}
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
              Não foi possível carregar os parceiros.
            </p>
            <button
              onClick={() => void establishmentsQuery.refetch()}
              className="mt-3 text-sm font-black text-primary"
            >
              Tentar novamente
            </button>
          </div>
        )}
        {establishmentsQuery.isSuccess && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left">
              <thead className="bg-page/60 border-b border-border">
                <tr>
                  {['Estabelecimento', 'CNPJ', 'Segmento', 'Chave Pix', 'Status', 'Ações'].map(
                    (label) => (
                      <th
                        key={label}
                        className={`px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted ${
                          label === 'Ações' ? 'text-right' : ''
                        }`}
                      >
                        {label}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {filteredPartners.map((partner) => (
                  <tr
                    key={partner.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleOpenDetails(partner.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        handleOpenDetails(partner.id)
                      }
                    }}
                    className="hover:bg-primary/5 cursor-pointer focus:outline-none focus:bg-primary/5"
                  >
                    <td className="px-6 py-5">
                      <div className="flex items-center gap-3">
                        <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <Store size={18} />
                        </div>
                        <div>
                          <p className="font-black text-text-base">{partner.name}</p>
                          <p className="flex items-center gap-1 mt-1 text-xs text-text-muted">
                            <MapPin size={12} />
                            {partner.city}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                      {partner.document}
                    </td>
                    <td className="px-6 py-5 text-sm font-bold text-text-base">
                      {partner.segment}
                    </td>
                    <td className="px-6 py-5 text-sm text-text-muted">{partner.pixKey ?? '—'}</td>
                    <td className="px-6 py-5">
                      <span
                        className={`rounded-lg px-3 py-1.5 text-[10px] font-black uppercase ${partner.active ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'}`}
                      >
                        {partner.active ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-6 py-5 text-right">
                      <button
                        type="button"
                        onClick={(event) => {
                          event.stopPropagation()
                          setStatusTarget(partner)
                        }}
                        title={partner.active ? 'Desativar Parceiro' : 'Ativar Parceiro'}
                        className={`rounded-xl border border-border p-2 transition-colors cursor-pointer ${
                          partner.active
                            ? 'text-text-muted hover:border-red-500 hover:text-red-500'
                            : 'text-text-muted hover:border-green-500 hover:text-green-500'
                        }`}
                      >
                        {partner.active ? <Power size={18} /> : <CheckCircle size={18} />}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filteredPartners.length === 0 && (
              <p className="p-10 text-center text-sm font-bold text-text-muted">
                Nenhum parceiro encontrado.
              </p>
            )}
          </div>
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-xl rounded-[28px] border border-border bg-card p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-2xl font-black text-text-base">Novo parceiro</h2>
                <p className="text-sm text-text-muted">Cadastre os dados do estabelecimento.</p>
              </div>
              <button type="button" onClick={() => setShowCreate(false)} aria-label="Fechar">
                <X />
              </button>
            </div>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(
                [
                  ['name', 'Nome', 'Churrascaria Boi na Brasa'],
                  ['document', 'CNPJ', '11.222.333/0001-44'],
                  ['city', 'Cidade', 'Goiânia'],
                  ['segment', 'Segmento', 'RESTAURANT'],
                  ['pixKey', 'Chave Pix', 'pix@empresa.com'],
                ] as const
              ).map(([field, label, placeholder]) => (
                <label key={field} className={field === 'name' ? 'sm:col-span-2' : ''}>
                  <span className="text-xs font-black uppercase text-text-muted">{label}</span>
                  <input
                    required={field !== 'pixKey'}
                    value={form[field] ?? ''}
                    onChange={(event) =>
                      setForm((current) => ({ ...current, [field]: event.target.value }))
                    }
                    placeholder={placeholder}
                    className="mt-2 w-full rounded-xl border border-border bg-page px-4 py-3 text-sm text-text-base outline-none focus:border-primary"
                  />
                </label>
              ))}
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="rounded-xl border border-border px-5 py-3 text-sm font-bold text-text-base"
              >
                Cancelar
              </button>
              <button
                disabled={createMutation.isPending}
                className="rounded-xl bg-primary px-5 py-3 text-sm font-black text-white disabled:opacity-50"
              >
                {createMutation.isPending ? 'Salvando...' : 'Criar parceiro'}
              </button>
            </div>
          </form>
        </div>
      )}

      {statusTarget && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-[32px] border border-border bg-card p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
            <div className="flex items-start justify-between gap-4">
              <div
                className={`flex size-12 items-center justify-center rounded-2xl ${statusTarget.active ? 'bg-red-500/10 text-red-500' : 'bg-green-500/10 text-green-500'}`}
              >
                <AlertCircle size={24} />
              </div>
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                aria-label="Fechar"
                className="p-2 text-text-muted hover:text-primary"
              >
                <X size={18} />
              </button>
            </div>
            <h3 className="mt-5 text-2xl font-black tracking-tighter text-text-base">
              {statusTarget.active ? 'Desativar' : 'Ativar'} empreendimento?
            </h3>
            <p className="mt-2 text-sm font-medium leading-relaxed text-text-muted">
              Confirme a alteração de status de{' '}
              <strong className="text-text-base">{statusTarget.name}</strong>.{' '}
              {statusTarget.active && 'O registro e seu histórico não serão excluídos.'}
            </p>
            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setStatusTarget(null)}
                className="rounded-2xl border border-border px-5 py-3 text-xs font-black uppercase text-text-base"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={statusMutation.isPending}
                onClick={() => statusMutation.mutate(statusTarget)}
                className={`rounded-2xl px-5 py-3 text-xs font-black uppercase text-white disabled:opacity-50 ${statusTarget.active ? 'bg-red-600' : 'bg-green-600'}`}
              >
                {statusMutation.isPending
                  ? 'Salvando...'
                  : statusTarget.active
                    ? 'Desativar'
                    : 'Ativar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
