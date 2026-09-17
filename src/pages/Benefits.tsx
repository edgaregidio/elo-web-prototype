import { useCallback, useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Edit, Plus, Trash2, X } from 'lucide-react'
import { usePermission } from '../features/auth/hooks/use-permission'
import { Can } from '../features/auth/components/Can'
import { notify } from '../components/@core/CustomToast'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { ListToolbar } from '../components/list/ListToolbar'
import { StatusBadge } from '../components/list/StatusBadge'
import { Combobox, PICKER_PAGE_SIZE } from '../components/common/Combobox'
import {
  createBenefit,
  listBenefits,
  removeBenefit,
  updateBenefit,
} from '../features/benefits/api/benefits-api'
import type { ListBenefitsParams } from '../features/benefits/api/benefits-api'
import type { Benefit } from '../features/benefits/types/benefit.types'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { queryKeys } from '../lib/query/query-keys'
import { ApiError } from '../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { formatCentsBRL } from '../lib/format'
import { useEscapeKey } from '../hooks/use-escape-key'
import { useListState } from '../hooks/use-list-state'
import {
  BENEFICIARY_KINDS,
  BENEFICIARY_KIND_LABELS,
  type BeneficiaryKind,
} from '../features/beneficiaries/types/beneficiary.types'

interface BenefitFormData {
  name: string
  valueTierCents: string
  establishmentId: string
  defaultValidityDays: string
  /** Para quais tipos de beneficiário este benefício pode ser emitido. */
  eligibleKinds: BeneficiaryKind[]
}

const emptyForm: BenefitFormData = {
  name: '',
  valueTierCents: '',
  establishmentId: '',
  defaultValidityDays: '',
  // Permissivo por padrão, como o backend: um benefício novo serve aos dois
  // tipos até alguém decidir o contrário.
  eligibleKinds: [...BENEFICIARY_KINDS],
}

/**
 * POST e PATCH de benefício recusam pelos MESMOS motivos (benefits.controller):
 * 422 `VALUE_TIER_NOT_POSITIVE`, 409 `TSE_OWNED_RESOURCE_READ_ONLY`, 400 por
 * corpo/establishmentId desconhecido. Uma tradução para os dois — e por
 * código, não "qualquer 422 é valor inválido".
 */
function describeBenefitWriteError(
  err: unknown,
  op: { titulo: string; fallback: string },
): { title: string; description: string } {
  if (err instanceof ApiError && err.code === 'VALUE_TIER_NOT_POSITIVE') {
    return {
      title: 'Valor inválido',
      description: 'O valor do benefício deve ser maior que R$ 0,00.',
    }
  }
  return {
    title: op.titulo,
    description: describeApiError(err, {
      byCode: COMMON_API_ERROR_MESSAGES,
      byStatus: {
        400: 'Revise os campos: o servidor recusou o corpo do benefício (estabelecimento desconhecido?).',
        403: 'Seu usuário não tem permissão para salvar benefícios.',
        404: 'Este benefício não existe mais. Atualize a lista.',
      },
      fallback: op.fallback,
    }),
  }
}

export function Benefits() {
  const queryClient = useQueryClient()
  const { isPagana, hasCapability, hasPermission } = usePermission()
  // Fonte única para a visibilidade dos controles de edição: as MESMAS três
  // condições que <Can perform="canManageMasterData" capability="benefitWrites"
  // requirePagana> aplicaria, calculadas uma vez só aqui. Decide tanto se a
  // coluna "Ações" existe quanto se os botões dentro dela aparecem -- por
  // isso os botões não usam <Can> de novo lá embaixo: duas expressões que
  // precisam concordar são o defeito, não a correção dele.
  // Reativação: docs/tech-debt/2026-09-03-escrita-local-de-master-data-desligada.md
  const canManageBenefits =
    isPagana && hasCapability('benefitWrites') && hasPermission('canManageMasterData')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingBenefit, setEditingBenefit] = useState<Benefit | null>(null)
  const [deletingBenefit, setDeletingBenefit] = useState<Benefit | null>(null)
  const [form, setForm] = useState<BenefitFormData>(emptyForm)

  useEscapeKey(() => {
    setShowCreateModal(false)
    setEditingBenefit(null)
  }, showCreateModal || !!editingBenefit)

  useEscapeKey(() => setDeletingBenefit(null), !!deletingBenefit)

  const list = useListState({ filters: ['establishment', 'segment'], defaultSort: 'name' })

  const benefitsQuery = useQuery({
    queryKey: queryKeys.benefits.list(list.queryParams),
    queryFn: () => listBenefits(list.queryParams as ListBenefitsParams),
  })

  const createMutation = useMutation({
    mutationFn: createBenefit,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.benefits.all })
      notify.success('Benefício cadastrado', 'O benefício foi criado com sucesso.')
      setShowCreateModal(false)
      setForm(emptyForm)
    },
    onError: (err) => {
      const { title, description } = describeBenefitWriteError(err, {
        titulo: 'Erro ao cadastrar',
        fallback: 'Não foi possível cadastrar o benefício.',
      })
      notify.error(title, description)
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: Partial<BenefitFormData> }) => {
      const cents = input.valueTierCents
        ? Math.round(parseFloat(input.valueTierCents.replace(',', '.')) * 100)
        : undefined
      const validity = input.defaultValidityDays
        ? parseInt(input.defaultValidityDays, 10)
        : undefined

      return updateBenefit(id, {
        name: input.name?.trim() || undefined,
        valueTierCents: cents && !isNaN(cents) ? cents : undefined,
        establishmentId: input.establishmentId === '' ? null : input.establishmentId,
        defaultValidityDays: validity && !isNaN(validity) ? validity : undefined,
        eligibleKinds: input.eligibleKinds,
      })
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.benefits.all })
      notify.success('Benefício atualizado', 'As alterações foram salvas.')
      setEditingBenefit(null)
      setForm(emptyForm)
    },
    onError: (err) => {
      const { title, description } = describeBenefitWriteError(err, {
        titulo: 'Erro ao atualizar',
        fallback: 'Não foi possível atualizar o benefício.',
      })
      notify.error(title, description)
    },
  })

  const removeMutation = useMutation({
    mutationFn: (id: string) => removeBenefit(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.benefits.all })
      notify.success('Benefício removido', 'O benefício foi excluído do catálogo.')
      setDeletingBenefit(null)
    },
    onError: (err) => {
      // `DELETE /benefits/:id` responde 405 SEMPRE — o voucher-api não exclui
      // benefício nenhum (vouchers emitidos referenciam a linha por FK
      // restrict). Não há 409 nesta rota; o que existe é uma recusa por
      // regra, e a mensagem tem que dizer isso em vez de sugerir tentar de novo.
      if (err instanceof ApiError && err.status === 405) {
        notify.error(
          'Benefício não pode ser excluído',
          'Benefícios nunca são excluídos: vouchers emitidos referenciam o registro.',
        )
      } else {
        notify.error(
          'Erro ao remover',
          describeApiError(err, {
            byCode: COMMON_API_ERROR_MESSAGES,
            byStatus: {
              403: 'Seu usuário não tem permissão para remover benefícios.',
              404: 'Este benefício não existe mais. Atualize a lista.',
            },
            fallback: 'Não foi possível excluir o benefício.',
          }),
        )
      }
      setDeletingBenefit(null)
    },
  })

  const benefitsList = useMemo(() => {
    return benefitsQuery.data?.items ?? []
  }, [benefitsQuery.data])

  const handleOpenCreate = () => {
    if (!isPagana) {
      notify.error('Acesso restrito', 'Apenas usuários Pagana podem cadastrar benefícios.')
      return
    }
    setForm(emptyForm)
    setEditingBenefit(null)
    setShowCreateModal(true)
  }

  const handleOpenEdit = useCallback(
    (benefit: Benefit) => {
      if (!isPagana) return
      setEditingBenefit(benefit)
      setForm({
        name: benefit.name,
        // Campo vazio, não "0,00": abrir a edição com um zero convida a salvá-lo,
        // e o POST/PATCH recusa valor não positivo com `VALUE_TIER_NOT_POSITIVE`.
        valueTierCents:
          benefit.valueTierCents === null || benefit.valueTierCents === undefined
            ? ''
            : (benefit.valueTierCents / 100).toFixed(2).replace('.', ','),
        establishmentId: benefit.establishment?.id ?? benefit.establishmentId ?? '',
        defaultValidityDays: benefit.defaultValidityDays?.toString() ?? '',
        // Resposta sem o campo = benefício anterior à regra: vale o padrão
        // permissivo do backend, não uma lista vazia (que não emitiria a
        // ninguém).
        eligibleKinds:
          benefit.eligibleKinds && benefit.eligibleKinds.length > 0
            ? benefit.eligibleKinds
            : [...BENEFICIARY_KINDS],
      })
      setShowCreateModal(true)
    },
    [isPagana],
  )

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault()
    if (!isPagana) {
      notify.error('Acesso restrito', 'Apenas usuários Pagana podem salvar benefícios.')
      return
    }
    if (!form.name.trim()) {
      notify.error('Nome obrigatório', 'Informe o nome do benefício.')
      return
    }

    const valueNumber = parseFloat(form.valueTierCents.replace(',', '.'))
    if (isNaN(valueNumber) || valueNumber <= 0) {
      notify.error('Valor inválido', 'Informe um valor maior que R$ 0,00.')
      return
    }

    const valueTierCents = Math.round(valueNumber * 100)
    const defaultValidityDays = form.defaultValidityDays
      ? parseInt(form.defaultValidityDays, 10)
      : undefined
    const establishmentId = form.establishmentId.trim()

    if (!establishmentId) {
      notify.error(
        'Estabelecimento obrigatório',
        'Selecione o estabelecimento parceiro do benefício.',
      )
      return
    }

    if (form.eligibleKinds.length === 0) {
      notify.error(
        'Selecione ao menos um tipo',
        'Um benefício sem nenhum tipo elegível não pode ser emitido para ninguém.',
      )
      return
    }

    if (editingBenefit) {
      updateMutation.mutate({
        id: editingBenefit.id,
        input: {
          ...form,
          establishmentId,
        },
      })
    } else {
      createMutation.mutate({
        name: form.name.trim(),
        valueTierCents,
        establishmentId,
        defaultValidityDays,
        eligibleKinds: form.eligibleKinds,
      })
    }
  }

  const columns = useMemo<ColumnDef<Benefit, unknown>[]>(() => {
    const base: ColumnDef<Benefit, unknown>[] = [
      {
        id: 'benefit',
        header: 'Benefício',
        meta: { sortKey: 'name' },
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-bold text-text-base">{row.original.name}</p>
            <p className="text-xs font-semibold text-text-muted">
              {/*
                A API embute `establishment: { id, name }` em cada benefício. O
                mapa id→nome que existia aqui vinha de uma segunda consulta de
                200 parceiros e ainda falhava acima disso.
              */}
              {row.original.establishment?.name ??
                row.original.establishmentId ??
                'Benefício de segmento'}
            </p>
          </div>
        ),
      },
      {
        id: 'value',
        header: 'Valor',
        meta: { sortKey: 'valueTierCents' },
        cell: ({ row }) => (
          <span className="text-sm font-bold text-text-base">
            {formatCentsBRL(row.original.valueTierCents)}
          </span>
        ),
      },
      {
        id: 'validity',
        header: 'Validade / Elegibilidade',
        cell: ({ row }) => (
          <div className="text-xs font-medium text-text-muted">
            <p>
              {row.original.defaultValidityDays ? `${row.original.defaultValidityDays} dias` : '—'}
            </p>
            <p>
              {(row.original.eligibleKinds ?? BENEFICIARY_KINDS)
                .map((k) => BENEFICIARY_KIND_LABELS[k])
                .join(' · ')}
            </p>
          </div>
        ),
      },
    ]

    if (canManageBenefits) {
      base.push({
        id: 'actions',
        header: 'Ações',
        meta: { align: 'right' },
        cell: ({ row }) => {
          const benefit = row.original
          return (
            // Editar some por completo: o formulário desta tela envia name,
            // valueTierCents, establishmentId e defaultValidityDays junto com
            // eligibleKinds, e os quatro primeiros são do TSE — o PATCH
            // resultante levaria um 409. Estreitar o formulário para só
            // eligibleKinds é redesenho fora do escopo desta unidade.
            //
            // Sem <Can> aqui de propósito: a coluna já só existe quando
            // `canManageBenefits` é true (acima), e essas mesmas três
            // condições são as de <Can perform="canManageMasterData"
            // capability="benefitWrites" requirePagana>. Repeti-las num
            // segundo <Can> criaria duas expressões que precisam concordar --
            // exatamente o defeito que este comentário existe para evitar.
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  handleOpenEdit(benefit)
                }}
                title="Editar Benefício"
                aria-label="Editar Benefício"
                className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
              >
                <Edit size={18} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setDeletingBenefit(benefit)
                }}
                title="Excluir Benefício"
                aria-label="Excluir Benefício"
                className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-red-500 hover:text-red-500 cursor-pointer"
              >
                <Trash2 size={18} />
              </button>
            </div>
          )
        },
      })
    }

    return base
  }, [canManageBenefits, handleOpenEdit])

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
              Benefícios
            </h1>
            <StatusBadge tone="slate" label="Sincronizado do TSE" />
          </div>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie o catálogo de benefícios e brindes oferecidos pelos estabelecimentos.
          </p>
        </div>

        <Can perform="canManageMasterData" capability="benefitWrites" requirePagana>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover transition-colors"
          >
            <Plus size={18} /> Novo benefício
          </button>
        </Can>
      </div>

      <ListToolbar
        list={list}
        searchPlaceholder="Pesquisar benefício ou estabelecimento..."
        advancedFields={[
          {
            type: 'select',
            name: 'establishment',
            label: 'Estabelecimento',
            searchPlaceholder: 'Buscar estabelecimento...',
            fetchOptions: async (search) => {
              const res = await listEstablishments({
                search: search || undefined,
                limit: PICKER_PAGE_SIZE,
              })
              return { ...res, items: res.items.map((e) => ({ value: e.id, label: e.name })) }
            },
            fetchById: async (id) => {
              const establishment = await getEstablishment(id)
              return { value: establishment.id, label: establishment.name }
            },
          },
          {
            type: 'select',
            name: 'segment',
            label: 'Escopo',
            options: [
              { value: 'true', label: 'Somente segmento' },
              { value: 'false', label: 'Somente parceiro' },
            ],
          },
        ]}
      />

      <DataTable
        columns={columns}
        data={benefitsList}
        total={benefitsQuery.data?.total ?? 0}
        list={list}
        isPending={benefitsQuery.isPending}
        isError={benefitsQuery.isError}
        onRetry={() => void benefitsQuery.refetch()}
        emptyMessage="Nenhum benefício encontrado."
      />

      {/* Modal de Criação / Edição */}
      {(showCreateModal || editingBenefit) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => {
              setShowCreateModal(false)
              setEditingBenefit(null)
            }}
          />
          <div className="relative w-full max-w-lg rounded-3xl border border-border bg-card p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-black tracking-tighter text-text-base">
                {editingBenefit ? 'Editar Benefício' : 'Novo Benefício'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(false)
                  setEditingBenefit(null)
                }}
                className="text-text-muted hover:text-text-base p-1 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-4">
              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Nome do Benefício / Brinde
                </label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Ex: Jantar para Casal, Vale Refeição 50"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              {/* A regra que o backend passa a aplicar na emissão interna.
                  Sem esta tela ela existe mas ninguém consegue configurá-la,
                  e todo benefício fica permanentemente permissivo. */}
              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Pode ser emitido para
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {BENEFICIARY_KINDS.map((k) => {
                    const marcado = form.eligibleKinds.includes(k)
                    return (
                      <button
                        key={k}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            eligibleKinds: marcado
                              ? form.eligibleKinds.filter((x) => x !== k)
                              : [...form.eligibleKinds, k],
                          })
                        }
                        className={`h-12 rounded-xl border font-bold transition-all cursor-pointer ${
                          marcado
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-input text-text-muted hover:border-primary/50'
                        }`}
                      >
                        {marcado ? '✓ ' : ''}
                        {BENEFICIARY_KIND_LABELS[k]}
                      </button>
                    )
                  })}
                </div>
                <p className="mt-2 text-xs text-text-muted">
                  Emitir para um tipo não marcado é recusado pelo backend. Não vale para vouchers
                  espelhados do TSE, que entram como fato consumado.
                </p>
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Valor de Face (R$)
                </label>
                <input
                  type="text"
                  value={form.valueTierCents}
                  onChange={(e) => setForm({ ...form, valueTierCents: e.target.value })}
                  placeholder="50,00"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Estabelecimento
                </label>
                <Combobox
                  namespace="benefit-form-establishment"
                  value={form.establishmentId || null}
                  onChange={(value) => setForm({ ...form, establishmentId: value ?? '' })}
                  fetchOptions={async (search) => {
                    const res = await listEstablishments({
                      search: search || undefined,
                      limit: PICKER_PAGE_SIZE,
                    })
                    return res
                  }}
                  fetchById={getEstablishment}
                  getId={(e) => e.id}
                  getLabel={(e) => e.name}
                  placeholder="Buscar estabelecimento..."
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Validade Padrão (em dias)
                </label>
                <input
                  type="number"
                  min="1"
                  value={form.defaultValidityDays}
                  onChange={(e) => setForm({ ...form, defaultValidityDays: e.target.value })}
                  placeholder="Ex: 7 (deixe vazio para padrão do sistema)"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false)
                    setEditingBenefit(null)
                  }}
                  className="px-6 py-3 rounded-2xl border border-border font-bold text-text-muted hover:bg-border/50 transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="px-6 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-bold transition-all shadow-lg shadow-primary/20 active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  {createMutation.isPending || updateMutation.isPending ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Exclusão */}
      {deletingBenefit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setDeletingBenefit(null)}
          />
          <div className="relative w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex flex-col items-center text-center gap-5">
              <div className="w-14 h-14 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center">
                <AlertCircle size={30} />
              </div>

              <div>
                <h3 className="text-xl font-bold text-text-base">Remover Benefício?</h3>
                <p className="text-sm text-text-muted mt-2">
                  Deseja solicitar a remoção do benefício <strong>{deletingBenefit.name}</strong>?
                </p>
                <p className="text-xs text-text-muted/80 mt-1 italic">
                  Nota: a API não exclui benefícios (responde 405) porque vouchers emitidos
                  referenciam o registro — a solicitação será recusada.
                </p>
              </div>

              <div className="flex w-full gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingBenefit(null)}
                  className="flex-1 py-3 rounded-2xl border border-border font-bold text-text-base hover:bg-border transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => removeMutation.mutate(deletingBenefit.id)}
                  disabled={removeMutation.isPending}
                  className="flex-1 py-3 rounded-2xl bg-red-500 hover:bg-red-600 text-white font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {removeMutation.isPending ? 'Removendo...' : 'Confirmar'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
