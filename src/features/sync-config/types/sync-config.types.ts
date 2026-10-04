/**
 * Configuração GLOBAL de sincronização (PP-234 no voucher-api, PP-235 aqui).
 *
 * ## Contrato ASSUMIDO
 *
 * Esta tela foi escrita ANTES de o PP-234 existir, a partir do texto do
 * ticket. Onde o ticket é vago, a forma abaixo é uma suposição deliberada,
 * marcada como tal — se o backend sair diferente, o ajuste fica aqui e em
 * `../api/sync-config-api.ts`, não espalhado pela tela.
 *
 * - `GET /sync-config` → {@link SyncConfigView}
 * - `PATCH /sync-config` (corpo: {@link SyncFilterDocument}) → {@link SyncConfigView}.
 *   Salva rascunho; não publica nem empurra nada.
 * - `POST /sync-config/process` (sem corpo) → {@link SyncConfigView}. Valida
 *   o rascunho salvo contra o schema estrito do gav-tse (422 se inválido),
 *   publica uma versão nova e enfileira o push (assíncrono).
 * - `GET /sync-config/options/{dimension}` → `PageResult<SyncConfigOption>`
 *   (ver {@link SyncConfigOptionDimension}), o seletor por nome.
 *
 * ## Divergências já conhecidas do branch do PP-234 (ainda não mesclado)
 *
 * O branch `pp-234-global-sync-config` do voucher-api apareceu depois desta
 * tela e difere do texto do ticket. Ajustar é o follow-up esperado, nesta
 * camada: `draft` vem achatado com `revision`; `published.filter` no lugar
 * de `document`; `push.status` é um enum (`NEVER_PUBLISHED|PENDING|CONFIRMED|
 * UNCONFIRMED|REJECTED|STALE`); a versão aplicada vem de `GET /sync-config/
 * status` (`remote.version`); `POST /process` exige `draftRevision` (409
 * `SYNC_CONFIG_DRAFT_STALE` — a pré-condição que dispensa as releituras da
 * tela) e `confirmUnfiltered` para publicar tudo vazio (422
 * `SYNC_CONFIG_UNFILTERED_UNCONFIRMED` sem ele); o reenvio é `resync: true`
 * no mesmo POST (republicar o mesmo conteúdo é no-op), e 409
 * `SYNC_CONFIG_NO_DRAFT` quando não há rascunho; `draft.updatedAt` pode vir
 * nulo; a linha de push só é gravada quando o push TERMINA (no ticket,
 * como `SyncPolicyPush`, ao ser tentado — o que muda quanto dura "aguardando o
 * push da versão nova"); `PATCH` substitui por dimensão; as opções trazem `tseId`, filtram
 * tipos por `partnerTseId` e não têm filtro `ids` (a resolução de nomes
 * precisa de outro caminho).
 */

/**
 * O documento do filtro, com os MESMOS quatro campos e a mesma grafia do
 * `sync_filter` do gav-tse (`apps/gav-tse/src/config/env.schema.ts`):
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

export interface SyncConfigActor {
  id: string
  name: string | null
}

/** O rascunho salvo. Nulo quando ninguém salvou nada desde o último processamento. */
export interface SyncConfigDraft {
  document: SyncFilterDocument
  updatedAt: string
  updatedBy: SyncConfigActor | null
}

/** A última versão publicada (a que "Processar configuração" produziu). */
export interface SyncConfigPublished {
  version: number
  document: SyncFilterDocument
  publishedAt: string
  publishedBy: SyncConfigActor | null
}

/**
 * O último push ao gav-tse. Campos ESPELHADOS de `SyncPolicyPush` (o PP-234
 * pede "campos análogos"): `acceptedAt` nulo até o 202; `error` preenchido
 * quando o gav-tse recusou, ou com prefixo `UNCONFIRMED:` quando aceitou e a
 * conferência pós-202 não confirmou. O status exibido é derivado disso em
 * `derivePushStatus` — o backend não precisa mandar um enum.
 */
export interface SyncConfigPush {
  version: number
  requestedAt: string
  acceptedAt: string | null
  error: string | null
}

export interface SyncConfigView {
  draft: SyncConfigDraft | null
  published: SyncConfigPublished | null
  lastPush: SyncConfigPush | null
  /**
   * A versão que o gav-tse diz ter aplicada (`GET /tse/admin/sync-filter`).
   * Nula quando o gav-tse não respondeu ou nunca recebeu nenhuma.
   */
  appliedVersion: number | null
}

/** As quatro listas do seletor. `gift-types` exige o parceiro (`partner`). */
export type SyncConfigOptionDimension = 'tenants' | 'units' | 'partners' | 'gift-types'

/**
 * Um item do seletor por nome. `description` é o texto secundário (a empresa
 * da unidade, o parceiro do tipo de brinde) quando o backend o tiver.
 */
export interface SyncConfigOption {
  id: string
  name: string
  description?: string | null
}
