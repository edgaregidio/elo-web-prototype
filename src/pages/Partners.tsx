import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Play, Plus, Power, X } from 'lucide-react'
import { usePermission } from '../features/auth/hooks/use-permission'
import { Can } from '../features/auth/components/Can'
import { useWorkContext } from '../features/context/use-work-context'
import { withCompany } from '../features/context/with-company'
import { notify } from '../components/@core/CustomToast'
import { PageHeader } from '../components/@core/PageHeader'
import { TruncatedText } from '../components/common/TruncatedText'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { LIST_IDS } from '../components/list/list-ids'
import { ListToolbar } from '../components/list/ListToolbar'
import { PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { StatusBadge } from '../components/list/StatusBadge'
import {
  createEstablishment,
  deactivateEstablishment,
  listEstablishments,
  updateEstablishment,
  listEstablishmentCities,
  listEstablishmentSegments,
} from '../features/establishments/api/establishments-api'
import type {
  CreateEstablishmentInput,
  Establishment,
} from '../features/establishments/types/establishment.types'
import type { ListEstablishmentsParams } from '../features/establishments/api/establishments-api'
import { queryKeys } from '../lib/query/query-keys'
import { useEscapeKey } from '../hooks/use-escape-key'
import { useListState } from '../hooks/use-list-state'

const emptyForm: CreateEstablishmentInput = {
  name: '',
  document: '',
  city: '',
  segment: '',
}

export function Partners() {
  const queryClient = useQueryClient()
  const { isPagana, hasPermission, hasCapability } = usePermission()
  // Só uma escolha desta sessão vai no link (mesma regra do `contextHref`).
  const { companyId, companyExplicit } = useWorkContext()
  // Mesmo gate do botão de ativar/desativar na coluna Ações, abaixo — espelha
  // o `<Can perform="canManageMasterData" capability="establishmentWrites"
  // requirePagana>`, porque a condição da coluna (`meta.interactive`) precisa
  // do booleano fora do JSX (achado 4 do round 3).
  const canToggleStatus =
    isPagana && hasPermission('canManageMasterData') && hasCapability('establishmentWrites')
  const [showCreate, setShowCreate] = useState(false)
  const [form, setForm] = useState<CreateEstablishmentInput>(emptyForm)
  const [statusTarget, setStatusTarget] = useState<Establishment | null>(null)

  useEscapeKey(() => setShowCreate(false), showCreate)
  useEscapeKey(() => setStatusTarget(null), !!statusTarget)

  const list = useListState({
    filters: ['active', 'city', 'segment'],
    defaults: { active: 'true' },
    quickFilters: ['active'],
    defaultSort: 'name',
  })

  // The sentinel 'ALL' exists only for the UI (the "Todos" tab needs an
  // explicit value to beat the 'true' default); the API doesn't know that
  // value — absence of the param already means "todos os status". Mirrors
  // Vouchers.tsx/Users.tsx's identical 'status'/'active' handling.
  const apiParams = useMemo(() => {
    const params = { ...list.queryParams }
    if (params.active === 'ALL') delete params.active
    return params
  }, [list.queryParams])

  const establishmentsQuery = useQuery({
    queryKey: queryKeys.establishments.list(apiParams),
    queryFn: () => listEstablishments(apiParams as ListEstablishmentsParams),
  })

  const createMutation = useMutation({
    mutationFn: createEstablishment,
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.establishments.all })
      setForm(emptyForm)
      setShowCreate(false)
      notify.success('Parceiro criado', 'O estabelecimento foi cadastrado com sucesso.')
    },
    onError: (err) =>
      notify.error(
        'Falha ao criar parceiro',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: {
            400: 'Revise os dados: o servidor recusou o corpo do cadastro.',
            403: 'Seu usuário não tem permissão para criar parceiros.',
          },
          fallback: 'Não foi possível criar o parceiro. Tente novamente em instantes.',
        }),
      ),
  })

  const statusMutation = useMutation({
    mutationFn: (partner: Establishment) =>
      partner.active
        ? deactivateEstablishment(partner.id)
        : updateEstablishment(partner.id, { active: true }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (updated) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.establishments.all })
      setStatusTarget(null)
      notify.success(
        `Parceiro ${updated.active ? 'ativado' : 'desativado'}`,
        `O status do parceiro ${updated.name} foi atualizado.`,
      )
    },
    onError: (err) =>
      notify.error(
        'Erro de atualização',
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            // Nesta rota o 409 tem DUAS causas com o mesmo código (capability
            // desligada, ou a linha é espelho do TSE e `active` pertence a
            // ele) — nos dois casos a ação do operador é a mesma: no TSE.
            TSE_OWNED_RESOURCE_READ_ONLY:
              'Este parceiro é espelhado do TSE: ative ou desative o cadastro no TSE.',
          },
          byStatus: {
            403: 'Seu usuário não tem permissão para alterar o status de parceiros.',
            404: 'Este parceiro não existe mais. Atualize a lista.',
          },
          fallback: 'Não foi possível alterar o status do parceiro.',
        }),
      ),
  })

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
    })
  }

  const columns = useMemo<ColumnDef<Establishment, unknown>[]>(
    () => [
      {
        id: 'partner',
        header: 'Parceiro',
        meta: { sortKey: 'name', cardRole: 'title', priority: 'high' },
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-bold text-text-base">
              <TruncatedText value={row.original.name} />
            </p>
            <p className="text-xs font-semibold text-text-muted font-mono">
              {row.original.document || '—'}
            </p>
          </div>
        ),
      },
      {
        id: 'city',
        header: 'Cidade',
        meta: { sortKey: 'city' },
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-text-muted">
            <TruncatedText value={row.original.city || '—'} />
          </span>
        ),
      },
      {
        id: 'segment',
        header: 'Segmento',
        // Classificação secundária do parceiro (nome/cidade já identificam a
        // linha): some primeiro em telas estreitas (PP-470).
        meta: { priority: 'low' },
        cell: ({ row }) => (
          <span className="text-sm font-bold text-text-base">
            <TruncatedText value={row.original.segment || '—'} />
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        meta: { cardRole: 'highlight' },
        cell: ({ row }) => (
          <StatusBadge
            tone={row.original.active ? 'green' : 'red'}
            label={row.original.active ? 'Ativo' : 'Inativo'}
          />
        ),
      },
      {
        id: 'actions',
        header: 'Ações',
        // `interactive` tira esta coluna de hospedar o Link da linha e marca
        // a própria `<td>` com `data-row-ignore` (DataTable.tsx) — sem isto,
        // errar o botão por poucos pixels navegava para o detalhe (PP-101,
        // revisão #88, achado 5 do round 2). Só quando `canToggleStatus`
        // (achado 4 do round 3): quem não vê o botão de ativar/desativar não
        // deve herdar uma faixa morta com cursor de mão na linha inteira.
        meta: { align: 'right', interactive: canToggleStatus, essential: true, cardRole: 'actions' },
        cell: ({ row }) => (
          <div className="inline-flex items-center gap-2">
            <Can perform="canManageMasterData" capability="establishmentWrites" requirePagana>
              <button
                type="button"
                onClick={() => setStatusTarget(row.original)}
                title={row.original.active ? 'Desativar parceiro' : 'Ativar parceiro'}
                aria-label={row.original.active ? 'Desativar parceiro' : 'Ativar parceiro'}
                className={`inline-flex items-center gap-1.5 rounded-xl p-2 text-xs font-bold transition-colors cursor-pointer ${
                  row.original.active
                    ? 'bg-red-500/10 text-red-500 hover:bg-red-500/20'
                    : 'bg-green-500/10 text-green-500 hover:bg-green-500/20'
                }`}
              >
                {row.original.active ? <Power size={14} /> : <Play size={14} />}
              </button>
            </Can>
          </div>
        ),
      },
    ],
    [canToggleStatus],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1">
      <PageHeader
        breadcrumb={[{ label: 'Início', to: '/' }, { label: 'Parceiros' }]}
        title="Parceiros"
        subtitle="Gerencie os estabelecimentos parceiros e seus status de acesso."
        // Constante hoje: todo parceiro é espelho do TSE. Vira condicional
        // quando o Elo passar a ter parceiros criados localmente.
        // Reativação: docs/tech-debt/2026-09-03-escrita-local-de-master-data-desligada.md
        badges={<StatusBadge tone="slate" label="Sincronizado do TSE" />}
        primaryAction={
          <Can perform="canManageMasterData" capability="establishmentWrites" requirePagana>
            <button
              type="button"
              onClick={() => setShowCreate(true)}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover transition-colors"
            >
              <Plus size={18} /> Novo parceiro
            </button>
          </Can>
        }
      />

      <ListToolbar
        list={list}
        searchPlaceholder="Nome, documento, cidade ou segmento..."
        quickFilters={
          <div className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl overflow-x-auto">
            {[
              { id: 'ALL', label: 'Todos' },
              { id: 'true', label: 'Ativo' },
              { id: 'false', label: 'Inativo' },
            ].map((tab) => {
              const isActive = (list.filters.active ?? 'true') === tab.id
              return (
                <button
                  key={tab.label}
                  type="button"
                  onClick={() => list.setFilter('active', tab.id)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    isActive ? 'bg-primary text-white' : 'text-text-muted hover:bg-primary/10'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        }
        advancedFields={[
          // Pickers e nao caixas de texto: `/establishments?city=` casa por
          // IGUALDADE EXATA, entao digitar `sao paulo` nunca acharia
          // `Sao Paulo` -- e a tela nao dizia por que. Escolher de uma lista faz
          // a igualdade exata virar o comportamento certo.
          {
            type: 'select' as const,
            name: 'city',
            label: 'Cidade',
            searchPlaceholder: 'Buscar cidade...',
            fetchOptions: async (search: string) => {
              const res = await listEstablishmentCities({
                search: search || undefined,
                limit: PICKER_PAGE_SIZE,
              })
              return { ...res, items: res.items.map((c) => ({ value: c, label: c })) }
            },
            // O valor E o rotulo, entao resolver nao precisa de ida ao servidor.
            fetchById: async (value: string) => ({ value, label: value }),
          },
          {
            type: 'select' as const,
            name: 'segment',
            label: 'Segmento',
            searchPlaceholder: 'Buscar segmento...',
            fetchOptions: async (search: string) => {
              const res = await listEstablishmentSegments({
                search: search || undefined,
                limit: PICKER_PAGE_SIZE,
              })
              return { ...res, items: res.items.map((seg) => ({ value: seg, label: seg })) }
            },
            fetchById: async (value: string) => ({ value, label: value }),
          },
        ]}
      />

      <DataTable
        columns={columns}
        listId={LIST_IDS.partners}
        data={establishmentsQuery.data?.items ?? []}
        total={establishmentsQuery.data?.total ?? 0}
        list={list}
        isPending={establishmentsQuery.isPending}
        isError={establishmentsQuery.isError}
        onRetry={() => void establishmentsQuery.refetch()}
        emptyMessage="Nenhum parceiro encontrado."
        // `withCompany` (PP-98), como o `GlobalSearch` já faz: abrir o
        // parceiro em nova aba (Ctrl/Cmd/middle-click) não deve perder a
        // empresa escolhida nesta aba — a aba nova começa sem `sessionCompany`
        // e cairia no localStorage (que pode estar desatualizado) ou na
        // primeira empresa (PP-101, revisão #88, achado 3 do round 3).
        getRowHref={(partner) =>
          withCompany(`/parceiros/${partner.id}`, companyExplicit ? companyId : null)
        }
      />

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
      <Can perform="canManageMasterData" capability="establishmentWrites" requirePagana>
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
      </Can>
    </div>
  )
}
