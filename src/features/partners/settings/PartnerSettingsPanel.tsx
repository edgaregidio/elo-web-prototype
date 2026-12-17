import { useState, type ReactNode } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Briefcase, Building2, CalendarDays, MapPin, Pencil, Plus, Tag, Trash2 } from 'lucide-react'
import { Can } from '../../auth/components/Can'
import {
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
import { PartnerClosingCard } from './PartnerClosingCard'

interface PartnerSettingsPanelProps {
  establishment: Establishment
}

/**
 * Card "Detalhes do empreendimento" do parceiro: dados do TSE só leitura,
 * edição do prazo da fatura e das empresas clientes. Ativar/desativar o
 * parceiro é do TSE (PP-497): o Elo só lê o status.
 */
export function PartnerSettingsPanel({ establishment }: PartnerSettingsPanelProps) {
  const partnerId = establishment.id
  const queryClient = useQueryClient()
  const [isEditing, setIsEditing] = useState(false)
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
      <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex items-center gap-3 flex-wrap">
              <h2 className="text-lg font-semibold tracking-tight text-text-base">
                Detalhes do empreendimento
              </h2>
              <StatusBadge tone="slate" label="Sincronizado do TSE" />
            </div>
            <p className="mt-1 text-xs font-medium text-text-muted">
              Informações cadastrais do parceiro.
            </p>
          </div>
          {!isEditing && (
            <Can perform="canManageMasterData" requirePagana>
              <button
                type="button"
                onClick={() => setIsEditing(true)}
                className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-white dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100 dark:hover:border-primary dark:hover:bg-primary dark:hover:text-white"
              >
                <Pencil size={13} /> Editar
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
                  perderia de vista qual parceiro tem nas mãos. */}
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
                <span className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">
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
                  className="mt-2 w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm font-bold text-text-base outline-none focus:border-primary"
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
                  className="flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-text-base"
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
                  className="flex-1 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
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
            </>
          )}
        </div>
      </div>

      <PartnerClosingCard establishment={establishment} />

      <div className="rounded-2xl border border-border bg-card p-5 md:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-text-base">
              Empresas clientes
            </h2>
            <p className="mt-1 text-xs font-medium text-text-muted">
              Define em quais empresas (SPE) este parceiro aparece para os usuários com vínculo
              nelas.
            </p>
          </div>
          {/* Sem `requirePagana`, de propósito: a rota real (`PUT
              .../companies`) exige só `canManageMasterData` — ver
              decisão T5-D3 do dono da API. Copiar o gate do prazo da
              fatura aqui criaria um controle que a API recusaria. */}
          {!isEditingCompanies && (
            <Can perform="canManageMasterData">
              <button
                type="button"
                onClick={() => setCompaniesDraft(establishment.companies)}
                className="inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-white dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100 dark:hover:border-primary dark:hover:bg-primary dark:hover:text-white"
              >
                <Pencil size={13} /> Editar empresas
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
                  className="inline-flex items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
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
                  className="flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-xs font-semibold text-text-base"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  onClick={() => setCompaniesMutation.mutate(companiesDraft.map((item) => item.id))}
                  disabled={setCompaniesMutation.isPending}
                  className="flex-1 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white disabled:cursor-not-allowed disabled:opacity-45"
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
    </>
  )
}

function InfoRow({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5 sm:p-4 min-w-0">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary dark:bg-primary/25 dark:text-purple-200">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-text-muted">{label}</p>
        <p className="mt-0.5 truncate text-sm font-semibold text-text-base">{value}</p>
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
    <div className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3.5 sm:p-4 min-w-0">
      <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary dark:bg-primary/25 dark:text-purple-200">
        <Briefcase size={16} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-text-base">{company.name}</p>
        {company.acronym && <p className="truncate text-xs text-text-muted">{company.acronym}</p>}
      </div>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remover ${company.name}`}
          className="shrink-0 cursor-pointer rounded-lg p-2 text-text-muted transition-colors hover:text-red-500"
        >
          <Trash2 size={16} />
        </button>
      )}
    </div>
  )
}
