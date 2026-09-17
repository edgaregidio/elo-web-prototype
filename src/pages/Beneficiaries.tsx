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
import { describeIssueVoucherError } from '../features/vouchers/issue-voucher-error'
import type {
  Beneficiary,
  BeneficiaryKind,
  CreateBeneficiaryInput,
  UpdateBeneficiaryInput,
} from '../features/beneficiaries/types/beneficiary.types'
import {
  BENEFICIARY_KINDS,
  BENEFICIARY_KIND_LABELS,
  COMPANY_CLASSIFICATIONS,
  COMPANY_CLASSIFICATION_LABELS,
  companyProfileOf,
  coupleProfileOf,
} from '../features/beneficiaries/types/beneficiary.types'
import type { CapabilityName } from '../features/auth/types/auth.types'
import { hasPendingSync, syncBadgeOf } from '../features/beneficiaries/types/beneficiary-sync-badge'
import { normalizeCouplePhoneToE164 } from '../features/beneficiaries/types/couple-phone'
import { queryKeys } from '../lib/query/query-keys'
import { describeUpdateBeneficiaryError } from '../features/beneficiaries/update-beneficiary-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../lib/api/describe-api-error'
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

/**
 * Quem pode ter editor nesta linha, e atrás de qual kill switch.
 *
 * `editavel`: PJ sempre (classification/phone/email são do Elo). Casal SÓ se
 * vier do TSE — a única escrita de casal que o elo-api aceita é o
 * write-through, e um casal nascido no Elo (`source: 'INTERNAL'`) cai no
 * `assertOnlyEloOwnedFields('BENEFICIARY_COUPLE', …)`, cuja lista de campos
 * do Elo é VAZIA: todo save seria 409 traduzido no genérico "Não foi
 * possível atualizar o beneficiário". Melhor não oferecer o botão.
 *
 * `gate`: casal é gateado por `coupleWriteThrough`, o kill switch deste
 * caminho especificamente (`beneficiaryWrites` rege criação/desativação, que
 * não muda aqui). PJ não tem gate de capability — `capability={undefined}` no
 * `<Can>` é o mesmo que não passar, o que deixa os dois casos caberem no
 * MESMO bloco de botão em vez de dois blocos quase idênticos.
 * Reativação do editor local de PJ:
 * docs/tech-debt/2026-09-03-escrita-local-de-master-data-desligada.md
 */
function editPolicyOf(beneficiary: Beneficiary): {
  editavel: boolean
  gate: CapabilityName | undefined
} {
  if (beneficiary.kind === 'COMPANY') return { editavel: true, gate: undefined }
  return { editavel: beneficiary.source === 'TSE', gate: 'coupleWriteThrough' }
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
    refetchInterval: (query) =>
      hasPendingSync(query.state.data?.items ?? []) ? PENDING_SYNC_REFETCH_INTERVAL_MS : false,
  })

  const createMutation = useMutation({
    mutationFn: createBeneficiary,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all })
      notify.success('Beneficiário cadastrado', 'O beneficiário foi adicionado com sucesso.')
      setShowCreateModal(false)
      setForm(emptyForm)
    },
    onError: (err) => {
      notify.error(
        'Erro ao cadastrar',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: {
            400: 'Revise os campos: o servidor recusou o corpo do cadastro.',
            403: 'Seu usuário não tem permissão para cadastrar beneficiários.',
          },
          fallback: 'Não foi possível cadastrar o beneficiário.',
        }),
      )
    },
  })

  const updateMutation = useMutation({
    mutationFn: (vars: { id: string; input: UpdateBeneficiaryInput; kind: BeneficiaryKind }) =>
      updateBeneficiary(vars.id, vars.input),
    onSuccess: async (_data, variables) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all })
      // Casal é write-through: o PATCH pode ter voltado 202 com os valores
      // ANTIGOS e sync.status = PENDING (a web não distingue 202 de 200). O
      // toast de PJ prometeria uma atualização que ainda não aconteceu; a
      // invalidação acima já garante que a linha mostra o selo PENDING assim
      // que a query for relida — não pintamos o valor novo aqui.
      if (variables.kind === 'COUPLE') {
        notify.success('Enviado ao TSE, aguardando confirmação')
      } else {
        notify.success('Beneficiário atualizado', 'Os dados do beneficiário foram atualizados.')
      }
      setEditingBeneficiary(null)
      setForm(emptyForm)
    },
    onError: (err) => {
      const { title, description } = describeUpdateBeneficiaryError(err)
      notify.error(title, description)
    },
  })

  const issueVoucherMutation = useMutation({
    mutationFn: issueVoucher,
    onSuccess: async (voucher) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.vouchers.all })
      const codigo = voucher.code || voucher.id.slice(0, 8)
      const email = issuingBeneficiary?.email?.trim()

      // Um toast por resultado, e o resultado aqui é SUCESSO. O `<Toaster
      // expand={false}>` empilha os toasts com o mais novo por cima, então um
      // warning disparado logo depois do sucesso era a única coisa que o
      // operador lia — e "E-mail não enviado" lia como emissão falhada. A
      // ausência de e-mail é um fato sobre o cadastro, não uma falha da
      // operação: vai na descrição do sucesso.
      notify.success(
        'Voucher emitido com sucesso!',
        email
          ? `Voucher #${codigo} gerado para ${issuingBeneficiary?.name}.`
          : `Voucher #${codigo} gerado para ${issuingBeneficiary?.name}. ` +
              'Sem e-mail cadastrado, o ticket não foi enviado por e-mail.',
      )

      if (email) {
        try {
          await sendVoucherEmail({
            voucherId: voucher.id,
            email,
          })
          notify.success('E-mail enfileirado!', `O ticket foi enviado para o e-mail: ${email}.`)
        } catch {
          // O voucher EXISTE; só o envio falhou. Aviso, não erro — o título
          // tem que dizer o que deu certo antes do que deu errado.
          notify.warning(
            'Voucher emitido, e-mail não enviado',
            'O voucher foi emitido, mas não foi possível enviar o e-mail. ' +
              'Reenvie pela tela de Vouchers.',
          )
        }
      }

      setIssuingBeneficiary(null)
      setSelectedBenefitId('')
    },
    onError: (err) => {
      // A tradução (códigos do `issue-voucher.service`, 403, 404, fallback)
      // é a mesma da tela de Vouchers, por isso vive em um lugar só.
      const { title, description } = describeIssueVoucherError(err, issuingBeneficiary?.kind)
      notify.error(title, description)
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
      const casal = coupleProfileOf(beneficiary)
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

    if (editingBeneficiary) {
      // Casal: write-through pro TSE. `name` NUNCA entra no body — é
      // derivado (`nome1 e nome2`) e a API responde 400
      // COUPLE_NAME_IS_DERIVED se vier, mesmo sem mudar. `phone` precisa
      // estar em E.164 de celular brasileiro antes de sair daqui — se não
      // der pra normalizar o que o operador digitou, bloqueia o submit sem
      // disparar nenhum request (o 400 COUPLE_PHONE_NOT_BRAZILIAN existe,
      // mas não é o operador que deveria descobrir o formato por ele).
      if (editingBeneficiary.kind === 'COUPLE') {
        const telefoneDigitado = form.phone?.trim() ?? ''
        const telefoneAtual = editingBeneficiary.phone ?? ''
        // "Intocado" comparado ANTES de normalizar, na string crua que o form
        // carregou: um telefone legado que a regex do gav-tse não aceita não
        // pode travar o submit de quem só veio corrigir um nome de parceiro.
        const telefoneIntocado = telefoneDigitado === telefoneAtual
        const telefone = telefoneDigitado ? normalizeCouplePhoneToE164(telefoneDigitado) : null
        if (!telefoneIntocado && telefoneDigitado && !telefone) {
          notify.error(
            'Telefone inválido',
            'Informe um celular brasileiro com DDD, por exemplo (62) 99999-0000.',
          )
          return
        }

        const casalAtual = coupleProfileOf(editingBeneficiary)
        const parceiroUm = form.coupleProfile?.partnerOneName?.trim() || null
        const parceiroDois = form.coupleProfile?.partnerTwoName?.trim() || null
        const email = form.email?.trim() || null
        // O lado atual do telefone entra normalizado também, senão o operador
        // que redigita o MESMO número noutro formato ("(62) 99999-0000" para
        // um "+5562999990000" guardado) contaria como mudança.
        const telefoneAtualNormalizado = telefoneAtual
          ? normalizeCouplePhoneToE164(telefoneAtual)
          : null

        // Só o que MUDOU entra no body. A rota de update do elo-api é
        // parcial e lê os três estados de cada chave de forma diferente:
        // ausente = "não mexe", `null` = "APAGA", valor = "grava". Mandar as
        // quatro chaves sempre transforma um campo intocado em comando de
        // apagar no TSE — e `phone` chega `null` do Elo hoje como estado
        // NORMAL (a cadeia de sync que preenche o celular ainda não subiu),
        // não como campo vazio esperando ser preenchido. Sem esta filtragem,
        // um operador que só arruma "Parceiro 1" manda `phone: null`, que
        // vira `mobileAreaCode`/`mobileNumber` zerados no banco legado.
        const input: UpdateBeneficiaryInput = {}
        if (email !== (editingBeneficiary.email ?? null)) input.email = email
        if (!telefoneIntocado && telefone !== telefoneAtualNormalizado) input.phone = telefone
        if (
          parceiroUm !== (casalAtual?.partnerOneName ?? null) ||
          parceiroDois !== (casalAtual?.partnerTwoName ?? null)
        ) {
          // O perfil viaja INTEIRO quando qualquer um dos dois nomes muda: o
          // backend deriva `name` de nome1 + nome2, então mandar meio par
          // deixaria o outro lado ambíguo.
          input.coupleProfile = { partnerOneName: parceiroUm, partnerTwoName: parceiroDois }
        }

        if (Object.keys(input).length === 0) {
          // Nada mudou: um PATCH aqui viraria um comando à toa no TSE e um
          // selo PENDING que nunca representou edição nenhuma.
          notify.warning('Nada a atualizar', 'Nenhum campo foi alterado.')
          setShowCreateModal(false)
          setEditingBeneficiary(null)
          setForm(emptyForm)
          return
        }

        updateMutation.mutate({ id: editingBeneficiary.id, kind: 'COUPLE', input })
        return
      }

      // PJ: só os campos que o Elo é dono: name, document e legalName são do
      // TSE, e um PATCH que os tocasse responderia 409. Nem entram no body.
      updateMutation.mutate({
        id: editingBeneficiary.id,
        kind: 'COMPANY',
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
          const { editavel, gate } = editPolicyOf(beneficiary)
          return (
            <div className="inline-flex items-center gap-2">
              <StatusBadge tone={badge.tone} label={badge.label} />
              {/* "Tentar de novo" reabre o MESMO editor que "Editar" usa, com
                  os valores atuais, para o operador corrigir o campo que o
                  gav-tse rejeitou e reenviar por conta própria — nunca é
                  retry cego. Mesma política do "Editar" da linha: sem editor
                  atrás dele, reabrir um formulário cujo "Salvar" está
                  escondido não ajuda o operador. O selo "Falhou: <erro>"
                  continua visível de qualquer jeito — o operador precisa
                  SABER que falhou mesmo sem rota de correção pela tela. */}
              {beneficiary.sync.status === 'CONFLICT' && editavel && (
                <Can perform="canManageMasterData" capability={gate} requirePagana>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleOpenEdit(beneficiary)
                    }}
                    className="text-xs font-bold text-primary hover:text-primary-hover cursor-pointer underline underline-offset-2"
                  >
                    Tentar de novo
                  </button>
                </Can>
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
          const { editavel, gate } = editPolicyOf(beneficiary)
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
              {/* Quem ganha editor e atrás de qual gate está em
                  `editPolicyOf` — aqui só o botão. */}
              {editavel && (
                <Can perform="canManageMasterData" capability={gate} requirePagana>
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
                editingBeneficiary.kind === 'COMPANY' ? (
                  <>
                    {/* Editar PJ. name, document e legalName são do TSE:
                        mostrados como contexto, nunca como input, e nunca vão
                        no PATCH — um input desabilitado que parece editável é
                        pior que uma linha de texto. */}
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
                    {/* Editar casal: write-through pro TSE. `name` é MOSTRADO
                        desabilitado, não escondido — diferente do CNPJ/Razão
                        social do ramo PJ acima (contexto em texto puro, sem
                        parecer campo), aqui faz sentido continuar parecendo um
                        campo de formulário porque ELE MUDA sozinho quando os
                        Parceiros abaixo forem corrigidos e a sincronização
                        confirmar — um <input disabled> deixa essa relação
                        óbvia; uma div de só-leitura a esconderia. */}
                    <div>
                      <label
                        htmlFor="casal-nome"
                        className="mb-2 block text-sm font-bold text-text-base"
                      >
                        Nome
                      </label>
                      <input
                        id="casal-nome"
                        type="text"
                        value={editingBeneficiary.name}
                        disabled
                        readOnly
                        className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-muted outline-none disabled:cursor-not-allowed disabled:opacity-70"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="mb-2 block text-sm font-bold text-text-base">
                          Parceiro 1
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
                          className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                        />
                      </div>
                      <div>
                        <label className="mb-2 block text-sm font-bold text-text-base">
                          Parceiro 2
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
                          className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                        />
                      </div>
                    </div>

                    <p className="text-xs text-text-muted">
                      Nome é calculado pelo TSE a partir de Parceiro 1 e Parceiro 2 — corrigir os
                      nomes aqui envia o comando ao TSE, e o Nome se atualiza sozinho quando a
                      sincronização confirmar.
                    </p>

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
                      <label className="mb-2 block text-sm font-bold text-text-base">Celular</label>
                      <input
                        type="text"
                        value={form.phone ?? ''}
                        onChange={(e) => setForm({ ...form, phone: e.target.value })}
                        placeholder="(62) 99999-0000"
                        className="h-12 w-full rounded-xl border border-border bg-input px-4 text-text-base outline-none focus:border-primary transition-all"
                      />
                      <p className="mt-1 text-xs text-text-muted">
                        Vazio é normal: o TSE só devolve o celular depois que a cadeia de
                        sincronização automática estiver rodando. Preencher aqui envia o comando de
                        atualização ao TSE.
                      </p>
                    </div>
                  </>
                )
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
