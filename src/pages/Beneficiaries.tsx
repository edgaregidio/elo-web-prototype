import { useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertCircle, Edit, Plus, QrCode, Search, Trash2, UserCheck, X } from 'lucide-react'
import { useAuth } from '../features/auth/context/use-auth'
import { notify } from '../components/@core/CustomToast'
import { PaginationControl } from '../components/common/PaginationControl'
import {
  createBeneficiary,
  listBeneficiaries,
  removeBeneficiary,
  updateBeneficiary,
} from '../features/beneficiaries/api/beneficiaries-api'
import { listBenefits } from '../features/benefits/api/benefits-api'
import { isIssuable } from '../features/benefits/is-issuable'
import { issueVoucher, sendVoucherEmail } from '../features/vouchers/api/vouchers-api'
import type {
  Beneficiary,
  CreateBeneficiaryInput,
  UpdateBeneficiaryInput,
  CoupleProfile,
} from '../features/beneficiaries/types/beneficiary.types'
import {
  BENEFICIARY_KINDS,
  BENEFICIARY_KIND_LABELS,
  COMPANY_CLASSIFICATIONS,
  COMPANY_CLASSIFICATION_LABELS,
  companyProfileOf,
} from '../features/beneficiaries/types/beneficiary.types'
import { queryKeys } from '../lib/query/query-keys'
import { ApiError } from '../lib/api/api-error'
import { useEscapeKey } from '../hooks/use-escape-key'

const emptyForm: CreateBeneficiaryInput = {
  // O backend RECUSA criação sem `kind`. Casal é o padrão por ser o caso
  // histórico — todo beneficiário que existia antes do PJ é um casal.
  kind: 'COUPLE',
  name: '',
  email: '',
  phone: '',
  coupleProfile: { partnerOneName: '', partnerTwoName: '' },
  companyProfile: { document: '', legalName: '', classification: 'UNKNOWN' },
}

export function Beneficiaries() {
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const isPagana = Boolean(user?.pagana)
  const [searchTerm, setSearchTerm] = useState('')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingBeneficiary, setEditingBeneficiary] = useState<Beneficiary | null>(null)
  const [deletingBeneficiary, setDeletingBeneficiary] = useState<Beneficiary | null>(null)
  const [issuingBeneficiary, setIssuingBeneficiary] = useState<Beneficiary | null>(null)
  const [selectedBenefitId, setSelectedBenefitId] = useState('')
  const [form, setForm] = useState<CreateBeneficiaryInput>(emptyForm)

  useEscapeKey(() => setIssuingBeneficiary(null), !!issuingBeneficiary)
  useEscapeKey(() => {
    setShowCreateModal(false)
    setEditingBeneficiary(null)
  }, showCreateModal || !!editingBeneficiary)
  useEscapeKey(() => setDeletingBeneficiary(null), !!deletingBeneficiary)

  const [page, setPage] = useState(1)
  const [limit, setLimit] = useState(10)

  const queryParams = useMemo(() => {
    return {
      limit,
      offset: (page - 1) * limit,
      search: searchTerm.trim() || undefined,
    }
  }, [page, limit, searchTerm])

  const beneficiariesQuery = useQuery({
    queryKey: queryKeys.beneficiaries.list(queryParams),
    queryFn: () => listBeneficiaries(queryParams),
  })

  const benefitsQuery = useQuery({
    queryKey: queryKeys.benefits.list(),
    queryFn: () => listBenefits(),
  })

  const createMutation = useMutation({
    mutationFn: createBeneficiary,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all })
      notify.success('Beneficiário cadastrado', 'O beneficiário foi adicionado com sucesso.')
      setShowCreateModal(false)
      setForm(emptyForm)
    },
    onError: () => {
      notify.error('Erro ao cadastrar', 'Não foi possível cadastrar o beneficiário.')
    },
  })

  const updateMutation = useMutation({
    mutationFn: ({ id, input }: { id: string; input: UpdateBeneficiaryInput }) =>
      updateBeneficiary(id, input),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all })
      notify.success('Beneficiário atualizado', 'Os dados do beneficiário foram atualizados.')
      setEditingBeneficiary(null)
      setForm(emptyForm)
    },
    onError: () => {
      notify.error('Erro ao atualizar', 'Não foi possível atualizar o beneficiário.')
    },
  })

  const removeMutation = useMutation({
    mutationFn: (id: string) => removeBeneficiary(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all })
      notify.success('Exclusão realizada', 'Solicitação de remoção/pseudonimização processada.')
      setDeletingBeneficiary(null)
    },
    onError: (err) => {
      if (err instanceof ApiError && err.status === 405) {
        notify.error(
          'Operação recusada',
          'O backend recusou a exclusão direta (405). Use a atualização com pseudonimização.',
        )
      } else {
        notify.error('Erro ao remover', 'Não foi possível remover o beneficiário.')
      }
      setDeletingBeneficiary(null)
    },
  })

  const issueVoucherMutation = useMutation({
    mutationFn: issueVoucher,
    onSuccess: async (voucher) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.vouchers.all })
      notify.success(
        'Voucher emitido com sucesso!',
        `Voucher #${voucher.code || voucher.id.slice(0, 8)} gerado para ${issuingBeneficiary?.name}.`,
      )

      const email = issuingBeneficiary?.email?.trim()
      if (email) {
        try {
          await sendVoucherEmail({
            voucherId: voucher.id,
            email,
          })
          notify.success('E-mail enfileirado!', `O ticket foi enviado para o e-mail: ${email}.`)
        } catch {
          notify.error(
            'Erro no envio do e-mail',
            'O voucher foi emitido, mas não foi possível enviar o e-mail.',
          )
        }
      } else {
        notify.warning('E-mail não enviado', 'O beneficiário não possui e-mail cadastrado.')
      }

      setIssuingBeneficiary(null)
      setSelectedBenefitId('')
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        // A regra de elegibilidade do catálogo (422): o benefício declara para
        // quais tipos pode ser emitido, e este beneficiário não é um deles.
        // Sem esta tradução o operador recebe um erro opaco e não descobre
        // que o problema é o TIPO, não a permissão nem o benefício inativo.
        if (err.code === 'BENEFIT_NOT_ELIGIBLE_FOR_KIND') {
          const alvo = issuingBeneficiary
            ? BENEFICIARY_KIND_LABELS[issuingBeneficiary.kind]
            : 'este tipo'
          notify.error(
            'Benefício não elegível',
            `Este benefício não pode ser emitido para beneficiário ${alvo}. ` +
              'Ajuste os tipos elegíveis do benefício ou escolha outro.',
          )
          return
        }
        notify.error(
          'Erro ao emitir voucher',
          err.message || `Erro ${err.status}: Não foi possível emitir o voucher.`,
        )
      } else {
        notify.error(
          'Erro ao emitir voucher',
          'Verifique as permissões ou se o benefício está ativo.',
        )
      }
    },
  })

  const beneficiariesList = useMemo(() => {
    return beneficiariesQuery.data?.items ?? []
  }, [beneficiariesQuery.data])

  const handleOpenCreate = () => {
    if (!isPagana) {
      notify.error('Acesso restrito', 'Apenas usuários Pagana podem cadastrar beneficiários.')
      return
    }
    setForm(emptyForm)
    setShowCreateModal(true)
  }

  const handleOpenEdit = (beneficiary: Beneficiary) => {
    if (!isPagana) return
    setEditingBeneficiary(beneficiary)
    const pj = companyProfileOf(beneficiary)
    const casal = beneficiary.kind === 'COUPLE' ? (beneficiary.profile as CoupleProfile | null) : null
    setForm({
      // `kind` entra no form só para a UI decidir quais campos mostrar; o
      // PATCH nunca o envia (o backend responde 400 se vier).
      kind: beneficiary.kind,
      name: beneficiary.name,
      email: beneficiary.email ?? '',
      phone: beneficiary.phone ?? '',
      coupleProfile: {
        partnerOneName: casal?.partnerOneName ?? '',
        partnerTwoName: casal?.partnerTwoName ?? '',
      },
      companyProfile: {
        document: pj?.document ?? '',
        legalName: pj?.legalName ?? '',
        classification: pj?.classification ?? 'UNKNOWN',
      },
    })
    setShowCreateModal(true)
  }

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault()
    if (!isPagana) {
      notify.error('Acesso restrito', 'Apenas usuários Pagana podem salvar beneficiários.')
      return
    }
    if (!form.name.trim()) {
      notify.error('Nome obrigatório', 'Informe o nome do beneficiário.')
      return
    }

    // O perfil do tipo ERRADO é 400 no backend, nunca campo ignorado — então
    // a UI monta só o do `kind` corrente, e nunca os dois.
    const perfil =
      form.kind === 'COMPANY'
        ? {
            companyProfile: {
              document: form.companyProfile?.document?.trim() || null,
              legalName: form.companyProfile?.legalName?.trim() || null,
              classification: form.companyProfile?.classification ?? 'UNKNOWN',
            },
          }
        : {
            coupleProfile: {
              partnerOneName: form.coupleProfile?.partnerOneName?.trim() || null,
              partnerTwoName: form.coupleProfile?.partnerTwoName?.trim() || null,
            },
          }

    if (editingBeneficiary) {
      updateMutation.mutate({
        id: editingBeneficiary.id,
        input: {
          name: form.name.trim(),
          email: form.email?.trim() || null,
          phone: form.phone?.trim() || null,
          ...perfil,
        },
      })
    } else {
      createMutation.mutate({
        kind: form.kind,
        name: form.name.trim(),
        email: form.email?.trim() || undefined,
        phone: form.phone?.trim() || undefined,
        ...perfil,
      })
    }
  }

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
            Beneficiários
          </h1>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie os clientes e portadores dos vouchers GAV.
          </p>
        </div>

        {isPagana && (
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover transition-colors"
          >
            <Plus size={18} /> Novo beneficiário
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
            placeholder="Pesquisar por nome, e-mail ou telefone..."
            className="w-full bg-card/50 border border-border rounded-2xl py-4 pl-12 pr-4 outline-none focus:border-primary text-sm text-text-base"
          />
        </div>
      </div>

      {/* Tabela de Beneficiários */}
      <div className="overflow-hidden rounded-[28px] border border-border bg-card/40 shadow-sm">
        {beneficiariesQuery.isPending && (
          <p className="p-10 text-center text-sm font-bold text-text-muted">
            Carregando beneficiários...
          </p>
        )}
        {beneficiariesQuery.isError && (
          <div className="p-10 text-center">
            <p className="text-sm font-bold text-red-500">
              Não foi possível carregar os beneficiários.
            </p>
            <button
              onClick={() => void beneficiariesQuery.refetch()}
              className="mt-3 text-sm font-black text-primary"
            >
              Tentar novamente
            </button>
          </div>
        )}
        {beneficiariesQuery.isSuccess && (
          <div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-left">
                <thead className="bg-page/60 border-b border-border">
                  <tr>
                    {['Beneficiário', 'E-mail', 'Telefone', 'Ações'].map((label) => (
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
                  {beneficiariesList.map((beneficiary) => (
                    <tr
                      key={beneficiary.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenEdit(beneficiary)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          handleOpenEdit(beneficiary)
                        }
                      }}
                      className={`${isPagana ? 'hover:bg-primary/5 cursor-pointer' : ''} focus:outline-none focus:bg-primary/5 transition-colors`}
                    >
                      <td className="px-6 py-5">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="size-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                            <UserCheck size={18} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 min-w-0">
                              <p className="font-black text-text-base truncate">
                                {beneficiary.name}
                              </p>
                              {/* O tipo lido do beneficiário. Para PJ, a
                                  classificação vem junto quando existe — é o
                                  que distingue funcionário de parceiro. */}
                              <span
                                className={`shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-black uppercase tracking-wider ${
                                  beneficiary.kind === 'COMPANY'
                                    ? 'bg-amber-500/15 text-amber-600'
                                    : 'bg-primary/10 text-primary'
                                }`}
                              >
                                {BENEFICIARY_KIND_LABELS[beneficiary.kind]}
                                {beneficiary.kind === 'COMPANY' &&
                                  companyProfileOf(beneficiary)?.classification &&
                                  companyProfileOf(beneficiary)!.classification !== 'UNKNOWN' &&
                                  ` · ${COMPANY_CLASSIFICATION_LABELS[companyProfileOf(beneficiary)!.classification]}`}
                              </span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                        <span className="truncate">{beneficiary.email ?? '—'}</span>
                      </td>

                      <td className="px-6 py-5 text-sm font-semibold text-text-muted">
                        <span>{beneficiary.phone ?? '—'}</span>
                      </td>

                      <td className="px-6 py-5 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              setIssuingBeneficiary(beneficiary)
                              setSelectedBenefitId('')
                            }}
                            title="Emitir Voucher (QR Code)"
                            className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
                          >
                            <QrCode size={18} />
                          </button>
                          {isPagana && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  handleOpenEdit(beneficiary)
                                }}
                                title="Editar Beneficiário"
                                className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
                              >
                                <Edit size={18} />
                              </button>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setDeletingBeneficiary(beneficiary)
                                }}
                                title="Excluir/Pseudonimizar Beneficiário"
                                className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-red-500 hover:text-red-500 cursor-pointer"
                              >
                                <Trash2 size={18} />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {beneficiariesList.length === 0 && (
                <p className="p-10 text-center text-sm font-bold text-text-muted">
                  Nenhum beneficiário encontrado.
                </p>
              )}
            </div>

            <PaginationControl
              total={beneficiariesQuery.data?.total ?? 0}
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

      {/* Modal de Emissão de Voucher (QR Code) */}
      {issuingBeneficiary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setIssuingBeneficiary(null)}
          />
          <div className="relative w-full max-w-lg rounded-3xl border border-border bg-card p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-primary/10 text-primary rounded-xl flex items-center justify-center">
                  <QrCode size={22} />
                </div>
                <div>
                  <h2 className="text-xl font-black tracking-tighter text-text-base">
                    Emitir Voucher
                  </h2>
                  <p className="text-xs font-semibold text-text-muted">
                    Beneficiário:{' '}
                    <span className="text-text-base font-bold">{issuingBeneficiary.name}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIssuingBeneficiary(null)}
                className="text-text-muted hover:text-text-base p-1 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-5">
              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Selecione o Benefício
                </label>
                {benefitsQuery.isLoading ? (
                  <p className="text-xs font-semibold text-text-muted">Carregando benefícios...</p>
                ) : (
                  <select
                    value={selectedBenefitId}
                    onChange={(e) => setSelectedBenefitId(e.target.value)}
                    className="h-12 w-full rounded-xl border border-border bg-input px-4 text-sm text-text-base outline-none focus:border-primary transition-all"
                  >
                    <option value="">Selecione um benefício...</option>
                    {(benefitsQuery.data?.items ?? [])
                      .filter(isIssuable)
                      .map((benefit) => {
                        const priceStr = ((benefit.valueTierCents ?? 0) / 100).toLocaleString(
                          'pt-BR',
                          {
                            style: 'currency',
                            currency: 'BRL',
                          },
                        )
                        const label =
                          benefit.displayLabel ||
                          (benefit.establishment?.name
                            ? `${benefit.name} [${benefit.establishment.name}]`
                            : `${benefit.name} - ${priceStr}`)

                        return (
                          <option key={benefit.id} value={benefit.id}>
                            {label}
                          </option>
                        )
                      })}
                  </select>
                )}
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIssuingBeneficiary(null)}
                  className="px-6 py-3 rounded-2xl border border-border font-bold text-text-muted hover:bg-border/50 transition-colors cursor-pointer text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={!selectedBenefitId || issueVoucherMutation.isPending}
                  onClick={() => {
                    if (selectedBenefitId) {
                      issueVoucherMutation.mutate({
                        beneficiaryId: issuingBeneficiary.id,
                        benefitId: selectedBenefitId,
                        origin: 'MANUAL_EXCEPTION',
                      })
                    }
                  }}
                  className="px-6 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-bold transition-all shadow-lg shadow-primary/20 active:scale-95 cursor-pointer disabled:opacity-50 text-sm"
                >
                  {issueVoucherMutation.isPending ? 'Emitindo...' : 'Emitir Voucher'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Criação / Edição */}
      {(showCreateModal || editingBeneficiary) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => {
              setShowCreateModal(false)
              setEditingBeneficiary(null)
            }}
          />
          <div className="relative w-full max-w-lg rounded-3xl border border-border bg-card p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-2xl font-black tracking-tighter text-text-base">
                {editingBeneficiary ? 'Editar Beneficiário' : 'Novo Beneficiário'}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(false)
                  setEditingBeneficiary(null)
                }}
                className="text-text-muted hover:text-text-base p-1 cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} className="space-y-4">
              {/* O TIPO vem primeiro porque decide o resto do formulário. Só na
                  criação: o backend recusa trocar o tipo de um beneficiário que
                  já pode ter vouchers emitidos com o carimbo antigo. */}
              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">Tipo</label>
                {editingBeneficiary ? (
                  <div className="flex h-12 items-center rounded-xl border border-border bg-input px-4 text-text-muted">
                    {BENEFICIARY_KIND_LABELS[form.kind]}
                    <span className="ml-2 text-xs">(não pode ser alterado)</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-3">
                    {BENEFICIARY_KINDS.map((k) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setForm({ ...form, kind: k })}
                        className={`h-12 rounded-xl border font-bold transition-all cursor-pointer ${
                          form.kind === k
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-border bg-input text-text-muted hover:border-primary/50'
                        }`}
                      >
                        {BENEFICIARY_KIND_LABELS[k]}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">Nome</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="Nome do beneficiário"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">E-mail</label>
                <input
                  type="email"
                  value={form.email ?? ''}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="exemplo@email.com"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-bold text-text-base">
                  Telefone / WhatsApp
                </label>
                <input
                  type="text"
                  value={form.phone ?? ''}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="+55 62 99999-0000"
                  className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                />
              </div>

              {/* O perfil do tipo escolhido, e só ele: mandar o do outro tipo
                  é 400 no backend, nunca campo silenciosamente ignorado. */}
              {form.kind === 'COUPLE' ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-2 block text-sm font-bold text-text-base">
                      Primeiro nome do casal
                    </label>
                    <input
                      type="text"
                      value={form.coupleProfile?.partnerOneName ?? ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          coupleProfile: { ...form.coupleProfile, partnerOneName: e.target.value },
                        })
                      }
                      placeholder="Maria da Silva"
                      className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                    />
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-bold text-text-base">
                      Segundo nome do casal
                    </label>
                    <input
                      type="text"
                      value={form.coupleProfile?.partnerTwoName ?? ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          coupleProfile: { ...form.coupleProfile, partnerTwoName: e.target.value },
                        })
                      }
                      placeholder="João Pereira"
                      className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                    />
                  </div>
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-2 block text-sm font-bold text-text-base">
                        CNPJ / CPF
                      </label>
                      <input
                        type="text"
                        value={form.companyProfile?.document ?? ''}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            companyProfile: { ...form.companyProfile, document: e.target.value },
                          })
                        }
                        placeholder="00.000.000/0001-00"
                        className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                      />
                    </div>
                    <div>
                      <label className="mb-2 block text-sm font-bold text-text-base">
                        Classificação
                      </label>
                      <select
                        value={form.companyProfile?.classification ?? 'UNKNOWN'}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            companyProfile: {
                              ...form.companyProfile,
                              classification: e.target
                                .value as (typeof COMPANY_CLASSIFICATIONS)[number],
                            },
                          })
                        }
                        className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all cursor-pointer"
                      >
                        {COMPANY_CLASSIFICATIONS.map((c) => (
                          <option key={c} value={c}>
                            {COMPANY_CLASSIFICATION_LABELS[c]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="mb-2 block text-sm font-bold text-text-base">
                      Razão social
                    </label>
                    <input
                      type="text"
                      value={form.companyProfile?.legalName ?? ''}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          companyProfile: { ...form.companyProfile, legalName: e.target.value },
                        })
                      }
                      placeholder="00.000.000 NOME DO MEI"
                      className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                    />
                  </div>
                </>
              )}

              <div className="flex justify-end gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false)
                    setEditingBeneficiary(null)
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
      {deletingBeneficiary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => setDeletingBeneficiary(null)}
          />
          <div className="relative w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-2xl animate-in zoom-in-95 duration-200">
            <div className="flex flex-col items-center text-center gap-5">
              <div className="w-14 h-14 bg-red-500/10 text-red-500 rounded-full flex items-center justify-center">
                <AlertCircle size={30} />
              </div>

              <div>
                <h3 className="text-xl font-bold text-text-base">Remover Beneficiário?</h3>
                <p className="text-sm text-text-muted mt-2">
                  Deseja solicitar a remoção do beneficiário{' '}
                  <strong>{deletingBeneficiary.name}</strong>?
                </p>
                <p className="text-xs text-text-muted/80 mt-1 italic">
                  Nota: Caso existam vouchers vinculados, o backend responderá 405 recomendando a
                  edição pseudonimizada dos dados.
                </p>
              </div>

              <div className="flex w-full gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setDeletingBeneficiary(null)}
                  className="flex-1 py-3 rounded-2xl border border-border font-bold text-text-base hover:bg-border transition-colors cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => removeMutation.mutate(deletingBeneficiary.id)}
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
