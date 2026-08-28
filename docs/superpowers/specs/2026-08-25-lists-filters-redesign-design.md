# Redesign das listas, filtros e tabelas — pagana-voucher-web

Data: 2026-08-25
Status: aprovado em brainstorming (Hugo)
Escopo: pagana-voucher-web (frontend) + voucher-api em pagana-catalog-apps (busca dos list-specs)

## Problema

As 5 páginas de lista (Vouchers, Beneficiários, Benefícios, Usuários, Parceiros) repetem
o mesmo boilerplate sem nenhuma abstração compartilhada além de `PaginationControl`:

- Busca sem debounce (cada tecla dispara request) e que **não encontra dados relacionados**:
  a busca de vouchers só casa código (prefixo) + nome do beneficiário, embora o placeholder
  prometa benefício e parceiro.
- Busca **case-sensitive** em usuários, estabelecimentos e benefícios ("joão" não acha "João").
- Nenhuma coluna ordenável, embora o backend aceite `sort` com whitelist em todos os endpoints.
- Nenhum estado na URL: F5 e navegação de volta perdem filtros, busca e página.
- Tabelas com colunas demais e uso ruim do espaço; formatadores e badges copiados por página.

Usuário-alvo: operador Pagana com bases de milhares de registros — triagem rápida é o caso
de uso dominante.

## Decisões de design (aprovadas)

1. **Filtros**: busca simples + filtros rápidos sempre visíveis; filtros avançados em
   **painel recolhível** abaixo da toolbar, com botão "Filtros · N", Aplicar/Limpar e
   **chips removíveis** para cada filtro ativo.
2. **Layout de tabela**: manter `<table>` com colunas fixas, mas **células compostas**
   (linha principal + linha secundária muted) para reduzir colunas e aumentar densidade.
3. **Ordenação**: cabeçalhos clicáveis (alterna asc/desc) apenas nas colunas já presentes
   na whitelist de `sort` do backend.
4. **Estado na URL**: busca, filtros, sort, page e limit sincronizados com a query string
   (links compartilháveis, F5-seguro, voltar do detalhe preserva a posição).
5. **Arquitetura**: **@tanstack/react-table** (headless) em modo totalmente server-side
   (`manualPagination`, `manualSorting`, `manualFiltering`); Tailwind puro por cima,
   sem kit de UI.
6. **Backend incluso nesta rodada**: ampliar campos do `search` e normalizar
   case-insensitive nos list-specs do voucher-api. Sem mudança de contrato.

## Frontend — camada compartilhada

Nova dependência: `@tanstack/react-table`.

Estrutura em `src/components/list/` e `src/hooks/`:

### `useListState(config)`

- Sincroniza `search`, filtros nomeados, `sort`, `page`, `limit` com `useSearchParams`
  (react-router), usando `replace` para não poluir o histórico durante digitação.
- Debounce de ~350ms na busca.
- Reset automático de `page → 1` em qualquer mudança de busca/filtro/sort.
- Devolve `queryParams` prontos para o React Query e handlers para a UI.
- Config declara os filtros da tela (nome, tipo, default) para serialização na URL.

### `DataTable<T>`

- Wrapper fino sobre TanStack Table; a página fornece `ColumnDef[]` e os dados da query.
- Renderiza o visual atual do app (bordas arredondadas, hover, tipografia).
- Estados: **skeleton de linhas** no loading; erro com botão "Tentar novamente";
  vazio contextual ("Nenhum X com esses filtros" + ação limpar filtros).
- Cabeçalhos com `enableSorting` clicáveis com indicador asc/desc, ligados ao
  `sort` do `useListState` (formato backend: `chave` / `-chave`).
- Integra `PaginationControl` existente.

### `ListToolbar`

- Busca com ícone e botão limpar (comportamento atual, agora debounced).
- Slot para filtros rápidos (grupo de botões estilo tabs de status).
- Botão "Filtros" abre painel recolhível com os campos avançados da tela;
  Aplicar/Limpar; contador de filtros ativos no botão.
- Chips removíveis dos filtros ativos entre a toolbar e a tabela.

### Peças menores

- `StatusBadge` unificado (substitui os 4 mapeamentos copiados).
- `lib/format.ts` com `formatDate`/`formatDateTime` (hoje redeclarados por página).
- Padrão de célula composta (principal + secundária) como helper de render.

### Fora de escopo (YAGNI)

Visibilidade/resize de colunas, seleção múltipla, exportação, virtual scroll,
PartnerDetails/extratos (rodada futura).

## Frontend — as 5 telas

Legenda: ↕ = ordenável (whitelist atual do backend). Células compostas em negrito.

### Vouchers (piloto)

- Colunas (7 → 6): **Voucher** (código mono + benefício) ↕código ·
  **Beneficiário** (nome + tipo PF/Casal/PJ) · Estabelecimento ·
  **Emissão** ↕issuedAt (emitido + secundária expira/utilizado) · Status ↕ · Ações.
- Rápidos: tabs de status (Todos/Disponíveis/Consumidos/Expirados/Bloqueados).
- Avançados: período (mês), emitido de/até, consumido de/até, estabelecimento (select),
  tipo de beneficiário. Todos já aceitos pelo backend.
- Sort default: `-issuedAt`.

### Beneficiários

- Colunas: **Beneficiário** (nome + e-mail) ↕nome · Telefone · Tipo · Ações.
- Rápidos: tabs por tipo (PF/Casal/PJ). Avançados: classificação (PJ).

### Benefícios

- Colunas: **Benefício** (nome + estabelecimento) ↕nome · Valor ↕valueTierCents ·
  Elegibilidade/Validade · Ações.
- Avançados: estabelecimento, segmento. Sem filtro rápido extra.

### Usuários

- Colunas: **Usuário** (nome + login/e-mail) ↕ · Perfil · Parceiro · Status · Ações.
- Rápidos: Todos/Ativo/Inativo. Avançados: perfil (role), parceiro, somente Pagana.

### Parceiros

- Colunas: **Parceiro** (nome + documento) ↕nome · Cidade/UF ↕cidade · Segmento ·
  Status · Ações.
- Rápidos: Todos/Ativo/Inativo. Avançados: cidade, segmento.

Selects de estabelecimento/perfil reutilizam `listEstablishments`/`listRoles` com cache
do React Query.

## Backend — voucher-api (pagana-catalog-apps)

Ajustes declarativos nos `*.list-spec.ts` (infra em `libs/common/src/query/`):

1. **`voucher.list-spec.ts`**: adicionar `benefit.name` e `establishment.name` como
   `contains` no search (hoje: só `code` prefix + `beneficiary.name`). A busca passa a
   achar dados relacionados.
2. **Case-insensitive**: ligar `caseInsensitiveContains` nos specs de `user`,
   `establishment` e `benefit` (mesmo mecanismo `lower()` já usado em `beneficiary`).
3. **Accent-insensitive (extensão `unaccent`)**: buscar `cabeca` deve achar `cabeça`.
   - Migration: `CREATE EXTENSION IF NOT EXISTS unaccent;` (suportada no RDS Postgres).
   - Flag nova no list-spec (ex.: `search.normalized`): no Postgres o predicado vira
     `unaccent(lower(col)) LIKE unaccent(lower(term))`; no SQLite (testes unitários)
     degrada para o `lower()` atual — a camada `build-where.ts` já documenta e pratica
     essa divergência condicional de driver, então o fallback segue o padrão da casa.
   - Testes que provam o comportamento com acento rodam nos specs `RUN_REAL_TESTS`
     contra Postgres real.
   - Opcional (só se a busca ficar lenta): índice de expressão `unaccent(lower(...))`
     nos campos mais buscados.
4. **Contrato inalterado**: mesmos params, mesma resposta `Page<T>`; o frontend atual
   continua funcionando durante a migração.
5. Testes de integração: busca por campo relacionado, por caixa diferente e por acento,
   no padrão dos specs existentes. Gate completo do repo antes de dar por pronto.

## Migração e testes (frontend)

- Ordem: infra compartilhada + **Vouchers** como piloto (valida tudo), depois
  Beneficiários, Benefícios, Usuários, Parceiros. Cada tela vira ~100 linhas de
  definição de colunas/filtros.
- Testes unitários: `useListState` (URL ↔ estado, debounce, reset de página),
  `DataTable` (sort, estados vazio/erro/loading). TDD conforme o fluxo do repo.
- Responsivo: `overflow-x` com larguras mínimas por coluna; toolbar empilha no mobile.
- Branch de integração do frontend: `develop` (default do GitHub é `main` — atenção no PR).
