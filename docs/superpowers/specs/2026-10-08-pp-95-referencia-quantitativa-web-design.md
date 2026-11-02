# PP-95 — Referência quantitativa na web: decisões

Data: 08/10/2026. Change OpenSpec: `openspec/changes/pp-95-quantitativos-na-web` (na raiz do
workspace). Branch: `feat/pp-95-referencia-quantitativa-web`, a partir de
`release/pp-25-referencia-quantitativa` (que nasce do `main`).

## O que a web passou a fazer

Um voucher ou benefício de referência quantitativa (brinde sem valor, PP-94) aparece **sem
valor**: "—" com o selo "Referência quantitativa", nunca "R$ 0,00". É contado à parte, fora de
toda soma. Não existe tela, rota, aba nem relatório de quantitativos (decisão de 23/09).

## Decisões

### 1. O campo do fio é `quantitativeReference`

A web lia `Voucher.quantitativeReferenceSnapshot`, um nome que a API nunca enviou. O banco grava
o carimbo com esse nome, mas `VoucherResponseDto` o expõe como `quantitativeReference`. Por isso
um quantitativo aparecia como "R$ 0,00" no extrato detalhado, na página do voucher e na
validação. O tipo trocou de nome, **sem fallback**: nenhum produtor envia o nome antigo.

O critério é só o campo, nunca `valueSnapshotCents === 0`: um dado legado com valor zero seria
marcado como cortesia por engano. Sem o campo (API anterior ao PP-94), o voucher é tratado como
"com valor", exatamente como antes.

### 2. A regra mora em `features/vouchers/voucher-value.ts`

O ticket sugeria `src/lib/format/`. Lá existe só um arquivo, `src/lib/format.ts`, que formata
datas e moeda e não conhece tipos de domínio. A regra seguiu o padrão de `voucher-status.ts` e
`value-options.ts`:

- `isQuantitativeVoucher` e `isQuantitativeBenefit`;
- `formatVoucherValue`: "—" para quantitativo, reais para o resto;
- `formatQuantitativeCount`: `null` com Q = 0, "1 quantitativo", "N quantitativos".

Os componentes ficam em `features/vouchers/components/`: `QuantitativeBadge`, `VoucherValue`
("—" + selo) e `ValueHiddenBadge`.

### 3. Cor própria como token do tema

`--color-quantitative` em `index.css`: `#0369a1` no claro, `#38bdf8` no escuro. Azul, que nenhum
status usa. `StatusBadge` ganhou o tom `quantitative` e a prop `hint`, que vira `title`, entra no
`aria-label` e torna o selo focável pelo teclado. A linha quantitativa do extrato detalhado leva
`bg-quantitative/5` e uma faixa à esquerda na mesma cor.

### 4. Contagem N/Q sem sobreposição

- **Extrato mensal** (card, tabela e modais de `PartnerDetails`): N = `consumedCount`, que já é
  só financeiro; Q = `quantitativeCount ?? 0`, mostrado como "+ Q quantitativos".
- **Rodapé do extrato detalhado**: `totals.count` da API **inclui** os quantitativos, então N =
  `count - quantitativeCount`. O texto é "Total do recorte (N vouchers · Q quantitativos)", e o
  valor continua `sumCents`.
- **Dashboard**: o card "Vouchers Consumidos" continua com a soma de `consumedCount`. A nota
  "+ Q quantitativos" soma `quantitativeConsumedCount` dos estabelecimentos
  (`features/dashboard/quantitative-consumed.ts`).

### 5. Filtro "Tipo de valor"

É um `select` avançado na lista de vouchers. Na URL ele se chama `valueType` (`financial` |
`quantitative`; ausente = Todos). Na chamada vira `quantitative=false|true`, filtro que a API já
aceita. O serializador é o compartilhado com o export (`appendVoucherFilters`).

### 6. "Valor oculto ao cliente" (PP-156)

`showsValue` é lido como opcional. O selo só aparece com `=== false`, na página do voucher e na
lista de benefícios, e o valor continua visível para a central. Até o PP-156 chegar ao `main` da
API, o campo não vem e nada muda. Para um quantitativo, só o selo quantitativo aparece.

## Pendente: página do extrato mensal (PP-59/PP-104)

A página `/financeiro/extratos/...` e a tabela de vouchers do mês (PR #108) ainda não estão no
`main`. É o grupo 7 de `tasks.md` da change: quando o PP-59 entrar, rebase desta branch,
`consumed-day-groups.isQuantitativeReference` passa a delegar a `isQuantitativeVoucher`,
`ConsumedVouchersTable` passa a usar `VoucherValue` e o destaque de linha, e o rodapé fica
"Total a pagar R$ X · N vouchers · Q quantitativos", com a mesma contagem no cabeçalho.

**Conflito previsto:** o PR #108 mexe em `DetailedStatement.tsx` e `voucher.types.ts` e ainda lê
o nome antigo do campo. Quem fizer o merge por último leva a regra nova para o componente
compartilhado.

## Fora do escopo, anotado

> Superado em parte pelo "Ajuste 30/10" no fim deste arquivo: a taxa de uso e o `MonthlyClosing` foram corrigidos. Continua fora a emissão quantitativa pela web.

- A taxa de uso agregada do Dashboard (`consumed / issued`) usa `issuedCount`, que inclui os
  quantitativos emitidos, no denominador. A correção seria `issued - quantitativeIssued`. É
  débito, não faz parte do PP-95.
- Emitir voucher quantitativo pela web: `isIssuable` continua exigindo valor.
- `MonthlyClosing.tsx` mostra só `consumedCount` (financeiro) por linha.

## Ajustes da revisão de código (08/10)

- **Cupom da validação:** o contêiner ganhou `paper-surface` (`src/index.css`), que fixa o tom claro de `--color-quantitative` sobre o fundo creme também no modo dark.
- **Dica do selo:** `StatusBadge` com `hint` mostra um balão visível no hover e no foco (`role="tooltip"`), ligado por `aria-describedby`; sai o `title`/`aria-label`.
- **Página do voucher:** para quantitativo, nada de nota "fora da lista atual" nem destaque "Deste voucher", mesmo se o benefício ganhou valores depois.
- **Extrato detalhado:** dia só de quantitativos mostra "—" no subtotal; recorte só de quantitativos mostra "—" no total (decisão do usuário: seguir o ticket).

## Ajustes do rebase sobre o `main` (13/10)

O `main` removeu `PartnerDetails.tsx` (PP-102, virou a `PartnerPage` com abas) e `Benefits.tsx`
(PP-101, sem rota). As duas decisões que viviam nessas telas foram reescritas nas telas novas:

- **Extrato mensal (decisão 4):** "+ Q quantitativos" (`statement-flow/QuantitativeNote.tsx`)
  aparece na coluna Vouchers da aba Financeiro, no popover do extrato e no modal de confirmação
  de pagamento. `MonthlyStatement` ganhou `quantitativeCount`.
- **"Valor oculto ao cliente" (decisão 6):** o selo aparece na coluna Valor da aba Benefícios
  do parceiro (`PartnerBenefitsTab`), no lugar da lista de benefícios antiga.
- **Dashboard:** a nota do card de consumidos é calculada na própria tela, ao lado de
  `summarizeDashboard`.
- **Lista de vouchers:** o filtro local de período saiu no `main` (PP-98, `?periodo=` do
  cabeçalho); só o "Tipo de valor" foi mantido.
- **Início (decisão 4):** o resumo administrativo (`pages/home/AdminBlock.tsx`) mostra a mesma
  nota "+ Q quantitativos" do Dashboard, junto de "Vouchers Consumidos".
- **Aba Benefícios, coluna Valor:** quantitativo mostra "—" com o selo (`QuantitativeBadge`). O
  valor vem da lista `valueOptionsCents`, e não do `valueTierCents` deprecado, que é nulo para
  benefício com vários valores. Sem o campo `quantitativeReference` (API anterior ao PP-94),
  "sem valor nenhum" ainda vale como quantitativo.

## Ajustes da revisão do PR #140 (13/10)

- **Balão da dica fora do DOM enquanto fechado.** O balão de `StatusBadge` ficava sempre
  renderizado, oculto só por `opacity-0`, e um elemento absoluto invisível ainda conta para o
  overflow do `overflow-x-auto` do `DataTable` e do extrato detalhado: um selo na última linha
  criava barra de rolagem fantasma, e o balão aberto saía cortado pelo `overflow-hidden`
  externo. Agora o balão só entra no DOM enquanto aberto (hover ou foco); fechado, a
  explicação fica num `sr-only` com o mesmo `id`, então `aria-describedby` continua resolvendo.
- **Gatilho do selo é um `<button type="button">`,** não um `span` com `tabIndex`: papel
  interativo correto para o padrão de tooltip, e `Escape` fecha o balão sem mover o foco
  (WCAG 1.4.13). Sair com o ponteiro e voltar abre de novo.
- **`?valueType=` só aceita `financial` | `quantitative`.** `useListState` recebe
  `filterOptions` para o filtro: um valor fora da lista (link velho, URL editada) não conta em
  "Filtros · N" nem chega a `apiParams` — antes, a toolbar dizia "1 filtro ativo" enquanto a
  lista ignorava o valor e mostrava todos os vouchers.

## Ajuste 30/10 (review da release, PR #140, e decisão do dono)

O que está em "Fora do escopo, anotado" ficou assim:

- **Taxa de uso:** o denominador passou a ser `issuedCount - quantitativeIssuedCount`, a mesma base do `usageRate` da API quando os contadores são coerentes. O Q de cada estabelecimento é limitado ao `issuedCount` dele (os contadores não são reconciliados no fechamento), então financeiro + Q = `issuedCount`. Com dado coerente a base é idêntica à da API; só quando Q > `issuedCount` a web diverge dela, de propósito. Isso não impede taxa acima de 100%: um estabelecimento incoerente com consumos ainda os soma ao numerador. Corrigir isso cabe à reconciliação na API.
- **Card "Vouchers Emitidos"** (Dashboard e Início), por decisão do dono em 30/10: segue a regra de "Consumidos". O número é só o financeiro (`financialIssuedCount`), e as emissões quantitativas vão na nota "+ Q quantitativos".
- **`MonthlyClosing.tsx`:** mostra "+ Q quantitativos" por linha.
- **"Vouchers Expirados" continua contando os quantitativos.** A API não separa a expiração por tipo, então a web não tem como aplicar a regra. Fica como débito do lado da API.


## Ajuste 31/10 (decisão do dono)

- **Texto:** "Cortesia" em toda a web. É o rótulo do selo (`QuantitativeBadge`), da opção do filtro "Tipo de valor", da visão geral do parceiro ("Cortesias: N") e do resumo da conta do parceiro ("1 cortesia neste período, contada à parte" / "N cortesias neste período, contadas à parte"), igual à PP-320 e ao `PartnerAccount`. Nos Relatórios, a coluna "Quantitativos" (Visão geral e Por tipo de brinde) virou "Cortesias", e isso muda também o cabeçalho do CSV exportado. A nota da aba Uso diz "sem as cortesias". "Referência quantitativa" fica só como nome do conceito no código e nos documentos; as menções a "Referência quantitativa" como texto de tela nas seções anteriores estão superadas por este ajuste. As contagens ("N quantitativos", "+ Q quantitativos") não mudaram.
- **Widgets novos do Início:** "Emitidos pela sala", "Consumidos na sala" e a coluna "Emitidos" do mini-gráfico ficam como estão nesta release e ainda contam quantitativos. A série `/dashboard/series` não separa os quantitativos. O follow-up está no Jira.
