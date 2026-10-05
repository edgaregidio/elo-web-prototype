# Typeahead em todo select que carrega da API

**Data:** 2026-08-27
**Repos:** `pagana-voucher-web` (base `develop`), `pagana-catalog-apps` (base `main`)
**Antecedentes:** PR #53 (redesenho das listas), PR #55 (`SearchableSelect`), PR #56 (colunas de vouchers)

## O problema

O PR #55 generalizou o picker de beneficiário do modal de emissão para os selects de
estabelecimento/benefício/beneficiário. O resultado ficou pior de usar que o `<select>`
nativo que ele substituiu, e a razão é de forma, não de dados:

`SearchableSelect` (`src/components/common/SearchableSelect.tsx`) **não é um select**.
Ele tem três aparências sucessivas, nenhuma parecida com os campos ao lado:

1. Sem valor: um `<input>` solto **mais** um painel de resultados sempre aberto
   (`max-h-48`, linhas 120-147), ocupando ~200px de altura permanente;
2. Resolvendo o valor: um parágrafo "Carregando..." (linhas 62-64) — o campo
   literalmente some e o layout salta;
3. Com valor: uma caixa com o rótulo e um link "Trocar" (linhas 84-105).

Dentro do painel de filtros da `ListToolbar`, que é um grid de 2-3 colunas, o painel
sempre aberto desalinha as células vizinhas. Em formulário, empurra o resto para baixo.

Além disso, três selects que carregam dados da API **nunca receberam busca nenhuma** e
truncam em silêncio.

## O que se quer

Um typeahead: **o campo é o input**. Digitar filtra contra o backend, o menu cai
embaixo, escolher preenche o próprio campo com o rótulo. Uma altura só, em todos os
estados, igual aos campos vizinhos.

Decisão do dono do produto (2026-08-27):

- **Todo** select do sistema passa pelo mesmo componente, inclusive os de vocabulário
  fechado, para uniformidade visual;
- **Todo** select que carrega dados da API tem busca servida pelo backend — os filtros
  avançados inclusive;
- Nada escrito do zero: se existe biblioteca que se encaixe no visual atual, usa-se ela.

## Escolha de biblioteca

Não há nada a reaproveitar no projeto: as dependências de runtime são
`@tanstack/react-query`, `@tanstack/react-table`, `lucide-react`, `sonner`, `clsx`,
`tailwindcss` e o React. Nenhuma biblioteca de componente de UI — todo campo hoje é
`<input>`/`<select>` nativo com classe Tailwind escrita à mão.

Levantamento em 2026-08-27:

| Pacote                    | Versão | Publicado  | React 19 no peer | Encaixe                              |
| ------------------------- | ------ | ---------- | ---------------- | ------------------------------------ |
| **@headlessui/react**     | 2.2.10 | 2026-04-13 | **sim**          | Tailwind Labs; `Combobox` sem estilo |
| downshift                 | 9.4.0  | 2026-06-30 | não (`>=16.12`)  | headless, sem posicionamento         |
| cmdk                      | 1.1.1  | 2025-08-27 | sim              | puxa 4 pacotes do Radix              |
| react-select              | 5.10.2 | 2025-07-11 | sim              | emotion (CSS-in-JS), estilo próprio  |
| react-bootstrap-typeahead | 6.4.1  | 2025-03-19 | não (`>=16.8`)   | markup Bootstrap                     |

**Escolhida: `@headlessui/react` 2.2.10.**

A `react-bootstrap-typeahead` (a referência de UX que originou o pedido) foi descartada
por motivo concreto: seu markup emite `form-control`, `dropdown-menu` e `dropdown-item`,
e o CSS que ela publica (`Typeahead.bs5.css`) pressupõe o Bootstrap carregado. Neste
projeto, Tailwind 4 com tokens próprios, ou se importa Bootstrap global — que colide com
o preflight do Tailwind no app inteiro — ou se sobrescreve `renderInput`/`renderMenu`/
`renderMenuItemChildren` e sobra a máquina de estados sem visual nenhum. Some-se a isso
17 meses sem publicação e 11 dependências de runtime, `prop-types` incluso.

A Headless UI é do mesmo time do Tailwind, nasce sem estilo (assume `bg-input`,
`border-border`, `rounded-xl` sem briga), declara React 19 no peer e resolve justamente
as partes caras: ARIA de combobox, navegação por teclado, gestão de foco e
posicionamento flutuante.

Verificado na worktree: instala em 2.2.10 sem conflito de peer com React 19.2.5, é folha
na árvore de dependências, e não acrescenta nenhuma vulnerabilidade — as 7 que o
`npm audit` aponta (babel, brace-expansion, nanoid, postcss, react-router, vite) já
existiam.

API confirmada contra a documentação corrente, não de memória:

```jsx
<Combobox value={item} onChange={setItem} onClose={() => setQuery('')} immediate>
  <ComboboxInput displayValue={(i) => i?.name} onChange={(e) => setQuery(e.target.value)} />
  <ComboboxOptions anchor="bottom start" className="empty:invisible">
    {items.map((i) => (
      <ComboboxOption key={i.id} value={i} className="data-focus:bg-primary/5">
        {i.name}
      </ComboboxOption>
    ))}
  </ComboboxOptions>
</Combobox>
```

`anchor` resolve o posicionamento dentro de modais e de containers com `overflow` —
que é onde um popover escrito à mão quebra. `immediate` abre ao focar. `displayValue`
preenche o campo com o rótulo escolhido. `onClose` limpa a busca.

## Inventário — 17 sites

Levantado por varredura de `<select>`, `role="listbox"`, `role="combobox"` e dropdown
customizado em todo o `src/`. Os popovers de `PartnerDetails` são menus de ação de linha
e o do `Dashboard` é um calendário de intervalo de meses — nenhum escolhe registro, e
nenhum entra.

**Conferência de completude dos filtros.** Cruzando o que cada `list-spec` do backend
aceita com o que o painel de filtros oferece:

| Lista         | Backend aceita                                                   | UI oferece                                           |            |
| ------------- | ---------------------------------------------------------------- | ---------------------------------------------------- | ---------- |
| Vouchers      | establishment, status, period, issued, consumed, beneficiaryKind | todos                                                | ok         |
| Beneficiários | kind, classification                                             | todos                                                | ok         |
| Usuários      | role, establishment, active, pagana                              | todos                                                | ok         |
| Benefícios    | establishment, segment                                           | todos                                                | ok         |
| **Parceiros** | active, **city**, **segment**                                    | active nas abas; city e segment como **texto livre** | **lacuna** |

`Cidade` e `Segmento` são os únicos filtros do sistema que se alimentam de dados da API
sem picker. Entram como sites 16 e 17.

### A. Carregam da API (11)

| #   | Local                                      | Entidade        | Hoje                                                                           |
| --- | ------------------------------------------ | --------------- | ------------------------------------------------------------------------------ |
| 1   | `pages/Vouchers.tsx:428` filtro            | Estabelecimento | `<select>` de `limit: 200`, **sem busca**                                      |
| 2   | `pages/Beneficiaries.tsx:482` modal emitir | Benefício       | `<select>` nativo, `listBenefits()` sem `limit` → 50 do backend, **sem busca** |
| 3   | `pages/Users.tsx:216` filtro               | Perfil          | `<select>` de `listRoles()` — 3 papéis semeados, vira vocabulário fechado      |
| 4   | `pages/Users.tsx:227` filtro               | Parceiro        | `SearchableSelect`                                                             |
| 5   | `pages/Benefits.tsx:374` filtro            | Estabelecimento | `SearchableSelect`                                                             |
| 6   | `pages/Benefits.tsx:508` formulário        | Estabelecimento | `SearchableSelect`                                                             |
| 7   | `pages/Vouchers.tsx:591` modal emitir      | Beneficiário    | `SearchableSelect`                                                             |
| 8   | `pages/Vouchers.tsx:614` modal emitir      | Benefício       | `SearchableSelect`                                                             |
| 9   | `pages/UserCreatePage.tsx:282` formulário  | Parceiro        | `SearchableSelect`                                                             |
| 10  | `pages/Partners.tsx:253` filtro            | Cidade          | **texto livre**, casado por igualdade exata                                    |
| 11  | `pages/Partners.tsx:254` filtro            | Segmento        | **texto livre**, casado por igualdade exata                                    |

O #2 é o pior caso funcional: pega 50 do backend e ainda aplica `.filter(isIssuable)`
no cliente, então o operador pode ver bem menos que 50 benefícios emissíveis, sem
qualquer indicação de que há mais.

Os #10 e #11 são caixas de texto que o backend casa por **igualdade exata**
(`identity/establishment.list-spec.ts:31-35`): digitar `sao paulo` não acha `São Paulo`,
e nada na tela diz por quê. Note que a igualdade exata deixa de ser o defeito no momento
em que o operador **escolhe de uma lista** em vez de digitar — por isso a correção é o
picker, e não relaxar o casamento para `contains`.

### B. Vocabulário fechado, estático no código (6)

| #   | Local                                        | Campo                |
| --- | -------------------------------------------- | -------------------- |
| 12  | `pages/Vouchers.tsx:439` filtro              | Tipo de beneficiário |
| 13  | `pages/Users.tsx:243` filtro                 | Origem (`pagana`)    |
| 14  | `pages/Beneficiaries.tsx:419` filtro         | Classificação (PJ)   |
| 15  | `pages/Benefits.tsx:388` filtro              | Escopo (`segment`)   |
| 16  | `pages/Beneficiaries.tsx:698` formulário     | Classificação        |
| 17  | `components/common/PaginationControl.tsx:36` | Itens por página     |

Passam pelo mesmo componente, com a busca desligada. As abas de status/tipo no topo das
listas (`quickFilters`) são grupos de botões, não selects, e continuam como estão.

### C. Fora de escopo

- **`UserCreatePage.tsx:397`** — o perfil de acesso é um `radiogroup` de cards, escolha
  deliberada de UI. Continua card.

## Desenho

### `src/components/common/Combobox.tsx`

Um componente, props em união discriminada, então o call site sempre escreve
`<Combobox>`:

```tsx
// vocabulário estático
<Combobox value={v} onChange={set} options={[{ value, label }]} placeholder="Todos" />

// carregado da API
<Combobox
  value={v} onChange={set} namespace="establishments"
  fetchOptions={(search) => listEstablishments({ search, limit: PICKER_PAGE_SIZE })}
  fetchById={getEstablishment}
  getId={(e) => e.id} getLabel={(e) => e.name} getHint={(e) => e.city}
/>
```

O contrato externo é sempre `value: string | null` — **o id**, nunca o objeto. É o que
os formulários e a URL dos filtros já guardam. Internamente o `Combobox` converte para
o objeto que a Headless UI espera.

Comportamento, idêntico nos dois modos:

- **Altura fixa e única em todo estado.** Fim do salto de layout: enquanto o valor
  pré-selecionado é resolvido, o campo continua no lugar e mostra o estado de carregando
  dentro dele, em vez de virar um parágrafo.
- **Busca dispara apenas com o menu aberto.** Hoje `useSearchableOptions` consulta na
  montagem de todo picker, mesmo fechado; com `enabled: isOpen` isso some — o modal de
  emissão de voucher deixa de fazer 2 requisições ao abrir a página.
- **Ordem dos resultados é a que a API devolve.** Os `list-spec` já ordenam por `name`
  com desempate por `id`; nada é reordenado no cliente.
- **Uma página por busca**, `PICKER_PAGE_SIZE = 20`, constante única. Sem scroll
  infinito e sem "carregar mais": refinar é digitar. Quando o total excede a página, um
  rodapé discreto diz quantos há, para o operador não concluir que o registro não existe.
- **Chevron** (`lucide-react`, como no resto do app) e **`X` para limpar** quando o
  campo é limpável — filtro é, campo obrigatório de formulário não é.
- **Estados vazios distintos**: "Nenhum resultado" só aparece depois da resposta, nunca
  durante a digitação, para não piscar "não achei" enquanto a requisição corre.
- **Debounce de 350ms**, o que `use-debounced-value.ts` já faz hoje.

### `src/hooks/use-searchable-options.ts` — permanece

O hook resolve dois problemas que continuam existindo e que a Headless UI não cobre:
buscar com debounce, e **resolver um id em objeto** (`fetchById`) para o campo em modo
de edição, onde só se tem o id. O truque de semear o cache no `select()`
(`queryClient.setQueryData`, linha 60) evita um round-trip e fica.

Muda: ganha `enabled` amarrado ao menu aberto, e passa a expor o estado de busca em
curso separado do estado de lista vazia.

### `src/components/list/ListToolbar.tsx`

`AdvancedField` perde a distinção `select` vs `async-select` — vira um tipo só, com
`options` **ou** `fetchOptions`/`fetchById`. `AsyncChipValue` (linhas 212-225) continua:
o chip guarda só o id na URL e resolve o rótulo sob demanda.

### Correlatos aprovados

**1. Os mapas de 200 são código morto, não bug de paginação.** `Users.tsx:56` e
`Benefits.tsx:74` disparam `listEstablishments({ limit: 200 })` só para montar um
`id→nome` e preencher a coluna "Parceiro". Mas o backend **já devolve** o estabelecimento
embutido em cada linha — `establishment: EstablishmentSummaryDto` em
`access/dto/user-response.dto.ts:54` e `catalog/dto/benefit-response.dto.ts:29` — e os
tipos do front já declaram isso. A correção é apagar as duas queries e ler
`row.original.establishment?.name`. Some o truncamento acima de 200 parceiros e somem
duas requisições por página.

**2. Extratos de `PartnerDetails` paginam de verdade.** `listStatements` hoje devolve
array cru (`statements-api.ts:22`) e `PartnerDetails.tsx:132` chama sem `limit`, pegando
50 do backend e descartando o `total`. O backend já tem `STATEMENT_LIST_SPEC` com
`limit`/`offset` e desempate por `id`. A API do front passa a devolver
`PageResult<StatementListItem>` e a aba ganha `useListState` + `PaginationControl`, como
as 5 listas do PR #53.

### Backend (`pagana-catalog-apps`)

**1. `catalog/benefit.list-spec.ts:41`** — `contains: ['name', 'establishment.name']`.
Hoje a busca de benefício casa só `name`, mas o rótulo que o picker exibe é
`Nome [Estabelecimento]` (`displayLabel`, `benefit-response.dto.ts:44`); buscar pelo
parceiro não funciona. `voucher.list-spec.ts:80` já prova que caminho de relação
funciona — o `buildWhere` aninha e o MikroORM faz o join.

**2. `/roles` fica como está — revisão de 2026-08-27, depois de ler o código.**
A versão anterior desta spec mandava dar `defineListSpec` ao `/roles`. `RolesService`
(`src/access/roles.service.ts:23-26`) documenta que a rota **não é paginada de propósito**:
`roles.seed.ts` cria exatamente três papéis (`Central GAV`, `Administrador do Parceiro`,
`Operador de Balcão`), e o docblock chama envelope e `limit`/`offset` de "cerimônia sobre
um vocabulário fixo e minúsculo".

Três linhas semeadas são vocabulário fechado que por acaso mora no banco, não uma lista de
registros — e o critério do dono do produto foi "elementos que têm **muitos** registros".
O picker de perfil (site #3) passa para a categoria B: `Combobox` como todos os outros,
com a busca desligada pelo limiar de opções. Nenhuma mudança de backend.

**3. `identity/establishments.controller.ts` — duas rotas de valores distintos**, para
os filtros Cidade e Segmento (sites #10 e #11):

```
GET /establishments/cities?search=&limit=&offset=    → { items: string[], total, limit, offset }
GET /establishments/segments?search=&limit=&offset=
```

`SELECT DISTINCT` sobre a coluna, ordenado, com o mesmo `search` acento- e
caixa-insensível das outras listas. Ambas as colunas são `NOT NULL` na entidade
(`identity/entities/establishment.entity.ts:19,22`), então não há caso de nulo a tratar.

Sem cláusula de tenant nem de escopo, pelo mesmo motivo que `IdentityService
.listEstablishments` já documenta: `Establishment` é tier-1, não carrega coluna
`tenant`, e o `canManageMasterData` que fecha a classe é declarado `scope: 'gav'`.

**Armadilha de ordem de rota:** `@Get(':id')` já existe em
`establishments.controller.ts:71`. As duas rotas novas precisam ser declaradas **antes**
dela, senão o Nest casa `cities` como `:id` e responde erro de UUID inválido. É o tipo
de defeito que passa no code review e só aparece em runtime.

No front, `fetchById` desses dois resolve sem ida ao servidor — o valor **é** o rótulo —,
o que o contrato do `Combobox` precisa aceitar.

## Testes

`vitest` + `@testing-library/react` + `user-event`, que já estão no repo.

`Combobox.test.tsx` cobre, nos dois modos: abrir/fechar por teclado e por clique;
digitar dispara a busca depois do debounce e não antes; escolher preenche o campo e
fecha; limpar zera o valor; um valor pré-selecionado é resolvido por `fetchById` sem o
campo sumir; erro de resolução mostra estado de erro recuperável; nenhuma requisição
sai com o menu fechado.

`ListToolbar.test.tsx` é atualizado para o `AdvancedField` unificado.
`SearchableSelect.tsx` e seu teste são removidos.

Backend: os `*.list-spec` já têm suíte de contrato; as duas mudanças entram nela.

## Entrega

Dois PRs, backend primeiro (o picker de perfil depende do `/roles` paginado, embora o
front tolere as duas formas):

1. `pagana-catalog-apps` → base `main`. Gate do `CLAUDE.md`:
   `pnpm lint:check && pnpm typecheck && pnpm test && pnpm test:integration && pnpm agents:check`.
2. `pagana-voucher-web` → base **`develop`** (não `main`; o default do GitHub aponta
   para `main` e abre a PR na base errada — passar `--base develop`). Gate:
   `verify.yml`, que exige `VITE_API_URL` **e** `VITE_API_TIMEOUT_MS` para o vitest e o
   build.

## Riscos

- **`ComboboxOptions anchor` dentro dos modais.** Os modais deste app são `fixed
inset-0` com `z-50`; a Headless UI renderiza o menu em portal com posicionamento
  próprio. Precisa de verificação visual real nos dois modais de emissão, não só de
  teste em jsdom, que não calcula layout.
- **Tailwind 4 e as variantes `data-*`.** O `data-focus:` dos exemplos depende da
  sintaxe do Tailwind 4; o projeto está em 4.2.4, então serve — mas é o tipo de coisa
  que falha em silêncio (a classe não aplica e nada quebra). Confirmar no navegador.
- **`/roles` paginado.** Só o front consome hoje, e ele já aceita as duas formas; ainda
  assim é mudança de forma de resposta em endpoint público e merece nota na PR.
- **`DISTINCT` em `city`/`segment` sem índice.** Hoje a tabela de estabelecimentos é
  pequena e a varredura não custa nada. Se crescer, essas duas rotas são as primeiras a
  sentir — vale medir antes de assumir que continua barato.
