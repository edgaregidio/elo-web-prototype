import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QrCode, Ticket, X } from 'lucide-react'
import { ApiError } from '../../../lib/api/api-error'
import { notify } from '../../../components/@core/CustomToast'
import { Combobox, PICKER_PAGE_SIZE } from '../../../components/common/Combobox'
import { formatCentsBRL } from '../../../lib/format'
import { useEscapeKey } from '../../../hooks/use-escape-key'
import { queryKeys } from '../../../lib/query/query-keys'
import { usePermission } from '../../auth/hooks/use-permission'
import { getBeneficiary, listBeneficiaries } from '../../beneficiaries/api/beneficiaries-api'
import type { Beneficiary } from '../../beneficiaries/types/beneficiary.types'
import { BENEFICIARY_KIND_LABELS } from '../../beneficiaries/types/beneficiary.types'
import { getBenefit, listBenefits } from '../../benefits/api/benefits-api'
import { isIssuable } from '../../benefits/is-issuable'
import { formatValueRange, valueOptionsOf } from '../../benefits/value-options'
import type { Benefit } from '../../benefits/types/benefit.types'
import { getBeneficiaryActiveVouchers, issueVoucher } from '../api/vouchers-api'
import { useIssueScope } from '../hooks/use-issue-scope'
import { describeIssueVoucherError } from '../issue-voucher-error'
import { invalidateVoucherCounts } from '../voucher-counts'
import type { ActiveVoucherItem, Voucher } from '../types/voucher.types'
import { ActiveVoucherWarningDialog } from './ActiveVoucherWarningDialog'

/** PP-144: `IssueVoucherDto.justification` — 15..500 code points Unicode. */
const JUSTIFICATION_MIN_LENGTH = 15
const JUSTIFICATION_MAX_LENGTH = 500

export interface IssueVoucherModalProps {
  /**
   * Beneficiário já decidido — o botão da linha em Beneficiários. Com ele o
   * modal é "Emitir Voucher" para aquele nome e não tem picker; sem ele é
   * "Novo Voucher" e o beneficiário é buscado aqui dentro.
   */
  fixedBeneficiary?: Beneficiary
  onClose: () => void
  /**
   * O voucher SAIU. O que vem depois é da página (hoje as duas só avisam; o
   * e-mail sai pelo envelope de Vouchers ou pelo envio automático) — e o
   * modal só fecha quando isto terminar.
   */
  onIssued: (voucher: Voucher, beneficiary: Beneficiary) => void | Promise<void>
}

function benefitLabel(benefit: Benefit): string {
  const priceStr = formatValueRange(valueOptionsOf(benefit))
  return (
    benefit.displayLabel ||
    (benefit.establishment?.name
      ? `${benefit.name} [${benefit.establishment.name}]`
      : `${benefit.name} - ${priceStr}`)
  )
}

/**
 * O ÚNICO formulário de emissão de voucher da web. Beneficiários e Vouchers
 * emitem pela mesma rota (`POST /vouchers`), com as mesmas perguntas — empresa
 * emissora e sala de vendas conforme o vínculo (`useIssueScope`) — e os
 * mesmos códigos de recusa. Eram duas cópias; a de Beneficiários ficou sem
 * as perguntas de estrutura e passou a levar 422 `ISSUER_COMPANY_REQUIRED`
 * para a conta Pagana sem vínculo, sem lugar nenhum para escolher a empresa.
 *
 * Monte só enquanto aberto (`{aberto && <IssueVoucherModal/>}`): o estado
 * nasce limpo a cada abertura e não há `reset` para esquecer.
 */
export function IssueVoucherModal({ fixedBeneficiary, onClose, onIssued }: IssueVoucherModalProps) {
  const queryClient = useQueryClient()
  const { user, isPagana, isCentral, hasPermission } = usePermission()
  const [pickedBeneficiary, setPickedBeneficiary] = useState<Beneficiary | null>(null)
  const [benefitId, setBenefitId] = useState('')
  const [pickedBenefit, setPickedBenefit] = useState<Benefit | null>(null)
  const [valueCents, setValueCents] = useState<number | null>(null)
  const [justification, setJustification] = useState('')
  const justificationRef = useRef<HTMLTextAreaElement>(null)
  const [replaceVoucherId, setReplaceVoucherId] = useState<string | null>(null)
  const [replaceRefused, setReplaceRefused] = useState(false)
  const [replaceVoucherCode, setReplaceVoucherCode] = useState<string | null>(null)
  // Aviso de "já tem voucher ativo" descartado (o operador escolheu "Emitir
  // um segundo" em vez de trocar um).
  const [warningDismissed, setWarningDismissed] = useState(false)
  // A API recusou com 422 JUSTIFICATION_REQUIRED: o campo aparece mesmo que a
  // consulta de ativos tenha falhado ou chegado velha.
  const [serverRequiresJustification, setServerRequiresJustification] = useState(false)

  const beneficiary = fixedBeneficiary ?? pickedBeneficiary

  // Ajuste durante o render (sem useEffect, mesmo padrão de VoucherDetails.tsx):
  // trocar de beneficiário no picker invalida justificativa/troca/aviso da
  // escolha anterior.
  const [lastBeneficiaryId, setLastBeneficiaryId] = useState<string | null>(beneficiary?.id ?? null)
  if ((beneficiary?.id ?? null) !== lastBeneficiaryId) {
    setLastBeneficiaryId(beneficiary?.id ?? null)
    setJustification('')
    setReplaceVoucherId(null)
    setReplaceVoucherCode(null)
    setWarningDismissed(false)
    setServerRequiresJustification(false)
  }

  const scope = useIssueScope({
    beneficiary,
    memberships: user?.memberships,
    isPagana,
  })

  // PP-144: o que este beneficiário já tem ativo, para decidir entre trocar
  // um voucher ou emitir mais um — e se a emissão exige justificativa.
  const activeVouchersQuery = useQuery({
    queryKey: queryKeys.beneficiaries.activeVouchers(beneficiary?.id ?? ''),
    queryFn: () => getBeneficiaryActiveVouchers(beneficiary?.id as string),
    enabled: Boolean(beneficiary) && hasPermission('canIssueVouchers'),
    // Trava de segurança: a lista não pode vir velha do cache de outra sessão.
    staleTime: 0,
    refetchOnMount: 'always',
    // Sem cache entre aberturas: a lista velha nunca é servida ao reabrir.
    gcTime: 0,
    // Sem refetch por foco/reconexão (reabriria o aviso já decidido) e sem retry
    // (o formulário ficaria travado: a API reconfere tudo no POST).
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  })
  const activeVouchers: ActiveVoucherItem[] = activeVouchersQuery.data?.active ?? []
  // Enquanto pendente ou com erro, trata como "sem ativos conhecidos": a API
  // ainda confere tudo de novo no POST e recusa 422 JUSTIFICATION_REQUIRED se
  // for o caso — este aviso é só UX antecipada, nunca a única trava.
  const needsDecision =
    activeVouchersQuery.isSuccess &&
    !activeVouchersQuery.isFetching &&
    activeVouchers.length > 0 &&
    !warningDismissed &&
    replaceVoucherId === null
  const justificationRequired =
    replaceVoucherId !== null ||
    serverRequiresJustification ||
    Boolean(activeVouchersQuery.data?.justificationRequired)
  // A API conta code points Unicode, não unidades UTF-16.
  const justificationTrimmedLength = [...justification.trim()].length
  const justificationValid =
    !justificationRequired ||
    (justificationTrimmedLength >= JUSTIFICATION_MIN_LENGTH &&
      justificationTrimmedLength <= JUSTIFICATION_MAX_LENGTH)

  // Com o aviso na tela, o Esc é do "Voltar" dele (que registra o próprio).
  useEscapeKey(onClose, !needsDecision)

  const mutation = useMutation({
    mutationFn: issueVoucher,
    // O erro é tratado aqui (toast com a mensagem do código); sem a flag o
    // default global do MutationCache também dispara e o toast dobra (CLAUDE.md).
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (voucher) => {
      // Uma troca cancela o voucher antigo; a emissão soma um disponível. Sem
      // await: um agregado lento não segura o modal em "Emitindo...".
      void invalidateVoucherCounts(queryClient)
      await queryClient.invalidateQueries({ queryKey: queryKeys.vouchers.all })
      // O aviso de "já tem voucher ativo" lê esta consulta: marca como velha
      // para a próxima abertura, mas sem refazer agora — o modal ainda está
      // montado e o refetch traria o voucher recém-emitido, reabrindo o aviso.
      if (beneficiary) {
        await queryClient.invalidateQueries({
          queryKey: queryKeys.beneficiaries.activeVouchers(beneficiary.id),
          refetchType: 'none',
        })
      }
      if (beneficiary) await onIssued(voucher, beneficiary)
      onClose()
    },
    onError: (err) => {
      // 404 sem código durante a troca: o beneficiário, o benefício OU o
      // voucher a trocar saiu do escopo — a API não distingue (só loga o motivo).
      const replaceNotFound =
        replaceVoucherId !== null && err instanceof ApiError && err.status === 404 && !err.code
      if (replaceNotFound) {
        notify.error(
          'Não encontrado',
          'O beneficiário, o benefício ou o voucher escolhido para trocar não está mais ' +
            'disponível para você. Escolha de novo.',
        )
      } else {
        const { title, description } = describeIssueVoucherError(err, beneficiary?.kind)
        notify.error(title, description)
      }
      // A API disse que a troca é só da central: não oferece "Trocar" de novo.
      if (err instanceof ApiError && err.code === 'REPLACE_RESTRICTED_TO_CENTRAL') {
        setReplaceRefused(true)
      }
      // O voucher escolhido para trocar deixou de servir: solta a escolha e
      // refaz a lista, o aviso volta com o que está ativo agora.
      if (
        err instanceof ApiError &&
        (err.code === 'VOUCHER_NOT_ACTIVE' ||
          err.code === 'VOUCHER_IN_USE' ||
          err.code === 'REPLACE_BENEFICIARY_MISMATCH' ||
          err.code === 'REPLACE_RESTRICTED_TO_CENTRAL' ||
          // 404 sem código durante a troca: o voucher a trocar saiu do escopo.
          replaceNotFound)
      ) {
        setReplaceVoucherId(null)
        setReplaceVoucherCode(null)
        setWarningDismissed(false)
        // O 404 pode ter sido do benefício: escolher de novo começa sem ele.
        if (replaceNotFound) {
          setBenefitId('')
          setPickedBenefit(null)
        }
        // reset (não só invalidate): a lista velha não pode voltar ao aviso.
        if (beneficiary) {
          void queryClient.resetQueries({
            queryKey: queryKeys.beneficiaries.activeVouchers(beneficiary.id),
          })
        }
      }
      // PP-147: 422 JUSTIFICATION_REQUIRED leva o foco ao campo.
      if (err instanceof ApiError && err.code === 'JUSTIFICATION_REQUIRED') {
        setServerRequiresJustification(true)
        // A lista pode ter mudado desde a consulta: refaz para oferecer a troca.
        if (beneficiary) {
          void queryClient.invalidateQueries({
            queryKey: queryKeys.beneficiaries.activeVouchers(beneficiary.id),
          })
        }
        // O campo só existe depois do render; foca no próximo quadro.
        requestAnimationFrame(() => justificationRef.current?.focus())
      }
    },
  })

  // Desfaz o "Trocar": volta ao aviso para escolher de novo.
  const undoReplace = () => {
    setReplaceVoucherId(null)
    setReplaceVoucherCode(null)
    setWarningDismissed(false)
  }

  const canIssue = hasPermission('canIssueVouchers')
  // PP-147 liberou casal; PJ segue exigindo a flag (a API responde 403, PP-489).
  const canGenerateCorporateGifts = hasPermission('canGenerateCorporateGifts')

  // Vários valores possíveis: o operador escolhe, sem pré-seleção (spec 2026-10-01
  // §7.2). Com um só, a API deduz e o POST não leva `valueCents`.
  const options = pickedBenefit ? valueOptionsOf(pickedBenefit) : []
  const needsValue = options.length > 1

  const canSubmit =
    canIssue &&
    !!beneficiary &&
    (beneficiary.kind !== 'COMPANY' || isPagana || canGenerateCorporateGifts) &&
    !needsDecision &&
    !!benefitId &&
    scope.isReady &&
    !activeVouchersQuery.isPending &&
    !activeVouchersQuery.isFetching &&
    !mutation.isPending &&
    (!needsValue || valueCents !== null) &&
    justificationValid

  const handleSubmit = () => {
    if (!canSubmit || !beneficiary || !benefitId || !scope.isReady) return
    if (needsValue && valueCents === null) return
    mutation.mutate({
      beneficiaryId: beneficiary.id,
      benefitId,
      // Emissão comum (PP-300). `MANUAL_EXCEPTION` é do protocolo de exceção
      // do balcão (PRD FR-EXC-*), não desta tela.
      origin: 'INTERNAL',
      ...(needsValue && valueCents !== null ? { valueCents } : {}),
      ...(justificationRequired ? { justification: justification.trim() } : {}),
      ...(replaceVoucherId ? { replaceVoucherId } : {}),
      ...scope.payload,
    })
  }

  if (needsDecision) {
    return (
      <ActiveVoucherWarningDialog
        items={activeVouchers}
        // `replaceVoucherId` é só da central (403 REPLACE_RESTRICTED_TO_CENTRAL).
        canReplace={isCentral && !replaceRefused}
        onReplace={(voucherId) => {
          const chosen = activeVouchers.find((item) => item.id === voucherId)
          setReplaceVoucherId(voucherId)
          setReplaceVoucherCode(chosen?.code ?? null)
        }}
        onIssueSecond={() => setWarningDismissed(true)}
        onBack={() => {
          if (fixedBeneficiary) {
            onClose()
            return
          }
          // Zera a escolha de troca/aviso/justificativa: re-escolher o mesmo
          // beneficiário não muda o id, e o reset por id não rodaria.
          setReplaceVoucherId(null)
          setReplaceVoucherCode(null)
          setWarningDismissed(false)
          setServerRequiresJustification(false)
          setJustification('')
          if (beneficiary) {
            void queryClient.resetQueries({
              queryKey: queryKeys.beneficiaries.activeVouchers(beneficiary.id),
            })
          }
          setPickedBeneficiary(null)
        }}
      />
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-3xl border border-border bg-card p-8 shadow-2xl animate-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-primary/10 text-primary rounded-xl flex items-center justify-center">
              {fixedBeneficiary ? <QrCode size={22} /> : <Ticket size={22} />}
            </div>
            <div>
              <h2 className="text-xl font-black tracking-tighter text-text-base">
                {fixedBeneficiary ? 'Emitir Voucher' : 'Novo Voucher'}
              </h2>
              {fixedBeneficiary && (
                <p className="text-xs font-semibold text-text-muted">
                  Beneficiário:{' '}
                  <span className="text-text-base font-bold">{fixedBeneficiary.name}</span>
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-text-muted hover:text-text-base p-1 cursor-pointer"
          >
            <X size={20} />
          </button>
        </div>

        <div className="space-y-5">
          {!fixedBeneficiary && (
            <div>
              <label
                htmlFor="issue-beneficiary"
                className="mb-2 block text-sm font-bold text-text-base"
              >
                Beneficiário
              </label>
              <Combobox<Beneficiary>
                id="issue-beneficiary"
                namespace="issue-beneficiary"
                value={pickedBeneficiary?.id ?? null}
                onChange={(value) => {
                  if (!value) setPickedBeneficiary(null)
                }}
                onSelectItem={setPickedBeneficiary}
                fetchOptions={(search) =>
                  listBeneficiaries({
                    search: search || undefined,
                    // Sem a flag de PJ, a conta central só vê casais na busca.
                    kind: isPagana || canGenerateCorporateGifts ? undefined : 'COUPLE',
                    limit: PICKER_PAGE_SIZE,
                  })
                }
                fetchById={getBeneficiary}
                getId={(b) => b.id}
                getLabel={(b) => b.name}
                getHint={(b) => BENEFICIARY_KIND_LABELS[b.kind]}
                placeholder="Buscar beneficiário por nome, e-mail ou telefone..."
                emptyMessage="Nenhum beneficiário encontrado."
              />
            </div>
          )}

          {beneficiary && replaceVoucherCode && (
            <p className="rounded-xl border border-primary/30 bg-primary/5 px-4 py-3 text-xs font-semibold text-primary">
              Este voucher vai substituir o voucher{' '}
              <span className="font-mono font-black">{replaceVoucherCode}</span>.{' '}
              <button type="button" onClick={undoReplace} className="underline cursor-pointer">
                Desfazer troca
              </button>
            </p>
          )}

          {beneficiary && activeVouchersQuery.isFetching && (
            <p className="text-xs font-semibold text-text-muted">
              Verificando vouchers ativos deste beneficiário...
            </p>
          )}

          {beneficiary && scope.isLoadingCompanies && (
            <p className="text-xs font-semibold text-text-muted">Carregando empresas...</p>
          )}

          {beneficiary && scope.companiesError && (
            <p role="alert" className="text-xs font-semibold text-red-600">
              Não foi possível carregar as empresas. Tente de novo.
            </p>
          )}

          {beneficiary && scope.needsCompany && !scope.companiesError && (
            <div>
              <label
                htmlFor="issue-company"
                className="mb-2 block text-sm font-bold text-text-base"
              >
                {scope.source === 'catalog' ? 'Empresa' : 'Empresa emissora'}
              </label>
              <Combobox
                id="issue-company"
                value={scope.issuerCompanyId}
                onChange={scope.setIssuerCompanyId}
                options={scope.companyOptions}
                clearable={false}
                placeholder="Escolha a empresa que emite este voucher..."
              />
              <p className="mt-1 text-[11px] text-text-muted">
                {scope.source === 'catalog'
                  ? 'Sua conta não tem vínculo; escolha no catálogo a empresa a carimbar no voucher.'
                  : 'Seu vínculo cobre mais de uma empresa; a escolhida fica carimbada no voucher.'}
              </p>
            </div>
          )}

          {beneficiary?.kind === 'COUPLE' && scope.isLoadingUnits && (
            <p className="text-xs font-semibold text-text-muted">Carregando salas de vendas...</p>
          )}

          {beneficiary?.kind === 'COUPLE' && scope.unitsError && (
            <p role="alert" className="text-xs font-semibold text-red-600">
              Não foi possível carregar as salas de vendas desta empresa. Tente de novo.
            </p>
          )}

          {beneficiary?.kind === 'COUPLE' && scope.noActiveUnits && (
            <p role="alert" className="text-xs font-semibold text-red-600">
              Esta empresa não tem sala de vendas ativa; escolha outra empresa.
            </p>
          )}

          {beneficiary?.kind === 'COUPLE' && scope.needsUnit && (
            <div>
              <label htmlFor="issue-unit" className="mb-2 block text-sm font-bold text-text-base">
                Sala de vendas
              </label>
              <Combobox
                id="issue-unit"
                value={scope.salesUnitId}
                onChange={scope.setSalesUnitId}
                options={scope.unitOptions}
                clearable={false}
                placeholder="Escolha a sala que emite este voucher de casal..."
              />
              <p className="mt-1 text-[11px] text-text-muted">
                {scope.source === 'catalog'
                  ? 'Voucher de casal leva a sala de vendas da empresa escolhida.'
                  : 'Voucher de casal leva a sala de vendas; seu vínculo cobre mais de uma.'}
              </p>
            </div>
          )}

          <div>
            <label htmlFor="issue-benefit" className="mb-2 block text-sm font-bold text-text-base">
              Selecione o Benefício
            </label>
            <Combobox<Benefit>
              id="issue-benefit"
              namespace="issue-benefit"
              value={benefitId || null}
              onChange={(value) => {
                setBenefitId(value ?? '')
                if (!value) setPickedBenefit(null)
                // Trocar (ou limpar) o benefício invalida o valor escolhido: ele
                // pertencia à lista do anterior.
                setValueCents(null)
              }}
              onSelectItem={setPickedBenefit}
              disabled={!beneficiary}
              fetchOptions={async (search) => {
                const res = await listBenefits({
                  search: search || undefined,
                  limit: PICKER_PAGE_SIZE,
                })
                // `isIssuable` é regra de cliente e não entra na contagem do
                // servidor, então o total tem de ser o da lista já filtrada —
                // senão o rodapé promete registros que não existem aqui.
                const items = res.items.filter(isIssuable)
                return { ...res, items, total: items.length }
              }}
              fetchById={getBenefit}
              getId={(benefit) => benefit.id}
              getLabel={benefitLabel}
              placeholder="Buscar benefício..."
              emptyMessage="Nenhum benefício encontrado."
            />
          </div>

          {needsValue && (
            <fieldset role="radiogroup">
              <legend className="mb-2 block text-sm font-bold text-text-base">
                Valor do voucher
              </legend>
              <div className="flex flex-wrap gap-2">
                {options.map((c) => (
                  <label
                    key={c}
                    className={`cursor-pointer rounded-xl border px-4 py-2 text-sm font-bold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary has-[:focus-visible]:ring-offset-2 ${
                      valueCents === c
                        ? 'border-primary text-primary'
                        : 'border-border text-text-muted'
                    }`}
                  >
                    <input
                      type="radio"
                      name="issue-value"
                      className="sr-only"
                      value={c}
                      checked={valueCents === c}
                      onChange={() => setValueCents(c)}
                    />
                    {formatCentsBRL(c)}
                  </label>
                ))}
              </div>
              <p className="mt-1 text-[11px] text-text-muted">
                Este benefício tem mais de um valor possível; escolha o que vale para este voucher.
              </p>
            </fieldset>
          )}
          {pickedBenefit && options.length === 1 && (
            <p className="text-xs font-semibold text-text-muted">
              Valor do voucher: {formatCentsBRL(options[0])}
            </p>
          )}

          {justificationRequired && (
            <div>
              <label
                htmlFor="issue-justification"
                className="mb-2 block text-sm font-bold text-text-base"
              >
                Justificativa
              </label>
              <textarea
                id="issue-justification"
                ref={justificationRef}
                rows={3}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                maxLength={JUSTIFICATION_MAX_LENGTH}
                placeholder="Por que este voucher está sendo emitido..."
                className="w-full bg-input border border-border rounded-xl py-3 px-4 outline-none focus:border-primary text-sm text-text-base placeholder:text-text-muted/40 resize-none"
              />
              <p className="mt-1 text-[11px] text-text-muted">
                {replaceVoucherId
                  ? 'Toda troca exige justificativa. '
                  : 'Este beneficiário já tem voucher ativo (ou é casal), e isso exige justificativa. '}
                Mínimo {JUSTIFICATION_MIN_LENGTH} caracteres ({justificationTrimmedLength}/
                {JUSTIFICATION_MAX_LENGTH}).
              </p>
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-6 py-3 rounded-2xl border border-border font-bold text-text-muted hover:bg-border/50 transition-colors cursor-pointer text-sm"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!canSubmit}
              onClick={handleSubmit}
              className="px-6 py-3 rounded-2xl bg-primary hover:bg-primary-hover text-white font-bold transition-all shadow-lg shadow-primary/20 active:scale-95 cursor-pointer disabled:opacity-50 text-sm"
            >
              {mutation.isPending ? 'Emitindo...' : 'Emitir Voucher'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
