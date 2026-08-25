import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Calendar, Edit, Gift, Plus, Search, Trash2, X } from 'lucide-react'
import { useAuth } from '../features/auth/context/use-auth'
import { usePermission } from '../features/auth/hooks/use-permission'
import { notify } from '../components/@core/CustomToast'
import { PaginationControl } from '../components/common/PaginationControl'
import {
  createBenefit,
  listBenefits,
  removeBenefit,
  updateBenefit,
} from '../features/benefits/api/benefits-api'
import type { Benefit } from '../features/benefits/types/benefit.types'
import { listEstablishments } from '../features/establishments/api/establishments-api'
import { queryKeys } from '../lib/query/query-keys'
import { ApiError } from '../lib/api/api-error'
import { useEscapeKey } from '../hooks/use-escape-key'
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

export function Benefits() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const isPagana = Boolean(user?.pagana)
  const [searchTerm, setSearchTerm] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingBenefit, setEditingBenefit] = useState<Benefit | null>(null)
  const [deletingBenefit, setDeletingBenefit] = useState<Benefit | null>(null)
  const [form, setForm] = useState<BenefitFormData>(emptyForm)

  useEscapeKey(() => {
    setShowCreateModal(false)
    setEditingBenefit(null)
  }, showCreateModal || !!editingBenefit)

  useEscapeKey(() => setDeletingBenefit(null), !!deletingBenefit)

  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)

  const queryParams = useMemo(() => {
    return {
      limit,
      offset: (page - 1) * limit,
      search: searchTerm.trim() || undefined,
    }
  }, [page, limit, searchTerm])

  const { hasPermission } = usePermission()

  const benefitsQuery = useQuery({
    queryKey: queryKeys.benefits.list(queryParams),
    queryFn: () => listBenefits(queryParams),
  })

  const establishmentsQuery = useQuery({
    queryKey: queryKeys.establishments.list(),
    queryFn: () => listEstablishments(),
    enabled: hasPermission('canManageMasterData'),
  })

  const establishmentNameById = useMemo(() => {
    if (!establishmentsQuery.data) return {}
    const items = Array.isArray(establishmentsQuery.data)
      ? establishmentsQuery.data
      : ((establishmentsQuery.data as { items?: any[] }).items ?? [])
    return Object.fromEntries(
      items.map((establishment: any) => [establishment.id, establishment.name]),
    )
  }, [establishmentsQuery.data])

  const createMutation = useMutation({
    mutationFn: createBenefit,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.benefits.all })
      notify.success('Benefício cadastrado', 'O benefício foi criado com sucesso.')
      setShowCreateModal(false)
      setForm(emptyForm)
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 422) {
        notify.error(
          'Valor inválido',
          'O valor do benefício em centavos deve ser estritamente positivo.',
        )
      } else {
        notify.error('Erro ao cadastrar', 'Não foi possível cadastrar o benefício.')
      }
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
    onError: () => {
      notify.error('Erro ao atualizar', 'Não foi possível atualizar o benefício.')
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
      if (err instanceof ApiError && err.status === 409) {
        notify.error(
          'Benefício em uso',
          'Não é possível remover um benefício que já possui vouchers vinculados.',
        )
      } else {
        notify.error('Erro ao remover', 'Não foi possível excluir o benefício.')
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

  const handleOpenEdit = (benefit: Benefit) => {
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
  }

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

  const formatCurrency = (cents: number | null) => {
    // `null` não é zero. Dividir null por 100 dá 0 em JavaScript, o que
    // renderizaria "R$ 0,00" — uma afirmação sobre dinheiro que não temos.
    if (cents === null || cents === undefined) return 'sem valor próprio'
    return (cents / 100).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL',
    })
  }

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Benefícios
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie o catálogo de benefícios e brindes oferecidos pelos estabelecimentos.
          </p>
        </div>

        {isPagana && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover transition-colors"
          >
            <Plus size={18} /> Novo benefício
          </button>
        )}
      </div>

      {/* Barra de Pesquisa */}
      <div className="flex flex-col lg:flex-row gap-4">
        <div className="relative group flex-1">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={20} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value)
              setPage(1)
            }}
            placeholder="Pesquisar benefício ou estabelecimento..."
            className="w-full bg-card/50 border border-border rounded-2xl py-4 pl-12 pr-4 outline-none focus:border-primary text-sm text-text-base"
          />
        </div>
      </div>

      {/* Tabela de Benefícios */}
      <div className="overflow-hidden rounded-[28px] border border-border bg-card/40 shadow-sm">
        {benefitsQuery.isPending && (
          <p className="p-10 text-center text-sm font-bold text-text-muted">
            Carregando benefícios...
          </p>
        )}
        {benefitsQuery.isError && (
          <div className="p-10 text-center">
            <p className="text-sm font-bold text-red-500">
              Não foi possível carregar os benefícios.
            </p>
            <button
              onClick={() => void benefitsQuery.refetch()}
              className="mt-3 text-sm font-black text-primary"
            >
              Tentar novamente
            </button>
          </div>
        )}
        {benefitsQuery.isSuccess && (
          <div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left">
                <thead className="bg-page/60 border-b border-border">
                  <tr>
                    {[
                      'Nome do Benefício',
                      'Valor',
                      'Estabelecimento',
                      'Validade',
                      ...(isPagana ? ['Ações'] : []),
                    ].map((label) => (
                      <th
                        key={label}
                        className={`px-6 py-4 text-[11px] font-black uppercase tracking-widest text-text-muted ${
                          label === 'Ações' ? 'text-right' : ''
                        }`}
                      >
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {benefitsList.map((benefit) => (
                    <tr
                      key={benefit.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenEdit(benefit)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          handleOpenEdit(benefit)
                        }
                      }}
                      className={`${isPagana ? 'hover:bg-primary/5 cursor-pointer' : ''} focus:outline-none focus:bg-primary/5 transition-colors`}
                    >
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <Gift size={18} />
                          </div>
                          <div className="min-w-0">
                            <p className="font-black text-text-base truncate">{benefit.name}</p>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm font-bold text-text-base">
                        <div className="flex items-center gap-2">
                          <span
                            className={
                              benefit.valueTierCents === null
                                ? 'font-normal italic text-text-muted'
                                : undefined
                            }
                          >
                            {formatCurrency(benefit.valueTierCents)}
                          </span>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm font-bold text-text-base">
                        <div className="flex items-center gap-2">
                          <span className="truncate">
                            {benefit.establishment?.name ??
                              (benefit.establishmentId
                                ? (establishmentNameById[benefit.establishmentId] ??
                                  benefit.establishmentId)
                                : 'GAV Central / Não informado')}
                          </span>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                        <div className="flex items-center gap-2">
                          <Calendar size={15} className="shrink-0 text-amber-500" />
                          <span>
                            {benefit.defaultValidityDays
                              ? `${benefit.defaultValidityDays} dias`
                              : 'Padrão Sistema'}
                          </span>
                        </div>
                      </td>

                      {isPagana && (
                        <td className="px-6 py-5 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleOpenEdit(benefit)
                              }}
                              title="Editar Benefício"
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
                              className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-red-500 hover:text-red-500 cursor-pointer"
                            >
                              <Trash2 size={18} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {benefitsList.length === 0 && (
                <p className="p-10 text-center text-sm font-bold text-text-muted">
                  Nenhum benefício encontrado.
                </p>
              )}
            </div>

            <PaginationControl
              total={benefitsQuery.data?.total ?? 0}
              page={page}
              limit={limit}
              onPageChange={setPage}
              onLimitChange={(newLimit) => {
                setLimit(newLimit)
                setPage(1)
              }}
            />
          </div>
        )}
      </div>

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
                <select
                  value={form.establishmentId}
                  onChange={(e) => setForm({ ...form, establishmentId: e.target.value })}
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                >
                  <option value="">Selecione um estabelecimento...</option>
                  {(establishmentsQuery.data?.items ?? []).map((est) => (
                    <option key={est.id} value={est.id}>
                      {est.name}
                    </option>
                  ))}
                </select>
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
                  Nota: Caso o benefício já possua vouchers emitidos vinculados, o backend
                  responderá 405 (não permitido).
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
