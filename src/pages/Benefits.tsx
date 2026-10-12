import { useCallback, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Disclosure, DisclosureButton, DisclosurePanel } from '@headlessui/react'
import { ChevronDown, Edit, Info, Plus, X } from 'lucide-react'
import { usePermission } from '../features/auth/hooks/use-permission'
import { Can } from '../features/auth/components/Can'
import { notify } from '../components/@core/CustomToast'
import { DataTable, type ColumnDef } from '../components/list/DataTable'
import { ListToolbar } from '../components/list/ListToolbar'
import { StatusBadge } from '../components/list/StatusBadge'
import { TruncatedText } from '../components/list/TruncatedText'
import { Combobox, PICKER_PAGE_SIZE } from '../components/common/Combobox'
import { createBenefit, listBenefits, updateBenefit } from '../features/benefits/api/benefits-api'
import type { ListBenefitsParams } from '../features/benefits/api/benefits-api'
import type { Benefit, CreateBenefitInput } from '../features/benefits/types/benefit.types'
import {
  getEstablishment,
  listEstablishments,
} from '../features/establishments/api/establishments-api'
import { queryKeys } from '../lib/query/query-keys'
import { ApiError } from '../lib/api/api-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
import { ValueOptionsField } from '../features/benefits/components/ValueOptionsField'
import { formatValueOptions, valueOptionsOf } from '../features/benefits/value-options'
import { useEscapeKey } from '../hooks/use-escape-key'
import { useListState } from '../hooks/use-list-state'
import {
  BENEFICIARY_KINDS,
  BENEFICIARY_KIND_LABELS,
  type BeneficiaryKind,
} from '../features/beneficiaries/types/beneficiary.types'

interface BenefitFormData {
  name: string
  valueOptionsCents: number[]
  establishmentId: string
  defaultValidityDays: string
  /** Para quais tipos de beneficiário este benefício pode ser emitido. */
  eligibleKinds: BeneficiaryKind[]
}

const emptyForm: BenefitFormData = {
  name: '',
  valueOptionsCents: [],
  establishmentId: '',
  defaultValidityDays: '',
  // Permissivo por padrão, como o backend: um benefício novo serve aos dois
  // tipos até alguém decidir o contrário.
  eligibleKinds: [...BENEFICIARY_KINDS],
}

/**
 * POST e PATCH de benefício recusam pelos MESMOS motivos (benefits.controller):
 * 422 `VALUE_OPTIONS_INVALID`, 409 `TSE_OWNED_RESOURCE_READ_ONLY`, 400 por
 * corpo/establishmentId desconhecido. Uma tradução para os dois — e por
 * código, não "qualquer 422 é valor inválido".
 *
 * `VALUE_OPTIONS_INVALID` só cobre lista vazia e item ≤ 0 (`assertValueOptions`
 * no catalog.service): repetido a API deduplica e aceita, e acima do teto é
 * 400 do DTO. Por isso a frase fala só de "ao menos um valor maior que zero".
 */
function describeBenefitWriteError(
  err: unknown,
  op: { titulo: string; fallback: string },
): { title: string; description: string } {
  if (err instanceof ApiError && err.code === 'VALUE_OPTIONS_INVALID') {
    return {
      title: 'Lista de valores inválida',
      description: 'Informe ao menos um valor maior que R$ 0,00.',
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

/**
 * Campo não editável no modo edição: somente leitura (focável, `readOnly` +
 * `aria-readonly`), descrito pela nota da edição. A API recusa esses campos
 * para QUALQUER benefício (não só os vindos do TSE).
 */
function ReadOnlyField({ label, value, noteId }: { label: string; value: string; noteId: string }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-bold text-text-base">
        {label}
      </label>
      <input
        id={id}
        type="text"
        value={value}
        readOnly
        aria-readonly="true"
        aria-describedby={noteId}
        className="h-12 w-full cursor-default rounded-xl border border-border bg-input/50 px-4 text-text-muted outline-none"
      />
    </div>
  )
}

export function Benefits() {
  const queryClient = useQueryClient()
  const { isPagana, hasPermission } = usePermission()
  // Dois portões (benefits.controller):
  //  - CRIAR (POST, `@TseOwnedWrite('benefitWrites')`): Pagana + capability
  //    benefitWrites + canManageMasterData — o <Can> do botão "Novo Benefício".
  //    Reativação: docs/tech-debt/2026-09-03-escrita-local-de-master-data-desligada.md
  //  - EDITAR (PATCH, sem `@TseOwnedWrite` nem gate de capability; aceita só
  //    `eligibleKinds`): Pagana + canManageMasterData, SEM benefitWrites. A
  //    rota só exige a permissão, mas `Benefit` não tem tenant e o update não
  //    filtra por tenant: um GAV central de um tenant editaria a elegibilidade
  //    de benefício de outro. Por isso o Pagana fica, como em main (a decisão do
  //    dono, 02/10/2026, foi "a edição volta a funcionar", não "quem edita").
  const canEditBenefits = isPagana && hasPermission('canManageMasterData')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingBenefit, setEditingBenefit] = useState<Benefit | null>(null)
  const [form, setForm] = useState<BenefitFormData>(emptyForm)
  // Texto digitado no campo de valores e ainda não adicionado à lista.
  const [valueDraft, setValueDraft] = useState('')
  const tseNoteId = useId()
  // Uma abertura do modal = um número. O sucesso de um PATCH só fecha e limpa
  // o modal se ele ainda é a abertura que salvou: Editar A → Salvar → Cancelar
  // → abrir Novo (ou A de novo) não pode ser fechado pelo 200 atrasado de A.
  const modalOpening = useRef(0)

  useEscapeKey(() => {
    setShowCreateModal(false)
    setEditingBenefit(null)
  }, showCreateModal || !!editingBenefit)

  const list = useListState({ filters: ['establishment', 'segment'], defaultSort: 'name' })

  const benefitsQuery = useQuery({
    queryKey: queryKeys.benefits.list(list.queryParams),
    queryFn: () => listBenefits(list.queryParams as ListBenefitsParams),
  })

  const createMutation = useMutation({
    // `opening` fica na Web: o POST leva só o corpo do benefício.
    mutationFn: ({ opening: _opening, ...input }: CreateBenefitInput & { opening: number }) =>
      createBenefit(input),
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.benefits.all })
      notify.success('Benefício cadastrado', 'O benefício foi criado com sucesso.')
      // Mesmo guard da edição: toast e invalidação sempre; fechar e limpar só
      // se o modal ainda é a abertura que salvou. Sem isso, o 200 de um POST
      // antigo esvaziaria um Editar aberto depois (re-marcando tipos que o
      // usuário desmarcou) ou um Novo em digitação.
      if (variables.opening !== modalOpening.current) return
      setShowCreateModal(false)
      setForm(emptyForm)
      setValueDraft('')
    },
    onError: (err) => {
      const { title, description } = describeBenefitWriteError(err, {
        titulo: 'Erro ao cadastrar',
        fallback: 'Não foi possível cadastrar o benefício.',
      })
      notify.error(title, description)
    },
  })

  // Edição = SÓ elegibilidade (decisão do dono, 02/10/2026): a API recusa
  // nome, valores, estabelecimento e validade com 409
  // TSE_OWNED_RESOURCE_READ_ONLY para qualquer benefício. O corpo é
  // exatamente `{ eligibleKinds }`.
  const updateMutation = useMutation({
    mutationFn: ({
      id,
      eligibleKinds,
    }: {
      id: string
      eligibleKinds: BeneficiaryKind[]
      opening: number
    }) => updateBenefit(id, { eligibleKinds }),
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.benefits.all })
      notify.success('Benefício atualizado', 'As alterações foram salvas.')
      // Toast e invalidação valem sempre (a edição aconteceu); fechar e
      // limpar só se o modal ainda é a abertura que salvou.
      if (variables.opening !== modalOpening.current) return
      // O modal abre com `showCreateModal` também na edição (handleOpenEdit):
      // sem desligá-lo, ele continuaria aberto como "Novo Benefício" vazio.
      setShowCreateModal(false)
      setEditingBenefit(null)
      setForm(emptyForm)
      setValueDraft('')
    },
    onError: (err) => {
      const { title, description } = describeBenefitWriteError(err, {
        titulo: 'Erro ao atualizar',
        fallback: 'Não foi possível atualizar o benefício.',
      })
      notify.error(title, description)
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
    modalOpening.current += 1
    setForm(emptyForm)
    setValueDraft('')
    setEditingBenefit(null)
    setShowCreateModal(true)
  }

  const handleOpenEdit = useCallback((benefit: Benefit) => {
    // Sem checagem de Pagana aqui: o único chamador é o botão da coluna
    // "Ações", que só existe com `canEditBenefits` (Pagana +
    // canManageMasterData) — esse é o portão.
    modalOpening.current += 1
    setEditingBenefit(benefit)
    setForm({
      name: benefit.name,
      valueOptionsCents: valueOptionsOf(benefit),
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
    setValueDraft('')
    setShowCreateModal(true)
  }, [])

  const handleSubmitForm = (e: FormEvent) => {
    e.preventDefault()

    if (editingBenefit) {
      // O portão da edição é `canEditBenefits` (a coluna de ações e o único
      // caminho para `handleOpenEdit`); não há checagem de Pagana repetida aqui.
      // Só a elegibilidade é editável; as regras de nome/valores/estabelecimento
      // são da criação e não se aplicam aos campos somente leitura daqui.
      if (form.eligibleKinds.length === 0) {
        notify.error(
          'Selecione ao menos um tipo',
          'Um benefício sem nenhum tipo elegível não pode ser emitido para ninguém.',
        )
        return
      }
      updateMutation.mutate({
        id: editingBenefit.id,
        eligibleKinds: form.eligibleKinds,
        opening: modalOpening.current,
      })
      return
    }

    // Criar: sem checagem de Pagana aqui. O formulário de criação só abre por
    // `handleOpenCreate`, atrás de <Can requirePagana> (e que confere Pagana
    // ele mesmo); uma terceira checagem no submit era inalcançável e sem teste.
    if (!form.name.trim()) {
      notify.error('Nome obrigatório', 'Informe o nome do benefício.')
      return
    }

    if (valueDraft.trim() !== '') {
      notify.error(
        'Valor não adicionado',
        'Clique em "Adicionar valor" para incluir o valor digitado, ou apague-o.',
      )
      return
    }

    if (form.valueOptionsCents.length === 0) {
      notify.error(
        'Informe ao menos um valor',
        'O benefício precisa de pelo menos um valor possível.',
      )
      return
    }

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

    createMutation.mutate({
      name: form.name.trim(),
      valueOptionsCents: form.valueOptionsCents,
      establishmentId,
      defaultValidityDays,
      eligibleKinds: form.eligibleKinds,
      opening: modalOpening.current,
    })
  }

  const columns = useMemo<ColumnDef<Benefit, unknown>[]>(() => {
    const base: ColumnDef<Benefit, unknown>[] = [
      {
        id: 'benefit',
        header: 'Benefício',
        meta: { sortKey: 'name' },
        cell: ({ row }) => (
          /*
            A API embute `establishment: { id, name }` em cada benefício. O
            mapa id→nome que existia aqui vinha de uma segunda consulta de
            200 parceiros e ainda falhava acima disso.
          */
          <div className="min-w-0">
            <TruncatedText value={row.original.name} className="text-sm font-bold text-text-base" />
            <TruncatedText
              value={
                row.original.establishment?.name ??
                row.original.establishmentId ??
                'Benefício de segmento'
              }
              className="text-xs font-semibold text-text-muted"
            />
          </div>
        ),
      },
      {
        id: 'value',
        header: 'Valor',
        // Exige a API da lista de valores (400 na API antiga) — ver benefit.types.ts.
        meta: { sortKey: 'valueOptionsCents' },
        cell: ({ row }) => (
          <span className="text-sm font-bold text-text-base">
            {formatValueOptions(valueOptionsOf(row.original))}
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

    if (canEditBenefits) {
      base.push({
        id: 'actions',
        header: 'Ações',
        meta: { align: 'right' },
        cell: ({ row }) => {
          const benefit = row.original
          return (
            // Editar abre o mesmo modal em modo edição: só a elegibilidade é
            // editável (o PATCH leva só `eligibleKinds`); nome, valores,
            // estabelecimento e validade aparecem somente leitura. A coluna
            // só existe com `canEditBenefits` (Pagana + canManageMasterData),
            // por isso não há <Can> aqui: duas expressões que precisam
            // concordar seriam o defeito.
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
              {/* Sem "Excluir" de propósito: o TSE é a fonte de verdade do
                  catálogo, e a API não tem exclusão de benefício por design
                  (`DELETE /benefits/:id` é 405 sempre). Um botão aqui só
                  produzia recusa. */}
            </div>
          )
        },
      })
    }

    return base
  }, [canEditBenefits, handleOpenEdit])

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
          {/*
            Aviso recolhido, aberto sob demanda. No TSE o tipo de brinde não
            diz para quem serve — casal ou PJ é decidido no brinde emitido —,
            então todo benefício sincronizado nasce válido para os dois
            (ADR-0025 do elo-api). Sem isto, quem olha a lista e não vê a
            elegibilidade (só conta Pagana abre o formulário) não tem como
            saber por quê.
          */}
          <Disclosure>
            {({ open }) => (
              <div className="mt-3">
                <DisclosureButton className="inline-flex items-center gap-1.5 text-xs font-bold text-text-muted hover:text-primary transition-colors cursor-pointer">
                  <Info size={14} aria-hidden="true" />
                  Por que todo benefício vale para casal e para PJ?
                  <ChevronDown
                    size={14}
                    aria-hidden="true"
                    className={`transition-transform ${open ? 'rotate-180' : ''}`}
                  />
                </DisclosureButton>
                <DisclosurePanel className="mt-2 max-w-2xl rounded-xl border border-border bg-input p-4 text-sm text-text-muted leading-relaxed">
                  No TSE, o tipo de brinde não diz para quem ele serve. Quem define se o voucher é
                  de casal ou de PJ é o <strong>brinde emitido</strong> — o beneficiário escolhido
                  na hora da emissão. Por isso todo benefício sincronizado do TSE chega válido para
                  os dois. Restringir um benefício a um único tipo é uma decisão feita aqui no Elo,
                  por benefício.
                </DisclosurePanel>
              </div>
            )}
          </Disclosure>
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
              {editingBenefit && (
                <p
                  id={tseNoteId}
                  className="rounded-xl border border-border bg-input/50 px-4 py-3 text-xs font-medium text-text-muted"
                >
                  Nome, valores, estabelecimento e validade não são editáveis aqui; só a
                  elegibilidade.
                </p>
              )}

              {editingBenefit ? (
                <ReadOnlyField
                  label="Nome do Benefício / Brinde"
                  value={editingBenefit.name}
                  noteId={tseNoteId}
                />
              ) : (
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
              )}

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

              {editingBenefit ? (
                <>
                  <ReadOnlyField
                    label="Valores possíveis (R$)"
                    value={formatValueOptions(valueOptionsOf(editingBenefit))}
                    noteId={tseNoteId}
                  />
                  <ReadOnlyField
                    label="Estabelecimento"
                    value={
                      editingBenefit.establishment?.name ?? editingBenefit.establishmentId ?? '—'
                    }
                    noteId={tseNoteId}
                  />
                  <ReadOnlyField
                    label="Validade Padrão (em dias)"
                    value={editingBenefit.defaultValidityDays?.toString() ?? 'Padrão do sistema'}
                    noteId={tseNoteId}
                  />
                </>
              ) : (
                <>
                  <div>
                    <ValueOptionsField
                      label="Valores possíveis (R$)"
                      value={form.valueOptionsCents}
                      onChange={(v) => setForm({ ...form, valueOptionsCents: v })}
                      onDraftChange={setValueDraft}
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
                </>
              )}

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
    </div>
  )
}
