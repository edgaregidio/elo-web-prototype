import { useCallback, useMemo, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Edit, Plus, QrCode, X } from 'lucide-react'
import { usePermission } from '../features/auth/hooks/use-permission'
import { Can } from '../features/auth/components/Can'
import { notify } from '../components/@core/CustomToast'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { ListToolbar } from '../components/list/ListToolbar'
import { StatusBadge } from '../components/list/StatusBadge'
import {
  createBeneficiary,
  listBeneficiaries,
  updateBeneficiary,
} from '../features/beneficiaries/api/beneficiaries-api'
import type { ListBeneficiariesParams } from '../features/beneficiaries/api/beneficiaries-api'
import { getBenefit, listBenefits } from '../features/benefits/api/benefits-api'
import type { Benefit } from '../features/benefits/types/benefit.types'
import { Combobox, PICKER_PAGE_SIZE } from '../components/common/Combobox'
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
import { syncBadgeOf } from '../features/beneficiaries/types/beneficiary-sync-badge'
import { queryKeys } from '../lib/query/query-keys'
import { ApiError } from '../lib/api/api-error'
import { useEscapeKey } from '../hooks/use-escape-key'
import { useListState } from '../hooks/use-list-state'

// 30s: rápido o bastante para o operador ver o "Sincronizando com o TSE"
// virar SYNCED/CONFLICT sem apertar F5, e devagar o bastante para não
// martelar o elo-api enquanto o write-through está em voo no gav-tse.
const PENDING_SYNC_REFETCH_INTERVAL_MS = 30_000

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
  const { isPagana } = usePermission()
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingBeneficiary, setEditingBeneficiary] = useState<Beneficiary | null>(null)
  const [issuingBeneficiary, setIssuingBeneficiary] = useState<Beneficiary | null>(null)
  const [selectedBenefitId, setSelectedBenefitId] = useState('')
  const [form, setForm] = useState<CreateBeneficiaryInput>(emptyForm)

  useEscapeKey(() => setIssuingBeneficiary(null), !!issuingBeneficiary)
  useEscapeKey(() => {
    setShowCreateModal(false)
    setEditingBeneficiary(null)
  }, showCreateModal || !!editingBeneficiary)

  const list = useListState({
    filters: ['kind', 'classification'],
    quickFilters: ['kind'],
    defaultSort: 'name',
  })

  const beneficiariesQuery = useQuery({
    queryKey: queryKeys.beneficiaries.list(list.queryParams),
    queryFn: () => listBeneficiaries(list.queryParams as ListBeneficiariesParams),
    // Forma de função: só reagenda enquanto a página CARREGADA tiver alguma
    // linha PENDING (write-through em voo no gav-tse). Sem isso, toda tela de
    // beneficiários ficaria batendo rede de 30 em 30s pra sempre, mesmo
    // quando não há nada em sincronização.
    refetchInterval: (query) => {
      const items = query.state.data?.items ?? []
      const temPendente = items.some((b) => b.sync.status === 'PENDING')
      return temPendente ? PENDING_SYNC_REFETCH_INTERVAL_MS : false
    },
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
              'Escolha um benefício que atenda a este tipo de beneficiário.',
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

  const handleOpenEdit = useCallback(
    (beneficiary: Beneficiary) => {
      if (!isPagana) return
      setEditingBeneficiary(beneficiary)
      const pj = companyProfileOf(beneficiary)
      const casal =
        beneficiary.kind === 'COUPLE' ? (beneficiary.profile as CoupleProfile | null) : null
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
    },
    [isPagana],
  )

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault()
    if (!isPagana) {
      notify.error('Acesso restrito', 'Apenas usuários Pagana podem salvar beneficiários.')
      return
    }

    // A edição só alcança PJ (o botão nem existe para casal) e só os campos
    // que o Elo é dono: name, document e legalName são do TSE, e um PATCH que
    // os tocasse responderia 409. Nem entram no body.
    if (editingBeneficiary) {
      updateMutation.mutate({
        id: editingBeneficiary.id,
        input: {
          email: form.email?.trim() || null,
          phone: form.phone?.trim() || null,
          companyProfile: {
            classification: form.companyProfile?.classification ?? 'UNKNOWN',
          },
        },
      })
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

    createMutation.mutate({
      kind: form.kind,
      name: form.name.trim(),
      email: form.email?.trim() || undefined,
      phone: form.phone?.trim() || undefined,
      ...perfil,
    })
  }

  const columns = useMemo<ColumnDef<Beneficiary, unknown>[]>(
    () => [
      {
        id: 'beneficiary',
        header: 'Beneficiário',
        meta: { sortKey: 'name' },
        cell: ({ row }) => (
          <div>
            <p className="text-sm font-bold text-text-base">{row.original.name}</p>
            <p className="text-xs font-semibold text-text-muted">{row.original.email ?? '—'}</p>
          </div>
        ),
      },
      {
        id: 'phone',
        header: 'Telefone',
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-text-muted">{row.original.phone ?? '—'}</span>
        ),
      },
      {
        id: 'kind',
        header: 'Tipo',
        cell: ({ row }) => (
          <StatusBadge
            tone={row.original.kind === 'COMPANY' ? 'amber' : 'green'}
            label={BENEFICIARY_KIND_LABELS[row.original.kind]}
          />
        ),
      },
      {
        id: 'sync',
        header: 'Sincronização',
        cell: ({ row }) => {
          const beneficiary = row.original
          const badge = syncBadgeOf(beneficiary)
          if (!badge) return null
          return (
            <div className="inline-flex items-center gap-2">
              <StatusBadge tone={badge.tone} label={badge.label} />
              {/* Só PJ, por ora: "Tentar de novo" reabre o mesmo editor do
                  botão "Editar", e esse editor (linhas abaixo) só tem o ramo
                  PJ-shaped (CNPJ, Razão social, Classificação) — não existe
                  ramo de casal ainda. Mostrar o botão para um casal em
                  CONFLICT abriria esse editor errado e, se submetido,
                  mandaria um PATCH de `companyProfile` contra um casal. O
                  selo continua aparecendo para os dois tipos — só o botão
                  espera o editor de casal do Task 3, que remove esta guarda. */}
              {beneficiary.sync.status === 'CONFLICT' && beneficiary.kind === 'COMPANY' && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    // Não é retry cego: reabre o MESMO editor que "Editar" usa,
                    // com os valores atuais, para o operador corrigir o campo
                    // que o gav-tse rejeitou e reenviar por conta própria.
                    handleOpenEdit(beneficiary)
                  }}
                  className="text-xs font-bold text-primary hover:text-primary-hover cursor-pointer underline underline-offset-2"
                >
                  Tentar de novo
                </button>
              )}
            </div>
          )
        },
      },
      {
        id: 'actions',
        header: 'Ações',
        meta: { align: 'right' },
        cell: ({ row }) => {
          const beneficiary = row.original
          return (
            <div className="inline-flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation()
                  setIssuingBeneficiary(beneficiary)
                  setSelectedBenefitId('')
                }}
                title="Emitir Voucher (QR Code)"
                aria-label="Emitir Voucher (QR Code)"
                className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
              >
                <QrCode size={18} />
              </button>
              {/* Casal não tem "Editar": todo campo dele é do TSE, então não
                  sobra nada para editar por aqui até o Spec D trazer
                  escrita de volta. PJ ainda tem classification/phone/email,
                  que são do Elo — o botão some, o form dele que decide.
                  Reativação: docs/tech-debt/2026-09-03-escrita-local-de-master-data-desligada.md
              */}
              {beneficiary.kind === 'COMPANY' && (
                <Can perform="canManageMasterData" requirePagana>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleOpenEdit(beneficiary)
                    }}
                    title="Editar Beneficiário"
                    aria-label="Editar Beneficiário"
                    className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
                  >
                    <Edit size={18} />
                  </button>
                </Can>
              )}
            </div>
          )
        },
      },
    ],
    [handleOpenEdit],
  )

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
        <div>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-3xl md:text-4xl font-black tracking-tighter text-text-base">
              Beneficiários
            </h1>
            <StatusBadge tone="slate" label="Sincronizado do TSE" />
          </div>
          <p className="text-sm md:text-base text-text-muted font-medium mt-1">
            Gerencie os clientes e portadores dos vouchers GAV.
          </p>
        </div>

        <Can perform="canManageMasterData" capability="beneficiaryWrites" requirePagana>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover transition-colors"
          >
            <Plus size={18} /> Novo beneficiário
          </button>
        </Can>
      </div>

      <ListToolbar
        list={list}
        searchPlaceholder="Pesquisar por nome, e-mail ou telefone..."
        quickFilters={
          <div className="flex items-center gap-1 bg-card/50 border border-border p-1.5 rounded-2xl overflow-x-auto">
            {[
              { id: null, label: 'Todos' },
              { id: 'COUPLE', label: 'Casal' },
              { id: 'COMPANY', label: 'PJ' },
            ].map((tab) => {
              const isActive = (list.filters.kind ?? null) === tab.id
              return (
                <button
                  key={tab.label}
                  type="button"
                  onClick={() => list.setFilter('kind', tab.id)}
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
          {
            type: 'select',
            name: 'classification',
            label: 'Classificação (PJ)',
            options: [
              { value: 'EMPLOYEE', label: 'Funcionário' },
              { value: 'PARTNER', label: 'Parceiro' },
              { value: 'UNKNOWN', label: 'Não informado' },
            ],
          },
        ]}
      />

      <DataTable
        columns={columns}
        data={beneficiariesList}
        total={beneficiariesQuery.data?.total ?? 0}
        list={list}
        isPending={beneficiariesQuery.isPending}
        isError={beneficiariesQuery.isError}
        onRetry={() => void beneficiariesQuery.refetch()}
        emptyMessage="Nenhum beneficiário encontrado."
      />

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
                <Combobox<Benefit>
                  size="md"
                  namespace="issue-benefit"
                  value={selectedBenefitId || null}
                  onChange={(value) => setSelectedBenefitId(value ?? '')}
                  fetchOptions={async (search) => {
                    const res = await listBenefits({
                      search: search || undefined,
                      limit: PICKER_PAGE_SIZE,
                    })
                    // `isIssuable` e regra de cliente e nao entra na contagem do
                    // servidor, entao o total tem de ser o da lista ja filtrada --
                    // senao o rodape promete registros que nao existem aqui.
                    const items = res.items.filter(isIssuable)
                    return { ...res, items, total: items.length }
                  }}
                  fetchById={getBenefit}
                  getId={(benefit) => benefit.id}
                  getLabel={(benefit) => {
                    const priceStr = ((benefit.valueTierCents ?? 0) / 100).toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })
                    return (
                      benefit.displayLabel ||
                      (benefit.establishment?.name
                        ? `${benefit.name} [${benefit.establishment.name}]`
                        : `${benefit.name} - ${priceStr}`)
                    )
                  }}
                  placeholder="Buscar benefício..."
                  emptyMessage="Nenhum benefício encontrado."
                />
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
              {editingBeneficiary ? (
                <>
                  {/* Editar só alcança PJ (ver coluna de ações). name, document
                      e legalName são do TSE: mostrados como contexto, nunca
                      como input, e nunca vão no PATCH — um input desabilitado
                      que parece editável é pior que uma linha de texto. */}
                  <div>
                    <label className="mb-2 block text-sm font-bold text-text-base">Nome</label>
                    <div className="flex h-12 items-center rounded-xl border border-border bg-input px-4 text-text-muted">
                      {editingBeneficiary.name}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="mb-2 block text-sm font-bold text-text-base">
                        CNPJ / CPF
                      </label>
                      <div className="flex h-12 items-center rounded-xl border border-border bg-input px-4 text-text-muted">
                        {companyProfileOf(editingBeneficiary)?.document || '—'}
                      </div>
                    </div>
                    <div>
                      <label className="mb-2 block text-sm font-bold text-text-base">
                        Razão social
                      </label>
                      <div className="flex h-12 items-center rounded-xl border border-border bg-input px-4 text-text-muted">
                        {companyProfileOf(editingBeneficiary)?.legalName || '—'}
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-text-muted">
                    Nome, documento e razão social vêm do TSE e só são editáveis por lá.
                  </p>

                  <div>
                    <label className="mb-2 block text-sm font-bold text-text-base">
                      Classificação
                    </label>
                    <Combobox
                      size="md"
                      clearable={false}
                      value={form.companyProfile?.classification ?? 'UNKNOWN'}
                      onChange={(value) =>
                        setForm({
                          ...form,
                          companyProfile: {
                            ...form.companyProfile,
                            classification:
                              (value as (typeof COMPANY_CLASSIFICATIONS)[number]) ?? 'UNKNOWN',
                          },
                        })
                      }
                      options={COMPANY_CLASSIFICATIONS.map((c) => ({
                        value: c,
                        label: COMPANY_CLASSIFICATION_LABELS[c],
                      }))}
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
                </>
              ) : (
                <>
                  {/* O TIPO vem primeiro porque decide o resto do formulário.
                      Só na criação: o backend recusa trocar o tipo de um
                      beneficiário que já pode ter vouchers emitidos com o
                      carimbo antigo. */}
                  <div>
                    <label className="mb-2 block text-sm font-bold text-text-base">Tipo</label>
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

                  {/* O perfil do tipo escolhido, e só ele: mandar o do outro
                      tipo é 400 no backend, nunca campo silenciosamente
                      ignorado. */}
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
                              coupleProfile: {
                                ...form.coupleProfile,
                                partnerOneName: e.target.value,
                              },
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
                              coupleProfile: {
                                ...form.coupleProfile,
                                partnerTwoName: e.target.value,
                              },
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
                                companyProfile: {
                                  ...form.companyProfile,
                                  document: e.target.value,
                                },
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
                          <Combobox
                            size="md"
                            clearable={false}
                            value={form.companyProfile?.classification ?? 'UNKNOWN'}
                            onChange={(value) =>
                              setForm({
                                ...form,
                                companyProfile: {
                                  ...form.companyProfile,
                                  classification:
                                    (value as (typeof COMPANY_CLASSIFICATIONS)[number]) ??
                                    'UNKNOWN',
                                },
                              })
                            }
                            options={COMPANY_CLASSIFICATIONS.map((c) => ({
                              value: c,
                              label: COMPANY_CLASSIFICATION_LABELS[c],
                            }))}
                          />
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
    </div>
  )
}
