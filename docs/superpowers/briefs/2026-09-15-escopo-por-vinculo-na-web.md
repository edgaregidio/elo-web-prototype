# Brief — a web precisa enxergar o escopo por vínculo (testes de staging de 15/09)

_Use este arquivo para abrir a sessão no repo da web: "leia
`docs/superpowers/briefs/2026-09-15-escopo-por-vinculo-na-web.md` e resolva".
Ele diz o que já existe na API, o que a web NÃO mostra hoje e o que mudar,
em ordem de valor para os testes. Escrito a partir do estado real de staging
em 2026-09-15, não da spec._

## 1. Contexto em uma página

Desde a estrutura da GAV no Elo (spec
`pagana-catalog-apps/docs/superpowers/specs/2026-08-28-elo-estrutura-gav-e-escopo-design.md`,
§4–§5, em produção desde 10/09), uma conta da central **não vê mais tudo por
padrão**. O que ela enxerga vem do **vínculo** (`Membership`): empresa +
lista opcional de unidades de negócio ("salas de vendas"). Regras que a web
precisa conhecer:

- Conta central **sem vínculo ativo** e sem `pagana: true` → **toda** rota
  fora de `/auth/*` responde `403 { code: "NO_ACTIVE_MEMBERSHIP" }`. O login
  funciona; a primeira tela quebra.
- `unitIds: []` no vínculo = **empresa inteira** (inclui unidades futuras).
  Lista de unidades = caso restrito.
- `GET /auth/me` já devolve `memberships[]` (`{ company: {id,name}, units:
[{id,name}], allUnits }`) e `cities[]`. É a fonte para mostrar o escopo.
- Emissão interna (`POST /vouchers`) de voucher de **casal** carimba
  `salesUnit` a partir do vínculo de quem emite: com **uma** unidade efetiva
  ela é deduzida; com mais de uma a API responde `422 SALES_UNIT_REQUIRED` e
  exige `salesUnitId`; com vínculo em mais de uma empresa, `422
ISSUER_COMPANY_REQUIRED` e exige `issuerCompanyId`. **Confirmado ao vivo em
  staging em 15/09** com as contas abaixo.
- `pagana@pagana.com.br` (superadmin) continua irrestrito.

## 2. Contas de teste em staging (`elo.stg.pagana.com.br`, senha `12345678`)

| login                                   | papel            | escopo                                                                       |
| --------------------------------------- | ---------------- | ---------------------------------------------------------------------------- |
| `teste.caldinho.admin@pagana.com.br`    | PARTNER_ADMIN    | estabelecimento RESTAURANTE CALDINHO DO NENEM (app)                          |
| `teste.caldinho.operador@pagana.com.br` | PARTNER_OPERATOR | idem (app)                                                                   |
| `teste.sala.gramado.dia@pagana.com.br`  | GAV_CENTRAL      | PAR, só `GRAMADO - DIA`                                                      |
| `teste.gramado@pagana.com.br`           | GAV_CENTRAL      | PAR, as 5 unidades de Gramado (DIA, NOITE, CASA LUGANO, HORTÊNSIAS, LUGUITO) |
| `teste.central@pagana.com.br`           | GAV_CENTRAL      | vínculo nas 7 empresas, `unitIds: []`                                        |
| `gav.central@example.com`               | GAV_CENTRAL      | **sem vínculo** — serve para reproduzir o 403                                |

Vouchers de casal já emitidos por `teste.sala.gramado.dia` (carimbados
`salesUnit = GRAMADO - DIA`, benefício CARAUBA BEACH - LAGOA DO PARAISO):
`8583G2` e `BFVMWL`.

## 3. O que a web não tem hoje (lido do código em `main`, 6726369)

`grep -rl "companies|/units|memberships|NO_ACTIVE_MEMBERSHIP|salesUnit|issuerCompany" src` → **vazio**. Ou seja:

1. Nenhuma tela de empresas, unidades ou vínculos.
2. O 403 `NO_ACTIVE_MEMBERSHIP` cai no tratamento genérico; `api-client.ts`
   só distingue 401/403 no refresh. O testador vê erro em toda lista e não
   sabe por quê.
3. O escopo da pessoa logada não aparece em lugar nenhum.
4. `issueVoucher` (`src/features/vouchers/api/vouchers-api.ts`) não manda
   `salesUnitId` nem `issuerCompanyId` → os usuários de Gramado e "vê tudo"
   não conseguem emitir voucher de casal pela web.
5. `UserCreatePage` cria conta central sem vínculo → a conta nasce inútil
   (403 em tudo) até alguém chamar a API à mão.

## 4. Mudanças, em ordem de valor para os testes

### M1 — Tratar `NO_ACTIVE_MEMBERSHIP` (pequena, destrava tudo)

- Em `api-client.ts`/`api-error.ts`: reconhecer `status 403` com
  `code === 'NO_ACTIVE_MEMBERSHIP'`.
- Após o login (ou no primeiro 403 desse código), mostrar uma tela/estado
  único: "Sua conta ainda não está vinculada a nenhuma empresa. Peça a um
  administrador para vinculá-la." com botão de sair. Não repetir o erro em
  cada lista.
- Teste: logar com `gav.central@example.com`.

### M2 — Mostrar o escopo da pessoa logada (pequena)

- Ler `memberships` e `cities` de `/auth/me` (tipar em
  `src/features/auth/types/auth.types.ts`).
- No cabeçalho/menu do usuário: "Escopo: PAR · GRAMADO - DIA" /
  "PAR · 5 salas" / "7 empresas · todas as salas". Um popover lista
  empresa → unidades. É a "visualização das salas habilitadas" que os
  testadores pediram.
- Teste: as três contas centrais mostram três escopos diferentes.

### M3 — Emissão de voucher com sala/empresa (média)

_Regra fechada pelo dono em 16/09 (PR #66). Substitui a versão de 15/09._

- **Quem vê o botão "Novo Voucher"**: `pagana: true`, ou conta central
  (sem estabelecimento) com `canIssueVouchers`. Antes era só Pagana; as
  contas de teste de staging são `pagana: false`.
- **Voucher de CASAL pela web: só conta `pagana: true`.** Conta central
  não-Pagana só emite para **PJ**: a busca de beneficiário do modal passa
  `kind=COMPANY` e, se por algum caminho um casal for escolhido, o modal
  avisa "Só a Pagana emite voucher de casal pela web" e não envia.
- **Empresa** (`issuerCompanyId`), casal ou PJ:
  - um vínculo → deduzida pela API, nada aparece;
  - vários vínculos → select "Empresa emissora", obrigatório;
  - Pagana **sem vínculo nenhum** (`memberships: []`, caso real de
    `pagana@pagana.com.br` em staging) → select "Empresa" com o catálogo
    inteiro (`GET /companies`), obrigatório, `issuerCompanyId` sempre
    enviado.
- **Sala de vendas** (`salesUnitId`), só CASAL, portanto só Pagana —
  **sempre enviada** (review de 16/09: para principal `unrestricted`,
  `effectiveUnits()` na API conta TODAS as unidades da empresa e ignora as
  do vínculo, então deixar deduzir daria `422 SALES_UNIT_REQUIRED` sem
  select):
  - exatamente uma sala efetiva → escolhida em silêncio, sem select;
  - mais de uma → select "Sala de vendas", obrigatório. Salas efetivas =
    `units` do vínculo; se `allUnits`, as ativas de
    `GET /companies/{id}/units?active=true&limit=200`;
  - Pagana sem vínculo → depois de escolher a empresa, select "Sala de
    vendas" com as ativas dela, obrigatório. A API deriva `issuerCompany`
    da unidade (`resolveStructure` faz `issuerCompany = salesUnit.company`);
    mandar `issuerCompanyId` junto é coerente.
- Para PJ: nunca mandar `salesUnitId` (é 400).
- Traduzir `SALES_UNIT_REQUIRED` / `ISSUER_COMPANY_REQUIRED` caso apareçam.
- Teste: `teste.gramado` e `teste.central` emitem só para PJ (a empresa
  do vínculo é deduzida; `teste.central` escolhe entre as 7);
  `teste.sala.gramado.dia` emite PJ sem escolher nada; `pagana` emite casal
  escolhendo empresa no catálogo e depois a sala.

### M4 — Vínculos na tela de usuário (média/grande)

- Em `UserCreatePage`/edição, para papel central: seção "Vínculos" —
  lista de empresas (`GET /companies`) com, por empresa, "empresa inteira"
  ou seleção de unidades (`GET /companies/{id}/units`). Salvar com
  `PUT /users/{id}/memberships/{companyId} { unitIds }`; remover com
  `DELETE` (só superadmin — tratar 403 `SUPERADMIN_REQUIRED`).
- Na lista de usuários, coluna/etiqueta com o resumo do escopo.
- Só quem tem `canManageCompanyMembers` vê a seção (o catálogo de
  permissões da web em `src/features/auth/permissions/permissions.catalog.ts`
  precisa ganhar as três flags novas: `canConfigureCompanySync`,
  `canManageCompanyMembers`, `canViewCompanyStructure`).

### M5 — Estrutura (opcional para estes testes)

- Tela "Empresas e unidades" (`GET /companies`, `GET /companies/{id}/units`,
  política de sync por empresa/unidade via `PUT .../sync-policy`) e a fila
  `GET /structure/pending`. Depende do pré-requisito B2 abaixo para confirmar
  cidade de unidade.

## 5. Pré-requisitos do lado da API (fora deste repo — registrar, não resolver aqui)

- **B1 — o recorte por unidade não recorta a lista de vouchers.**
  `vouchers.service.ts#structureWhere` faz `OR(issuerCompany ∈ companyIds,
salesUnit ∈ unitIds, salesUnit.company ∈ allUnitsCompanyIds)`, e
  `issuerCompany` é NOT NULL em todo voucher (inclusive os de casal). Como
  `companyIds` sempre inclui a empresa do vínculo, uma conta presa a
  `GRAMADO - DIA` vê **todos** os vouchers de PAR. Medido em 15/09: as três
  contas centrais e o superadmin veem os mesmos 738 (19 casal + 719 PJ). O
  cenário "usuário que só vê uma sala" **não passa** até isso mudar
  (casal → `salesUnit` nas unidades efetivas; PJ → `issuerCompany` em
  `companyIds`). Decisão do dono, aberta em 15/09.
- **B2 — não existe rota que devolva o id de um município.** `POST
/units/{id}/city` exige `cityId`, `citySuggestion` vem sem id e não há
  `GET /cities`. Sem isso M5 não fecha e as 46 pendências
  `UNIT_WITHOUT_CITY` de PAR ficam.
- **B3 — `VoucherResponseDto` não expõe `salesUnit` nem `issuerCompany`.**
  A web não consegue mostrar em que sala um voucher foi emitido.
- B4 — `valueTierCents` do benefício é campo do TSE; benefício espelhado sem
  valor (ex.: o do CALDINHO) responde `422 BENEFIT_NOT_PRICED` e não há como
  corrigir pela API. Emissão interna em staging só em benefícios com valor
  e `eligibleKinds` contendo `COUPLE` (ex.: CARAUBA BEACH, SUPER CARROS
  GRAMADO, PRATO ESPECIAL - PYRENEUS).

## 6. Critérios de aceite da sessão

- M1 e M2 obrigatórios; M3 se couber no mesmo ciclo; M4/M5 como PRs
  separados.
- Cada M com teste de componente (padrão `*.test.tsx` já usado) cobrindo
  os três escopos das contas acima.
- Nada de `process.env`/URL fixa: staging já responde em `/api` via
  `VITE_API_URL`.
