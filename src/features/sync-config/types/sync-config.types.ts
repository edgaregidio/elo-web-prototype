/**
 * Configuração GLOBAL de sincronização (PP-234 no voucher-api, PP-235 aqui).
 *
 * ## Contrato
 *
 * Espelha os DTOs do voucher-api (`apps/voucher-api/src/sync-config/dto/`,
 * PP-234 mesclado). A resposta é conferida na borda, em
 * `../api/sync-config-api.ts`: fora deste formato, a tela recusa em vez de
 * adivinhar. Se o backend mudar, o ajuste é aqui e lá.
 *
 * - `GET /sync-config` → {@link SyncConfigView} (só lê o banco do Elo).
 * - `PATCH /sync-config` (corpo: {@link PatchSyncConfigBody}) → {@link SyncConfigView}.
 *   Salva o rascunho; não publica nem empurra nada. Cada chave enviada
 *   SUBSTITUI aquela dimensão; a tela manda sempre as quatro, mais a
 *   `draftRevision` lida (409 `SYNC_CONFIG_DRAFT_STALE` se outro salvou
 *   depois — nada gravado). Chave desconhecida é 400.
 * - `POST /sync-config/process` (corpo: {@link ProcessSyncConfigBody}) →
 *   {@link SyncConfigView}. Publica o rascunho DA REVISÃO conferida (409
 *   `SYNC_CONFIG_DRAFT_STALE` se outro salvou depois) e enfileira o push.
 * - `GET /sync-config/status` → {@link SyncConfigStatusResponse}: o push mais a
 *   leitura AO VIVO do gav-tse — o único lugar com a versão em vigor lá.
 * - `GET /sync-config/options/{dimension}` → `PageResult<SyncConfigOption>`
 *   (ver {@link SyncConfigOptionDimension}), o seletor por nome.
 */

/**
 * As quatro dimensões do filtro, com a MESMA grafia do `sync_filter` do
 * gav-tse (`SyncFilterDimensionsDto`):
 *
 * - ids do TSE como string de dígitos canônicos (`'153'`, nunca `153` nem `'0153'`);
 * - dimensão VAZIA = sem estreitamento nela (TUDO entra), nunca "nada";
 * - `giftTypes`: parceiro SEM chave carrega todos os seus tipos; uma lista
 *   vazia é recusada pelo gav-tse (seria ambígua). Quando `partners` está
 *   preenchida, toda chave de `giftTypes` precisa estar nela.
 */
export interface SyncFilterDocument {
  tenants: string[]
  units: string[]
  partners: string[]
  giftTypes: Record<string, string[]>
}

/**
 * O rascunho salvo — as dimensões ACHATADAS, mais a revisão. Nulo enquanto
 * ninguém salvou nenhum (depois de processar, o rascunho continua lá, igual
 * à versão publicada).
 */
export interface SyncConfigDraft extends SyncFilterDocument {
  /** Quantas vezes o rascunho foi salvo. Vai como `draftRevision` no `POST /process`. */
  revision: number
  /** UUID de quem salvou (só o id: o nome é outra consulta). */
  updatedBy: string | null
  updatedAt: string | null
}

/** A última versão publicada (a que "Processar configuração" produziu). Imutável. */
export interface SyncConfigPublished {
  version: number
  filter: SyncFilterDocument
  /**
   * UUID de quem publicou. O backend sempre manda; `null` só quando veio
   * fora do formato — é cosmético, e não derruba a tela.
   */
  publishedBy: string | null
  publishedAt: string
  /** A revisão do rascunho que virou esta versão. */
  draftRevision: number
}

/**
 * O estado do push da ÚLTIMA versão publicada (`SYNC_CONFIG_PUSH_STATUSES`):
 *
 * - `NEVER_PUBLISHED` — nada publicado ainda;
 * - `PENDING` — sem resposta do gav-tse registrada: em fila, em retentativa,
 *   OU já na DLQ (o backend não distingue; um `PENDING` de mais de ~30 min é
 *   DLQ — por isso o corte de "travado" no navegador);
 * - `CONFIRMED` — 202 e a releitura conferiu (aceito, não necessariamente
 *   aplicado: o `appliedAt` vem de `GET /sync-config/status`);
 * - `UNCONFIRMED` — 202, mas a releitura não confirmou (`error` diz o motivo);
 * - `REJECTED` — o gav-tse recusou o documento (400/413): permanente;
 * - `STALE` — 409 obsoleto (lá vigora outra versão; `error` diz qual caso).
 */
export const SYNC_CONFIG_PUSH_STATUSES = [
  'NEVER_PUBLISHED',
  'PENDING',
  'CONFIRMED',
  'UNCONFIRMED',
  'REJECTED',
  'STALE',
] as const
export type SyncConfigPushStatus = (typeof SYNC_CONFIG_PUSH_STATUSES)[number]

/** O resultado do push da última versão publicada. */
export interface SyncConfigPush {
  status: SyncConfigPushStatus
  /** A versão a que o status se refere — a última publicada. Nula em `NEVER_PUBLISHED`. */
  version: number | null
  /** Quando o push foi tentado. Nulo enquanto nenhuma tentativa terminou (`PENDING`). */
  requestedAt: string | null
  acceptedAt: string | null
  /** O detalhe do desfecho, em texto livre (a recusa, o motivo do não confirmado…). */
  error: string | null
  /** Os jobs de backfill que o 202 trouxe, verbatim. */
  backfillJobs: unknown[]
}

/** O `GET`/`PATCH /sync-config` e o `POST /sync-config/process`. */
export interface SyncConfigView {
  draft: SyncConfigDraft | null
  published: SyncConfigPublished | null
  /**
   * O rascunho SALVO diz algo diferente da última versão publicada — "há
   * mudanças não processadas". Calculado pelo servidor, com a mesma
   * comparação que decide se o `process` publica algo.
   */
  draftDiffersFromPublished: boolean
  push: SyncConfigPush
}

/** O que o gav-tse diz, ao vivo, sobre o filtro em vigor lá. */
export interface SyncConfigRemote {
  /** `false` quando a leitura falhou (`error` diz por quê); nulo enquanto outra consulta lê. */
  reachable: boolean | null
  /** Outra consulta está lendo agora: consultar de novo em alguns segundos. */
  refreshing: boolean
  present: boolean | null
  /** A versão em vigor lá. */
  version: number | null
  /** Quando um passe do gav-tse rodou sob a versão em vigor (o filtro passou a VALER). */
  appliedAt: string | null
  receivedAt: string | null
  source: 'database' | 'secret' | null
  /** O que vigora lá é a última versão publicada aqui. Nulo quando não há como comparar. */
  matchesPublished: boolean | null
  /**
   * O filtro EM VIGOR lá, canônico (PP-345). Com `source: 'secret'` é o do
   * secret — o que vale antes da primeira publicação, e onde a tela abre
   * quando o Elo não tem histórico. `null` quando não se sabe (leitura em
   * andamento, inalcançável, 404, dimensão ilegível): nunca parte dele.
   */
  filter: SyncFilterDocument | null
  error: string | null
  readAt: string
}

/** O `GET /sync-config/status`. */
export interface SyncConfigStatusResponse {
  push: SyncConfigPush
  remote: SyncConfigRemote
}

/**
 * O corpo do `PATCH /sync-config`: as quatro dimensões e a precondição
 * (PP-315). Só estas cinco chaves: outra é 400.
 */
export interface PatchSyncConfigBody extends SyncFilterDocument {
  /**
   * A `draft.revision` lida antes de editar — `0` quando `draft` era `null`.
   * Outra revisão no servidor = 409 `SYNC_CONFIG_DRAFT_STALE` e nada gravado.
   * Omitida, o PATCH é last-write-wins: a tela SEMPRE manda.
   */
  draftRevision: number
}

/** O corpo do `POST /sync-config/process`. Só estas três chaves: outra é 400. */
export interface ProcessSyncConfigBody {
  /** A `draft.revision` conferida. Outra revisão no servidor = 409 `SYNC_CONFIG_DRAFT_STALE`. */
  draftRevision: number
  /** Obrigatório para publicar as quatro dimensões vazias (= todo o TSE). */
  confirmUnfiltered?: boolean
  /** Publica uma versão nova mesmo com o conteúdo igual ao da última (o reenvio). */
  resync?: boolean
}

/** As quatro listas do seletor. `gift-types` filtra pelo parceiro (`partnerTseId`). */
export type SyncConfigOptionDimension = 'tenants' | 'units' | 'partners' | 'gift-types'

/** O que todo item de seletor carrega. */
export interface SyncConfigOptionBase {
  /** O id do TSE — o valor que vai no filtro. */
  tseId: string
  name: string
  /** Apagado no TSE e mantido no espelho do Elo: selecionável, mas quase sempre o id errado. */
  orphaned: boolean
}

export interface SyncConfigTenantOption extends SyncConfigOptionBase {
  acronym: string | null
}

export interface SyncConfigUnitOption extends SyncConfigOptionBase {
  tenantTseId: string | null
  tenantName: string | null
}

export type SyncConfigPartnerOption = SyncConfigOptionBase

export interface SyncConfigGiftTypeOption extends SyncConfigOptionBase {
  partnerTseId: string | null
  partnerName: string | null
}

/**
 * Um item de qualquer das quatro listas: a base mais os campos próprios da
 * dimensão de onde veio (ausentes nas outras).
 */
export type SyncConfigOption = SyncConfigOptionBase &
  Partial<
    Omit<SyncConfigTenantOption, keyof SyncConfigOptionBase> &
      Omit<SyncConfigUnitOption, keyof SyncConfigOptionBase> &
      Omit<SyncConfigGiftTypeOption, keyof SyncConfigOptionBase>
  >
