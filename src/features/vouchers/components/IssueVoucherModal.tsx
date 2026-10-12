import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { QrCode, Ticket, X } from 'lucide-react'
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
import { issueVoucher } from '../api/vouchers-api'
import { useIssueScope } from '../hooks/use-issue-scope'
import { describeIssueVoucherError } from '../issue-voucher-error'
import type { Voucher } from '../types/voucher.types'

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
  const { user, isPagana, hasPermission } = usePermission()
  const [pickedBeneficiary, setPickedBeneficiary] = useState<Beneficiary | null>(null)
  const [benefitId, setBenefitId] = useState('')
  const [pickedBenefit, setPickedBenefit] = useState<Benefit | null>(null)
  const [valueCents, setValueCents] = useState<number | null>(null)

  const beneficiary = fixedBeneficiary ?? pickedBeneficiary
  const scope = useIssueScope({
    beneficiary,
    memberships: user?.memberships,
    isPagana,
  })

  useEscapeKey(onClose)

  const mutation = useMutation({
    mutationFn: issueVoucher,
    onSuccess: async (voucher) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.vouchers.all })
      if (beneficiary) await onIssued(voucher, beneficiary)
      onClose()
    },
    onError: (err) => {
      const { title, description } = describeIssueVoucherError(err, beneficiary?.kind)
      notify.error(title, description)
    },
  })

  const canIssue = hasPermission('canIssueVouchers')
  const canGenerateCorporateGifts = hasPermission('canGenerateCorporateGifts')

  // Vários valores possíveis: o operador escolhe, sem pré-seleção (spec 2026-10-01
  // §7.2). Com um só, a API deduz e o POST não leva `valueCents`.
  const options = pickedBenefit ? valueOptionsOf(pickedBenefit) : []
  const needsValue = options.length > 1

  const canSubmit =
    canIssue &&
    !!beneficiary &&
    (beneficiary.kind !== 'COMPANY' || isPagana || canGenerateCorporateGifts) &&
    !!benefitId &&
    scope.isReady &&
    !mutation.isPending &&
    (!needsValue || valueCents !== null)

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
      ...scope.payload,
    })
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
                    // Só a Pagana emite voucher de casal pela web: conta
                    // central não-Pagana nem vê casais na busca.
                    kind: isPagana ? undefined : 'COMPANY',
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

          {scope.coupleBlocked && (
            <p
              role="alert"
              className="rounded-xl border border-amber-200 bg-amber-500/10 px-4 py-3 text-xs font-semibold text-amber-700"
            >
              Só a Pagana emite voucher de casal pela web. Escolha um beneficiário PJ.
            </p>
          )}

          {beneficiary && !scope.coupleBlocked && scope.isLoadingCompanies && (
            <p className="text-xs font-semibold text-text-muted">Carregando empresas...</p>
          )}

          {beneficiary && !scope.coupleBlocked && scope.companiesError && (
            <p role="alert" className="text-xs font-semibold text-red-600">
              Não foi possível carregar as empresas. Tente de novo.
            </p>
          )}

          {beneficiary && !scope.coupleBlocked && scope.needsCompany && !scope.companiesError && (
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
