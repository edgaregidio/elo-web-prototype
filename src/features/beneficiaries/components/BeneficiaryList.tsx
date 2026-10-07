import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Edit, MoreHorizontal, Plus, QrCode, X } from 'lucide-react'
import { usePermission } from '../../auth/hooks/use-permission'
import { Can } from '../../auth/components/Can'
import { notify } from '../../../components/@core/CustomToast'
import { PageHeader } from '../../../components/@core/PageHeader'
import { DataTable, type ColumnDef } from '../../../components/list/DataTable'
import { ListToolbar } from '../../../components/list/ListToolbar'
import { StatusBadge } from '../../../components/list/StatusBadge'
import { createBeneficiary, listBeneficiaries, updateBeneficiary } from '../api/beneficiaries-api'
import type { ListBeneficiariesParams } from '../api/beneficiaries-api'
import { Combobox } from '../../../components/common/Combobox'
import { canIssueDirectly } from '../../vouchers/can-issue-directly'
import { IssueVoucherModal } from '../../vouchers/components/IssueVoucherModal'
import type { Voucher } from '../../vouchers/types/voucher.types'
import type {
  Beneficiary,
  BeneficiaryKind,
  CompanyClassification,
  CreateBeneficiaryInput,
  UpdateBeneficiaryInput,
} from '../types/beneficiary.types'
import {
  COMPANY_CLASSIFICATIONS,
  COMPANY_CLASSIFICATION_LABELS,
  companyProfileOf,
  coupleProfileOf,
} from '../types/beneficiary.types'
import type { CapabilityName } from '../../auth/types/auth.types'
import { hasPendingSync, syncBadgeOf } from '../types/beneficiary-sync-badge'
import { normalizeCouplePhoneToE164 } from '../types/couple-phone'
import { queryKeys } from '../../../lib/query/query-keys'
import { describeUpdateBeneficiaryError } from '../update-beneficiary-error'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import { useListState } from '../../../hooks/use-list-state'
import {
  allowsClassificationFilter,
  queryParamsFor,
  type BeneficiaryColumnId,
  type BeneficiaryListPreset,
  type BeneficiaryListPresetId,
} from './beneficiary-list-presets'

/** Rótulo da trilha (`Início › Brindes › …`), igual ao nome do item no menu. */
const BRINDES_BREADCRUMB_LABELS: Record<BeneficiaryListPresetId, string> = {
  pj: 'PJ',
  casais: 'Casais',
  funcionarios: 'Funcionários',
}

// 30s: rápido o bastante para o operador ver o "Sincronizando com o TSE"
// virar SYNCED/CONFLICT sem apertar F5, e devagar o bastante para não
// martelar o elo-api enquanto o write-through está em voo no gav-tse.
const PENDING_SYNC_REFETCH_INTERVAL_MS = 30_000

/**
 * Formulário vazio do preset. O backend RECUSA criação sem `kind`; pela web
 * só se cria PJ (casal vem do TSE — PP-100), com a classificação do preset
 * pré-preenchida ("Novo funcionário" → EMPLOYEE). O `coupleProfile` fica
 * porque o MESMO estado serve ao editor de casal.
 */
function emptyFormFor(preset: BeneficiaryListPreset): CreateBeneficiaryInput {
  return {
    kind: 'COMPANY',
    name: '',
    email: '',
    phone: '',
    coupleProfile: { partnerOneName: '', partnerTwoName: '' },
    companyProfile: {
      document: '',
      legalName: '',
      classification: preset.create?.classification ?? 'UNKNOWN',
    },
  }
}

/**
 * Classificações que o formulário (criar e editar) oferece: só as do preset.
 * Uma de fora tiraria a linha desta lista sem os cuidados do
 * "Classificar como …" (voltar a página, toast com a lista de destino); esse
 * é o caminho para mudar de lista. A `current` entra só se um dado fora do
 * preset chegou aqui, para o campo não aparecer vazio.
 */
function classificationOptionsFor(preset: BeneficiaryListPreset, current: CompanyClassification) {
  const allowed: readonly CompanyClassification[] =
    preset.fixed.classification ?? COMPANY_CLASSIFICATIONS
  const values = allowed.includes(current) ? allowed : [...allowed, current]
  return values.map((c) => ({ value: c, label: COMPANY_CLASSIFICATION_LABELS[c] }))
}

const CLASSIFICATION_BADGES = {
  UNKNOWN: { tone: 'amber', label: COMPANY_CLASSIFICATION_LABELS.UNKNOWN },
  PARTNER: { tone: 'green', label: COMPANY_CLASSIFICATION_LABELS.PARTNER },
  EMPLOYEE: { tone: 'slate', label: COMPANY_CLASSIFICATION_LABELS.EMPLOYEE },
} as const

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

/** Altura usada quando o menu ainda não pôde ser medido (1 item + padding). */
const ROW_MENU_FALLBACK_HEIGHT_PX = 56
const ROW_MENU_GAP_PX = 4
const ROW_MENU_VIEWPORT_MARGIN_PX = 8

/**
 * Onde por o menu fixo: embaixo do gatilho; se não couber, em cima; e nunca
 * fora da janela (mesmo que não caiba em nenhum dos lados).
 */
function rowMenuTopFor(triggerTop: number, triggerBottom: number, menuHeight: number): number {
  const below = triggerBottom + ROW_MENU_GAP_PX
  const fitsBelow = below + menuHeight + ROW_MENU_VIEWPORT_MARGIN_PX <= window.innerHeight
  const top = fitsBelow ? below : triggerTop - ROW_MENU_GAP_PX - menuHeight
  const max = window.innerHeight - menuHeight - ROW_MENU_VIEWPORT_MARGIN_PX
  return Math.max(ROW_MENU_VIEWPORT_MARGIN_PX, Math.min(top, max))
}

/**
 * Id da linha com o menu aberto, lido só pelos gatilhos. Fica em contexto (e
 * não nas deps de `columns`) para abrir/fechar o menu re-renderizar apenas o
 * `aria-expanded` dos gatilhos, sem recriar as colunas da tabela.
 */
const OpenRowMenuIdContext = createContext<string | null>(null)

function RowMenuTrigger({
  beneficiary,
  onToggle,
}: {
  beneficiary: Beneficiary
  onToggle: (beneficiary: Beneficiary, trigger: HTMLElement) => void
}) {
  const openId = useContext(OpenRowMenuIdContext)
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onToggle(beneficiary, e.currentTarget)
      }}
      title="Mais ações"
      aria-label="Mais ações"
      data-row-menu-trigger={beneficiary.id}
      aria-haspopup="menu"
      aria-expanded={openId === beneficiary.id}
      className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
    >
      <MoreHorizontal size={18} />
    </button>
  )
}

export function BeneficiaryList({ preset }: { preset: BeneficiaryListPreset }) {
  const emptyForm = useMemo(() => emptyFormFor(preset), [preset])
  const queryClient = useQueryClient()
  const { user, isPagana, hasPermission } = usePermission()
  const canIssue = canIssueDirectly(user, hasPermission('canIssueVouchers'))
  // Booleano nas deps do memo das colunas: só muda quando a permissão muda, e o
  // menu da linha não reconstrói a tabela ao abrir/fechar.
  const canGenerateCorporateGifts = hasPermission('canGenerateCorporateGifts')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [editingBeneficiary, setEditingBeneficiary] = useState<Beneficiary | null>(null)
  const [issuingBeneficiary, setIssuingBeneficiary] = useState<Beneficiary | null>(null)
  const [form, setForm] = useState<CreateBeneficiaryInput>(emptyForm)
  // Menu "…" da linha (só PJ/funcionários) e a confirmação de reclassificar.
  // O menu é `fixed` na posição do gatilho porque o DataTable rola em
  // `overflow-x-auto`, que cortaria um menu absoluto nas últimas linhas.
  const [rowMenu, setRowMenu] = useState<{
    beneficiary: Beneficiary
    triggerTop: number
    triggerBottom: number
    right: number
  } | null>(null)
  // `top` do menu, calculado depois de montar (para medir a altura real).
  const [rowMenuTop, setRowMenuTop] = useState(0)
  const [reclassifying, setReclassifying] = useState<Beneficiary | null>(null)

  useEscapeKey(() => {
    setShowCreateModal(false)
    setEditingBeneficiary(null)
  }, showCreateModal || !!editingBeneficiary)

  const toggleRowMenu = useCallback((beneficiary: Beneficiary, trigger: HTMLElement) => {
    const rect = trigger.getBoundingClientRect()
    setRowMenu((atual) =>
      atual?.beneficiary.id === beneficiary.id
        ? null
        : {
            beneficiary,
            triggerTop: rect.top,
            triggerBottom: rect.bottom,
            // `clientWidth`, não `innerWidth`: o `right` de um `fixed` é
            // medido sem a barra de rolagem vertical.
            right: document.documentElement.clientWidth - rect.right,
          },
    )
  }, [])
  const closeRowMenu = useCallback(() => setRowMenu(null), [])
  const rowMenuRef = useRef<HTMLDivElement>(null)
  const rowMenuItemRef = useRef<HTMLButtonElement>(null)
  // Id da linha cujo gatilho recebe o foco de volta quando o menu fecha pelo
  // teclado. Guardado por id (e não pelo elemento) porque a célula é recriada
  // quando `rowMenu` muda.
  const returnFocusToRef = useRef<string | null>(null)
  const closeRowMenuToTrigger = useCallback(() => {
    returnFocusToRef.current = rowMenu?.beneficiary.id ?? null
    setRowMenu(null)
  }, [rowMenu])
  useEscapeKey(closeRowMenuToTrigger, !!rowMenu)
  useLayoutEffect(() => {
    if (!rowMenu) return
    const height = rowMenuRef.current?.offsetHeight || ROW_MENU_FALLBACK_HEIGHT_PX
    setRowMenuTop(rowMenuTopFor(rowMenu.triggerTop, rowMenu.triggerBottom, height))
  }, [rowMenu])
  // O menu flutua fora da linha no DOM, então o Tab não chegaria nele a
  // partir do gatilho: ao abrir, o foco vai para o item; ao fechar pelo
  // teclado, volta para o gatilho.
  useEffect(() => {
    if (rowMenu) {
      rowMenuItemRef.current?.focus()
      return
    }
    const id = returnFocusToRef.current
    if (!id) return
    returnFocusToRef.current = null
    document.querySelector<HTMLElement>(`[data-row-menu-trigger="${CSS.escape(id)}"]`)?.focus()
  }, [rowMenu])
  // Foco da confirmação de reclassificar: ao abrir, vai para "Cancelar" (a
  // escolha que não muda nada); ao fechar, volta para o "Mais ações" da linha
  // — ou para o título da página quando a linha saiu da lista (sucesso).
  const headingRef = useRef<HTMLHeadingElement>(null)
  const reclassifyCancelRef = useRef<HTMLButtonElement>(null)
  const previousReclassifyingRef = useRef<Beneficiary | null>(null)
  const focusHeadingAfterReclassifyRef = useRef(false)
  useEffect(() => {
    const previous = previousReclassifyingRef.current
    previousReclassifyingRef.current = reclassifying
    if (reclassifying) {
      reclassifyCancelRef.current?.focus()
      return
    }
    if (!previous) return
    const toHeading = focusHeadingAfterReclassifyRef.current
    focusHeadingAfterReclassifyRef.current = false
    const trigger = toHeading
      ? null
      : document.querySelector<HTMLElement>(`[data-row-menu-trigger="${CSS.escape(previous.id)}"]`)
    ;(trigger ?? headingRef.current)?.focus()
  }, [reclassifying])

  // Clique fora fecha; rolar ou redimensionar tiraria o menu fixo de cima do
  // gatilho, então também fecha. O próprio gatilho fica de fora do "clique
  // fora" porque ele já alterna o menu no seu onClick.
  useEffect(() => {
    if (!rowMenu) return
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node
      if (rowMenuRef.current?.contains(target)) return
      if (target instanceof Element && target.closest('[data-row-menu-trigger]')) return
      closeRowMenu()
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('resize', closeRowMenu)
    window.addEventListener('scroll', closeRowMenu, true)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('resize', closeRowMenu)
      window.removeEventListener('scroll', closeRowMenu, true)
    }
  }, [rowMenu, closeRowMenu])

  // O filtro fixo do preset NUNCA passa por aqui (nem URL, nem chip): só o
  // filtro opcional de classificação, e só em presets que o declaram.
  const list = useListState({
    filters: preset.classificationFilter ? ['classification'] : [],
    defaultSort: 'name',
  })

  // Um `?classification=` fora do que o preset permite já é ignorado pela
  // consulta (`queryParamsFor`); aqui ele só sai da URL, o que também tira o
  // chip da toolbar. Limpeza silenciosa: a página do link fica.
  const urlClassification = list.filters.classification
  const invalidUrlClassification =
    urlClassification !== undefined && !allowsClassificationFilter(preset, urlClassification)
  const { setFilter } = list
  useEffect(() => {
    if (invalidUrlClassification) setFilter('classification', null, { keepPage: true })
  }, [invalidUrlClassification, setFilter])

  const params = queryParamsFor(preset, list.queryParams as ListBeneficiariesParams)
  const beneficiariesQuery = useQuery({
    // O spread é só de tipo: `ListBeneficiariesParams` é interface, sem
    // index signature, e não entra direto como `Record<string, unknown>`.
    queryKey: queryKeys.beneficiaries.list({ ...params }),
    queryFn: () => listBeneficiaries(params),
    // Mantém `total`/linhas da página anterior visíveis enquanto a nova
    // carrega — sem isto `data` fica `undefined` entre páginas/filtros e o
    // título "Prestadores PJ (123)" pisca para "Prestadores PJ" a cada clique.
    placeholderData: keepPreviousData,
    // Forma de função: só reagenda enquanto a página CARREGADA tiver alguma
    // linha PENDING (write-through em voo no gav-tse). Sem isso, toda tela de
    // beneficiários ficaria batendo rede de 30 em 30s pra sempre, mesmo
    // quando não há nada em sincronização.
    refetchInterval: (query) =>
      hasPendingSync(query.state.data?.items ?? []) ? PENDING_SYNC_REFETCH_INTERVAL_MS : false,
  })

  const createMutation = useMutation({
    mutationFn: createBeneficiary,
    meta: { skipGlobalErrorToast: true },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all })
      notify.success(
        preset.create?.successTitle ?? 'Beneficiário cadastrado',
        'O cadastro foi adicionado com sucesso.',
      )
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

  const reclassifyTarget = preset.reclassify
  const reclassifyMutation = useMutation({
    mutationFn: (beneficiary: Beneficiary) =>
      updateBeneficiary(beneficiary.id, {
        companyProfile: { classification: reclassifyTarget!.to },
      }),
    onSuccess: async (_data, beneficiary) => {
      notify.success(
        'Classificação atualizada',
        `${beneficiary.name} agora está em ${reclassifyTarget!.destinationTitle}.`,
      )
      // Era a única linha de uma página que não é a primeira: sem ela a página
      // ficaria vazia, então volta uma. Decidido sobre o snapshot ANTES da
      // invalidação — é exatamente o que "só esta linha nesta página" quer dizer.
      if (beneficiariesQuery.data?.items.length === 1 && list.page > 1) list.setPage(list.page - 1)
      // A linha sai desta lista e aparece na outra sem recarregar a página.
      // O diálogo só fecha DEPOIS: fechar antes deixaria a linha ainda
      // clicável com o dado velho até o refetch voltar (o botão mostra
      // "Confirmando..." enquanto esta promise não resolve).
      await queryClient.invalidateQueries({ queryKey: queryKeys.beneficiaries.all })
      // A linha vai sumir desta lista: o foco não pode ficar num gatilho que
      // deixa de existir.
      focusHeadingAfterReclassifyRef.current = true
      setReclassifying(null)
    },
    // A confirmação continua aberta: o operador pode repetir ou cancelar.
    onError: (err) => {
      notify.error(
        'Não foi possível reclassificar',
        describeUpdateBeneficiaryError(err).description,
      )
    },
  })

  // Escape fecha a confirmação, menos com o PATCH em voo (como o backdrop).
  const closeReclassify = useCallback(() => setReclassifying(null), [])
  useEscapeKey(closeReclassify, !!reclassifying && !reclassifyMutation.isPending)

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

  // O voucher já saiu (o modal cuidou da emissão, da recusa e da
  // invalidação); daqui só sai o aviso de que foi emitido. Esta tela não
  // manda e-mail nem fala de e-mail (decisão de 24/09, PP-172): o ticket vai
  // por e-mail pelo envelope da tela de Vouchers ou pelo envio automático
  // (produção, quando ligado).
  const handleVoucherIssued = (voucher: Voucher, beneficiary: Beneficiary) => {
    const codigo = voucher.code || voucher.id.slice(0, 8)
    notify.success(
      'Voucher emitido com sucesso!',
      `Voucher #${codigo} gerado para ${beneficiary.name}.`,
    )
  }

  const total = beneficiariesQuery.data?.total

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

    // Pela web só se cria PJ (casal vem do TSE — PP-100). Só o perfil PJ vai
    // no corpo: o perfil do outro tipo é 400 no backend, nunca ignorado.
    createMutation.mutate({
      kind: 'COMPANY',
      name: form.name.trim(),
      email: form.email?.trim() || undefined,
      phone: form.phone?.trim() || undefined,
      companyProfile: {
        document: form.companyProfile?.document?.trim() || null,
        legalName: form.companyProfile?.legalName?.trim() || null,
        classification: form.companyProfile?.classification ?? 'UNKNOWN',
      },
    })
  }

  const columns = useMemo<ColumnDef<Beneficiary, unknown>[]>(() => {
    const nomeEEmail = (b: Beneficiary) => (
      <div>
        <p className="text-sm font-bold text-text-base">{b.name}</p>
        <p className="text-xs font-semibold text-text-muted">{b.email ?? '—'}</p>
      </div>
    )
    const all: Record<BeneficiaryColumnId, ColumnDef<Beneficiary, unknown>> = {
      beneficiary: {
        id: 'beneficiary',
        header: 'Nome',
        meta: { sortKey: 'name' },
        cell: ({ row }) => nomeEEmail(row.original),
      },
      // `name` do casal já é o derivado "nome1 e nome2".
      couple: {
        id: 'couple',
        header: 'Casal',
        meta: { sortKey: 'name' },
        cell: ({ row }) => nomeEEmail(row.original),
      },
      document: {
        id: 'document',
        header: preset.documentHeader,
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-text-muted">
            {companyProfileOf(row.original)?.document ?? '—'}
          </span>
        ),
      },
      classification: {
        id: 'classification',
        header: 'Classificação',
        cell: ({ row }) => {
          const classification = companyProfileOf(row.original)?.classification
          if (!classification) return <span className="text-sm text-text-muted">—</span>
          const badge = CLASSIFICATION_BADGES[classification]
          return <StatusBadge tone={badge.tone} label={badge.label} />
        },
      },
      phone: {
        id: 'phone',
        header: 'Telefone',
        cell: ({ row }) => (
          <span className="text-sm font-semibold text-text-muted">{row.original.phone ?? '—'}</span>
        ),
      },
      sync: {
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
      actions: {
        id: 'actions',
        header: 'Ações',
        meta: { align: 'right' },
        cell: ({ row }) => {
          const beneficiary = row.original
          const { editavel, gate } = editPolicyOf(beneficiary)
          return (
            <div className="inline-flex items-center gap-2">
              {/* Mesma regra do "Novo Voucher" em Vouchers: quem não emite
                    diretamente não ganha o botão, em vez de um 403 da API. E
                    casal só a Pagana emite pela web — para a conta central o
                    modal abriria travado, sem ter o que escolher. */}
              {canIssue &&
                (isPagana || beneficiary.kind === 'COMPANY') &&
                (beneficiary.kind !== 'COMPANY' || isPagana || canGenerateCorporateGifts) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      setIssuingBeneficiary(beneficiary)
                    }}
                    title="Emitir Voucher (QR Code)"
                    aria-label="Emitir Voucher (QR Code)"
                    className="rounded-xl border border-border p-2 text-text-muted transition-colors hover:border-primary hover:text-primary cursor-pointer"
                  >
                    <QrCode size={18} />
                  </button>
                )}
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
              {/* Reclassificar PJ ↔ funcionário: qualquer canManageMasterData,
                  sem exigir Pagana — classificação é dado do Elo, não do TSE. */}
              {preset.reclassify && beneficiary.kind === 'COMPANY' && (
                <Can perform="canManageMasterData">
                  <RowMenuTrigger beneficiary={beneficiary} onToggle={toggleRowMenu} />
                </Can>
              )}
            </div>
          )
        },
      },
    }
    return preset.columns.map((id) => all[id])
  }, [handleOpenEdit, canIssue, canGenerateCorporateGifts, isPagana, preset, toggleRowMenu])

  return (
    <div className="flex flex-col gap-6 md:gap-8 animate-in fade-in slide-in-from-bottom-4 duration-500 px-1 pb-10">
      <PageHeader
        breadcrumb={[
          { label: 'Início', to: '/' },
          { label: 'Brindes' },
          { label: BRINDES_BREADCRUMB_LABELS[preset.id] },
        ]}
        title={
          total === undefined ? preset.title : `${preset.title} (${total.toLocaleString('pt-BR')})`
        }
        subtitle={preset.subtitle}
        titleRef={headingRef}
        badges={
          preset.badge && <StatusBadge tone="slate" label={preset.badge} />
        }
        primaryAction={
          preset.create && (
            <Can perform="canManageMasterData" capability="beneficiaryWrites" requirePagana>
              <button
                type="button"
                onClick={handleOpenCreate}
                className="inline-flex items-center justify-center gap-2 rounded-2xl bg-primary px-5 py-3 text-sm font-black text-white hover:bg-primary-hover transition-colors"
              >
                <Plus size={18} /> {preset.create.label}
              </button>
            </Can>
          )
        }
      />

      <ListToolbar
        list={list}
        searchPlaceholder="Pesquisar por nome, e-mail ou telefone..."
        advancedFields={
          preset.classificationFilter
            ? [
                {
                  type: 'select',
                  name: 'classification',
                  label: 'Classificação',
                  options: preset.classificationFilter.map((c) => ({
                    value: c,
                    label: COMPANY_CLASSIFICATION_LABELS[c],
                  })),
                },
              ]
            : undefined
        }
      />

      <OpenRowMenuIdContext.Provider value={rowMenu?.beneficiary.id ?? null}>
        <DataTable
          columns={columns}
          data={beneficiariesList}
          total={total ?? 0}
          list={list}
          isPending={beneficiariesQuery.isPending}
          isError={beneficiariesQuery.isError}
          onRetry={() => void beneficiariesQuery.refetch()}
          emptyMessage={preset.emptyMessage}
        />
      </OpenRowMenuIdContext.Provider>

      {/* Modal de Emissão de Voucher (QR Code) — o mesmo de "Novo Voucher" */}
      {issuingBeneficiary && (
        <IssueVoucherModal
          fixedBeneficiary={issuingBeneficiary}
          onClose={() => setIssuingBeneficiary(null)}
          onIssued={handleVoucherIssued}
        />
      )}

      {rowMenu && preset.reclassify && (
        <div
          ref={rowMenuRef}
          role="menu"
          aria-label="Mais ações"
          style={{ top: rowMenuTop, right: rowMenu.right }}
          className="fixed z-50 min-w-56 rounded-2xl border border-border bg-card p-1.5 shadow-xl"
          // O menu é renderizado fora da linha (fixed), então um Tab a partir
          // do único item leva o foco para o que vier depois da TABELA no
          // DOM, não para o gatilho — sem isto o menu fica aberto, flutuando
          // sobre a linha, com aria-expanded="true" preso no gatilho.
          //
          // O próprio gatilho fica de fora: um clique nele para ALTERNAR
          // (fechar) move o foco para ele ANTES do `onClick` do gatilho
          // rodar, então fechar aqui também faria o toggle ver "já fechado"
          // e abrir de novo — exatamente o oposto do clique.
          onBlur={(event) => {
            const next = event.relatedTarget as Element | null
            if (next && rowMenuRef.current?.contains(next)) return
            if (next?.closest('[data-row-menu-trigger]')) return
            closeRowMenu()
          }}
        >
          <button
            type="button"
            ref={rowMenuItemRef}
            role="menuitem"
            onClick={() => {
              setReclassifying(rowMenu.beneficiary)
              setRowMenu(null)
            }}
            className="w-full rounded-xl px-3 py-2 text-left text-sm font-bold text-text-base hover:bg-primary/10 cursor-pointer"
          >
            {preset.reclassify.label}
          </button>
        </div>
      )}

      {reclassifying && preset.reclassify && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => {
              if (!reclassifyMutation.isPending) setReclassifying(null)
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reclassify-title"
            className="relative w-full max-w-md rounded-3xl border border-border bg-card p-8 shadow-2xl animate-in zoom-in-95 duration-200"
          >
            <h2
              id="reclassify-title"
              className="text-2xl font-black tracking-tighter text-text-base mb-4"
            >
              {preset.reclassify.label}
            </h2>
            <p className="text-sm text-text-muted">
              Confirmar a reclassificação de <strong>{reclassifying.name}</strong>? Ele sai desta
              lista e passa para {preset.reclassify.destinationTitle}.
            </p>
            <div className="flex justify-end gap-3 pt-6">
              <button
                ref={reclassifyCancelRef}
                type="button"
                onClick={closeReclassify}
                disabled={reclassifyMutation.isPending}
                className="px-6 py-3 rounded-2xl border border-border font-bold text-text-muted hover:bg-border/50 transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => reclassifyMutation.mutate(reclassifying)}
                disabled={reclassifyMutation.isPending}
                className="px-6 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-bold transition-all shadow-lg shadow-primary/20 active:scale-95 cursor-pointer disabled:opacity-50"
              >
                {reclassifyMutation.isPending ? 'Confirmando...' : 'Confirmar'}
              </button>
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
                {editingBeneficiary ? preset.editTitle : preset.create?.label}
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
                        options={classificationOptionsFor(
                          preset,
                          form.companyProfile?.classification ?? 'UNKNOWN',
                        )}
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

                  {/* Só o perfil PJ: pela web não se cria casal (PP-100) e
                      mandar o perfil do outro tipo é 400 no backend. A
                      classificação vem do preset e só troca entre as classes
                      dele (`classificationOptionsFor`). */}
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
                                (value as (typeof COMPANY_CLASSIFICATIONS)[number]) ?? 'UNKNOWN',
                            },
                          })
                        }
                        options={classificationOptionsFor(
                          preset,
                          form.companyProfile?.classification ?? 'UNKNOWN',
                        )}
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
