import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertCircle,
  Briefcase,
  Building2,
  CalendarDays,
  MapPin,
  Pencil,
  Plus,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import { Can } from '../../auth/components/Can'
import {
  deactivateEstablishment,
  setEstablishmentCompanies,
  updateEstablishment,
} from '../../establishments/api/establishments-api'
import type {
  Establishment,
  EstablishmentCompany,
  UpdateEstablishmentInput,
} from '../../establishments/types/establishment.types'
import { listCompanies } from '../../companies/api/companies-api'
import { Combobox } from '../../../components/common/Combobox'
import { queryKeys } from '../../../lib/query/query-keys'
import { notify } from '../../../components/@core/CustomToast'
import { COMMON_API_ERROR_MESSAGES, describeApiError } from '../../../lib/api/describe-api-error'
import { StatusBadge } from '../../../components/list/StatusBadge'
import { useEscapeKey } from '../../../hooks/use-escape-key'

interface PartnerSettingsPanelProps {
  establishment: Establishment
  /**
   * Chamado depois que a troca de status (desativar ou reativar) dá certo,
   * com o status novo (`false` = desativado). Navegar ou não é decisão de
   * quem monta o painel.
   */
  onStatusChanged?: (nextActive: boolean) => void
}

/**
 * Card "Detalhes do empreendimento" do parceiro: dados do TSE só leitura,
 * edição do prazo da fatura e desativar/reativar com o modal de status
 * (PP-102, extraído da antiga página do parceiro sem mudar comportamento).
 */
export function PartnerSettingsPanel({
  establishment,
  onStatusChanged,
}: PartnerSettingsPanelProps) {
  const partnerId = establishment.id
  const queryClient = useQueryClient()
  const [isEditing, setIsEditing] = useState(false)
  const [showStatusModal, setShowStatusModal] = useState(false)
  const [establishmentDraft, setEstablishmentDraft] = useState<UpdateEstablishmentInput>({})

  const updateMutation = useMutation({
    mutationFn: (input: UpdateEstablishmentInput) => updateEstablishment(partnerId, input),
    // `onError` próprio (toast abaixo): sem a flag o default global também dispara.
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.establishments.detail(partnerId), updated)
      // `lists()`, nunca `list()` sem argumento: o TanStack exige igualdade
      // exata além do prefixo, e `undefined` nunca casa com os params reais
      // da lista em cache (PP-245).
      await queryClient.invalidateQueries({ queryKey: queryKeys.establishments.lists() })
      setEstablishmentDraft({})
      setIsEditing(false)
      notify.success('Parceiro atualizado')
    },
    onError: (err) =>
      notify.error(
        'Falha ao atualizar parceiro',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: {
            400: 'Revise os dados: o servidor recusou o corpo da alteração.',
            403: 'Seu usuário não tem permissão para editar parceiros.',
            404: 'Este parceiro não existe mais.',
          },
          fallback: 'Não foi possível atualizar o parceiro. Tente novamente em instantes.',
        }),
      ),
  })

  const statusMutation = useMutation({
    mutationFn: (isCurrentlyActive: boolean) =>
      isCurrentlyActive
        ? deactivateEstablishment(partnerId)
        : updateEstablishment(partnerId, { active: true }),
    meta: { skipGlobalErrorToast: true },
    onSuccess: async (updated, isCurrentlyActive) => {
      await queryClient.invalidateQueries({ queryKey: queryKeys.establishments.all })
      notify.success(updated.active ? 'Parceiro ativado' : 'Parceiro desativado')
      // Fecha antes: quem reativa continua na página, e o modal aberto viraria
      // "Desativar empreendimento?" assim que o parceiro recarregasse ativo.
      setShowStatusModal(false)
      onStatusChanged?.(!isCurrentlyActive)
    },
    onError: (err) =>
      notify.error(
        'Falha ao alterar status do parceiro',
        describeApiError(err, {
          byCode: {
            ...COMMON_API_ERROR_MESSAGES,
            TSE_OWNED_RESOURCE_READ_ONLY:
              'Este parceiro é espelhado do TSE: ative ou desative o cadastro no TSE.',
          },
          byStatus: {
            403: 'Seu usuário não tem permissão para alterar o status de parceiros.',
            404: 'Este parceiro não existe mais.',
          },
          fallback: 'Não foi possível alterar o status do parceiro.',
        }),
      ),
  })

  useEscapeKey(() => setShowStatusModal(false), showStatusModal)

  // `null` = não editando. Editando, guarda os objetos (não só os ids): a
  // lista lê nome/sigla direto do rascunho, sem round-trip ao catálogo pra
  // re-exibir o que já estava selecionado.
  const [companiesDraft, setCompaniesDraft] = useState<EstablishmentCompany[] | null>(null)
  const isEditingCompanies = companiesDraft !== null
  const [companyPickerId, setCompanyPickerId] = useState<string | null>(null)

  const companiesCatalogQuery = useQuery({
    queryKey: queryKeys.companies.list({ limit: 200 }),
    queryFn: () => listCompanies({ limit: 200 }),
    enabled: isEditingCompanies,
  })
  const companyOptions = (companiesCatalogQuery.data?.items ?? [])
    .filter((candidate) => !companiesDraft?.some((selected) => selected.id === candidate.id))
    .map((candidate) => ({
      value: candidate.id,
      label: candidate.acronym ? `${candidate.name} (${candidate.acronym})` : candidate.name,
    }))

  const setCompaniesMutation = useMutation({
    mutationFn: (companyIds: string[]) => setEstablishmentCompanies(partnerId, companyIds),
    onSuccess: async (updated) => {
      queryClient.setQueryData(queryKeys.establishments.detail(partnerId), updated)
      // Mesmo caso de `lists()` acima (PP-245).
      await queryClient.invalidateQueries({ queryKey: queryKeys.establishments.lists() })
      setCompaniesDraft(null)
      notify.success('Parceiro atualizado')
    },
    onError: (err) =>
      notify.error(
        'Falha ao atualizar parceiro',
        describeApiError(err, {
          byCode: COMMON_API_ERROR_MESSAGES,
          byStatus: {
            403: 'Seu usuário não tem permissão para editar parceiros.',
            404: 'Este parceiro não existe mais.',
          },
          fallback: 'Não foi possível atualizar o parceiro. Tente novamente em instantes.',
        }),
      ),
  })

  function addCompany() {
    const picked = (companiesCatalogQuery.data?.items ?? []).find(
      (candidate) => candidate.id === companyPickerId,
    )
    if (!picked || !companiesDraft) return
    setCompaniesDraft([
      ...companiesDraft,
      { id: picked.id, name: picked.name, acronym: picked.acronym },
    ])
    setCompanyPickerId(null)
  }

  function removeCompany(id: string) {
    setCompaniesDraft((current) => current?.filter((company) => company.id !== id) ?? current)
  }

  const normalizedDraft = {
    invoicePaymentTermDays:
      establishmentDraft.invoicePaymentTermDays !== undefined
        ? establishmentDraft.invoicePaymentTermDays
        : establishment.invoicePaymentTermDays,
  }
  const hasEstablishmentChanges =
    normalizedDraft.invoicePaymentTermDays !== establishment.invoicePaymentTermDays
  // Em branco continua válido (`null`, "sem prazo acordado"); o `type="button"`
  // do Salvar não passa pelo HTML5 min/max/step, então quem barra fora da
  // faixa 0..365 é este check, não o navegador.
  const invoicePaymentTermDaysValue = normalizedDraft.invoicePaymentTermDays
  const invoicePaymentTermDaysError =
    invoicePaymentTermDaysValue != null &&
    (!Number.isInteger(invoicePaymentTermDaysValue) ||
      invoicePaymentTermDaysValue < 0 ||
      invoicePaymentTermDaysValue > 365)
      ? 'Informe um número inteiro entre 0 e 365, ou deixe em branco para "sem prazo".'
      : null

  const saveEstablishment = () => {
    updateMutation.mutate({
      invoicePaymentTermDays: normalizedDraft.invoicePaymentTermDays,
    })
  }

  return (
    <>
      <div className="bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[32px] p-5 md:p-6 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-lg font-black tracking-tighter text-text-base">
                Detalhes do empreendimento
              </h2>
              <StatusBadge tone="slate" label="Sincronizado do TSE" />
            </div>
            <p className="text-xs text-text-muted font-medium mt-1">
              Informações cadastrais do parceiro.
            </p>
          </div>
          {!isEditing && (
            <Can perform="canManageMasterData" requirePagana>
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-black text-primary hover:border-primary"
              >
                <Pencil size={14} /> Editar
              </button>
            </Can>
          )}
        </div>

        <div className="mt-6 space-y-3">
          {isEditing ? (
            <>
              {/* CNPJ, Segmento e Localização são do TSE: mostrados como
                  contexto, nunca como input -- só "Prazo da fatura" é
                  editável por aqui. Sem isto, quem estivesse editando
                  perderia de vista qual parceiro tem nas mãos.
                  Reativação:
                  docs/tech-debt/2026-09-03-escrita-local-de-master-data-desligada.md */}
              <InfoRow icon={<Building2 size={16} />} label="CNPJ" value={establishment.document} />
              <InfoRow icon={<Tag size={16} />} label="Segmento" value={establishment.segment} />
              <InfoRow
                icon={<MapPin size={16} />}
                label="Localização"
                value={`${establishment.city}, Brasil`}
              />
              <p className="text-xs text-text-muted">
                CNPJ, segmento e localização vêm do TSE e só são editáveis por lá.
              </p>

              <label className="block">
                <span className="text-[10px] font-black uppercase tracking-widest text-text-muted">
                  Prazo da fatura
                </span>
                <input
                  type="number"
                  min={0}
                  max={365}
                  step={1}
                  inputMode="numeric"
                  aria-invalid={invoicePaymentTermDaysError !== null}
                  value={normalizedDraft.invoicePaymentTermDays ?? ''}
                  onChange={(event) => {
                    const raw = event.target.value
                    setEstablishmentDraft({
                      invoicePaymentTermDays: raw === '' ? null : Number(raw),
                    })
                  }}
                  placeholder="Ex: 30"
                  className="mt-2 w-full rounded-xl border border-border bg-page px-4 py-3 text-sm font-bold text-text-base outline-none focus:border-primary"
                />
                {invoicePaymentTermDaysError && (
                  <p className="mt-1.5 text-xs font-bold text-red-500">
                    {invoicePaymentTermDaysError}
                  </p>
                )}
              </label>
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEstablishmentDraft({})
                    setIsEditing(false)
                  }}
                  className="flex-1 rounded-xl border border-border px-3 py-2 text-xs font-black text-text-base"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={saveEstablishment}
                  disabled={
                    updateMutation.isPending ||
                    !hasEstablishmentChanges ||
                    invoicePaymentTermDaysError !== null
                  }
                  className="flex-1 rounded-xl bg-primary px-3 py-2 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {updateMutation.isPending ? 'Salvando...' : 'Salvar'}
                </button>
              </div>
            </>
          ) : (
            <>
              <InfoRow icon={<Building2 size={16} />} label="CNPJ" value={establishment.document} />
              <InfoRow icon={<Tag size={16} />} label="Segmento" value={establishment.segment} />
              <InfoRow
                icon={<MapPin size={16} />}
                label="Localização"
                value={`${establishment.city}, Brasil`}
              />
              <InfoRow
                icon={<CalendarDays size={16} />}
                label="Prazo da fatura"
                value={
                  establishment.invoicePaymentTermDays == null
                    ? 'Não definido'
                    : `${establishment.invoicePaymentTermDays} dias`
                }
              />
              <Can perform="canManageMasterData" capability="establishmentWrites" requirePagana>
                <button
                  type="button"
                  onClick={() => setShowStatusModal(true)}
                  className={`w-full rounded-xl border px-4 py-3 text-xs font-black uppercase ${establishment.active ? 'border-red-500/30 text-red-500 hover:bg-red-500/5' : 'border-green-500/30 text-green-500 hover:bg-green-500/5'}`}
                >
                  {establishment.active ? 'Desativar' : 'Ativar'} empreendimento
                </button>
              </Can>
            </>
          )}
        </div>
      </div>

      <div className="bg-card/40 backdrop-blur-xl border border-border rounded-[28px] md:rounded-[32px] p-5 md:p-6 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-black tracking-tighter text-text-base">
              Empresas clientes
            </h2>
            <p className="text-xs text-text-muted font-medium mt-1">
              Define em quais empresas (SPE) este parceiro aparece para os usuários com vínculo
              nelas.
            </p>
          </div>
          {/* Sem `requirePagana`, de propósito: a rota real (`PUT
              .../companies`) exige só `canManageMasterData` — ver
              decisão T5-D3 do dono da API. Copiar o gate do prazo da
              fatura aqui criaria um controle que a API recusaria. */}
          {!isEditingCompanies && (
            <Can perform="canManageMasterData" capability="establishmentWrites">
              <button
                type="button"
                onClick={() => setCompaniesDraft(establishment.companies)}
                className="inline-flex items-center gap-2 rounded-xl border border-border px-3 py-2 text-xs font-black text-primary hover:border-primary"
              >
                <Pencil size={14} /> Editar empresas
              </button>
            </Can>
          )}
        </div>

        <div className="mt-6 space-y-3">
          {isEditingCompanies ? (
            <>
              <div className="flex gap-2">
                <div className="flex-1">
                  <Combobox
                    value={companyPickerId}
                    onChange={setCompanyPickerId}
                    options={companyOptions}
                    searchable
                    placeholder="Buscar empresa..."
                    emptyMessage="Nenhuma empresa encontrada."
                  />
                </div>
                <button
                  type="button"
                  onClick={addCompany}
                  disabled={!companyPickerId}
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus size={14} /> Adicionar
                </button>
              </div>

              {companiesDraft.length === 0 ? (
                <p className="text-xs text-text-muted">Nenhuma empresa classificada.</p>
              ) : (
                <ul className="space-y-2">
                  {companiesDraft.map((item) => (
                    <li key={item.id}>
                      <CompanyRow company={item} onRemove={() => removeCompany(item.id)} />
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setCompaniesDraft(null)
                    setCompanyPickerId(null)
                  }}
                  className="flex-1 rounded-xl border border-border px-3 py-2 text-xs font-black text-text-base"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => setCompaniesMutation.mutate(companiesDraft.map((item) => item.id))}
                  disabled={setCompaniesMutation.isPending}
                  className="flex-1 rounded-xl bg-primary px-3 py-2 text-xs font-black text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {setCompaniesMutation.isPending ? 'Salvando...' : 'Salvar empresas'}
                </button>
              </div>
            </>
          ) : establishment.companies.length === 0 ? (
            <p className="text-xs text-text-muted">Nenhuma empresa classificada.</p>
          ) : (
            <ul className="space-y-2">
              {establishment.companies.map((item) => (
                <li key={item.id}>
                  <CompanyRow company={item} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <Can perform="canManageMasterData" capability="establishmentWrites" requirePagana>
        {showStatusModal && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-[32px] border border-border bg-card p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-200">
              <div className="flex items-start justify-between gap-4">
                <div
                  className={`flex size-12 items-center justify-center rounded-2xl ${establishment.active ? 'bg-red-500/10 text-red-500' : 'bg-green-500/10 text-green-500'}`}
                >
                  <AlertCircle size={24} />
                </div>
                <button
                  type="button"
                  onClick={() => setShowStatusModal(false)}
                  aria-label="Fechar"
                  className="p-2 text-text-muted hover:text-primary"
                >
                  <X size={18} />
                </button>
              </div>
              <h3 className="mt-5 text-2xl font-black tracking-tighter text-text-base">
                {establishment.active ? 'Desativar' : 'Ativar'} empreendimento?
              </h3>
              <p className="mt-2 text-sm font-medium leading-relaxed text-text-muted">
                Confirme a alteração de status de{' '}
                <strong className="text-text-base">{establishment.name}</strong>.{' '}
                {establishment.active && 'O registro e seu histórico não serão excluídos.'}
              </p>
              <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setShowStatusModal(false)}
                  className="rounded-2xl border border-border px-5 py-3 text-xs font-black uppercase text-text-base"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={statusMutation.isPending}
                  onClick={() => statusMutation.mutate(establishment.active)}
                  className={`rounded-2xl px-5 py-3 text-xs font-black uppercase text-white disabled:opacity-50 ${establishment.active ? 'bg-red-600' : 'bg-green-600'}`}
                >
                  {statusMutation.isPending
                    ? 'Salvando...'
                    : establishment.active
                      ? 'Desativar'
                      : 'Ativar'}
                </button>
              </div>
            </div>
          </div>
        )}
      </Can>
    </>
  )
}

function InfoRow({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-page/50 border border-border/50 p-4 min-w-0">
      <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-black uppercase tracking-widest text-text-muted">{label}</p>
        <p className="text-sm font-bold text-text-base truncate mt-1">{value}</p>
      </div>
    </div>
  )
}

/** Uma empresa classificada — com `onRemove` fica editável, sem ele é só exibição. */
function CompanyRow({
  company,
  onRemove,
}: {
  company: EstablishmentCompany
  onRemove?: () => void
}) {
  return (
    <div className="flex items-center gap-3 rounded-2xl bg-page/50 border border-border/50 p-4 min-w-0">
      <div className="w-9 h-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
        <Briefcase size={16} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-bold text-text-base truncate">{company.name}</p>
        {company.acronym && <p className="text-xs text-text-muted truncate">{company.acronym}</p>}
      </div>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remover ${company.name}`}
          className="shrink-0 rounded-lg p-2 text-text-muted hover:text-red-500"
        >
          <Trash2 size={16} />
        </button>
      )}
    </div>
  )
}
