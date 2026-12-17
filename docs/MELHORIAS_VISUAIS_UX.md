# Plano de Ação & Registro de Melhorias Visuais e UX — Pagana Voucher Web

> **Propósito deste documento:** registrar, etapa por etapa, todos os refinamentos visuais e de experiência do usuário (UX) aplicados na branch `feat/melhorias-visuais-ux` em relação à `main`.  
> **Público-alvo:** equipe de desenvolvimento (TI) e uso direto como contexto/prompt em ferramentas de IA para replicar as alterações no repositório oficial com segurança e agilidade.

---

## 1. Diretrizes do Projeto de Melhorias

- **Tag de referência original da empresa:** `v0-original-empresa` (código original puro antes do mock e antes das melhorias).
- **Branch estável (baseline com mock):** `main`.
- **Branch de integração das melhorias:** `develop` (recebe os PRs de `feat/melhorias-visuais-ux`).
- **Branch de trabalho:** `feat/melhorias-visuais-ux`.
- **Escopo:** melhoria visual e de usabilidade **incremental** (retoques de hierarquia, espaçamento, legibilidade, consistência de componentes, feedbacks e ergonomia). **Não é uma repaginação completa de layout** — a estrutura geral, identidade visual e regras de negócio/API são preservadas.
- **Separação de código para entrega à TI:**
  - Os arquivos sob `src/mocks/` e a flag `VITE_USE_MOCKS` existem **apenas para execução local sem backend** e **não devem** ser portados para o ambiente de produção.
  - Todas as alterações reais de UI/UX estão registradas abaixo com caminho exato dos arquivos, motivação, regra de transformação e instruções de replicação.

---

## 2. Índice de Etapas

| # | Etapa / Área | Status | Arquivos principais |
| :---: | --- | :---: | --- |
| 00 | Setup de branch, repo pessoal e documento vivo | Concluído | `docs/MELHORIAS_VISUAIS_UX.md` |
| 01 | Refinamento Tipográfico — Espessuras e Tamanhos (Montserrat) | Concluído | `StatusBadge.tsx`, `DataTable.tsx`, `PageHeader.tsx`, `ReportTable.tsx`, `ListCard.tsx`, `ListToolbar.tsx`, `PaginationControl.tsx`, `Dialog.tsx`, `MiniMetric.tsx`, `InfoRow.tsx`, `Partners.tsx`, `Structure.tsx`, `CompanyBox.tsx`, `UnitBox.tsx`, `PendingPanel.tsx`, `SyncConfig.tsx` + padronização global (122 arquivos) |
| 02 | Hierarquia de Superfícies — Cards, Inputs, Botões, Chips e Bordas | Concluído | `src/index.css`, `AdminBlock.tsx`, `MonthlyClosing.tsx`, `CompanyBox.tsx`, `UnitBox.tsx`, `PendingPanel.tsx`, `GrantRequests.tsx`, `OptionSelection.tsx`, `ReplayForm.tsx` + varredura global (50 arquivos) |
| 03 | Alinhamento com Produção (`pp-876` gráficos/sidebar), Tabelas Limpas e Cards Flat (sem sombras) | Concluído | `src/components/charts/*`, `SidebarLeft.tsx`, `ReportTable.tsx`, `DataTable.tsx` + remoção global de sombras de card (53 arquivos) |
| 04 | Padronização de Tabelas (Tipo A Standalone vs Tipo B em Card) e Variantes de Botões em Cards | Concluído | `HomeWidgets.tsx`, `Profiles.tsx`, `MonthlyClosing.tsx`, `PartnerAccount.tsx`, `AccountEntriesList.tsx`, `NotificationPreferences.tsx`, `ConsumedVouchersTable.tsx`, `VoucherNotificationsTable.tsx`, `VoucherValidationsTable.tsx`, `OptionSelection.tsx`, `PolicySection.tsx` |
| 05 | Estado Disabled de Botão Primário (`+ Adicionar ID`) e Alinhamento dos Cards de Fechamento Mensal | Concluído | `OptionSelection.tsx`, `MonthlyClosing.tsx` |
| 06 | Padronização Global (7 itens): `PageHeader`, `border-radius`, Botões Secundários, `<StatusBadge>`, `disabled`, Abas, Respiro e Cards Fechamento | Concluído | `MonthlyClosing.tsx`, `Profiles.tsx`, `GrantRequests.tsx`, `Structure.tsx`, `SyncConfig.tsx`, `TseReplay.tsx`, `AuditPage.tsx`, `ExceptionsPage.tsx`, `DetailedStatement.tsx`, `ReplayForm.tsx` + varredura global (108 arquivos) |
| 07 | Refinamento da Sidebar (`SidebarLeft`) — Proporção, Densidade, Tipografia e Linha Guia | Concluído | `src/components/@core/SidebarLeft.tsx` |
| 08 | Simplificação da Navegação Lateral — Remover Submenus Redundantes (`Vouchers`, `Consultar`, `Parceiros`) | Concluído | `src/components/@core/nav-items.ts`, `src/components/@core/nav-items.test.ts` |
| 09 | Polimento do Tema Dark — Token de Elevação (`--color-surface`) sem Alterar o Tema Light | Concluído | `src/index.css` + 64 arquivos de tabelas, sub-cards, chips e botões internos |
| 10 | Responsividade da Navbar e Sidebar (Mobile, Tablet/iPad e Desktop) | Concluído | `Navbar.tsx`, `GlobalSearch.tsx`, `SidebarLeft.tsx`, `DefaultLayout.tsx`, `ContextBar.tsx` |

---

## 3. Registro Detalhado das Alterações

### Etapa 00 — Preparação do ambiente de melhoria contínua
- **Data:** 15/12/2026
- **Objetivo:** isolar o trabalho de melhorias visuais na branch `feat/melhorias-visuais-ux`, preservando o código original na tag `v0-original-empresa`, e estabelecer este arquivo como registro contínuo para a entrega à TI.

---

### Etapa 01 — Refinamento Tipográfico (Espessuras e Tamanhos)
- **Data:** 15/12/2026
- **Restrições preservadas:** **nenhuma cor foi alterada** e **a família da fonte (`Montserrat`) foi mantida intacta**. Alteramos estritamente pesos (`font-weight`), tamanhos (`text-*`) e espaçamento de letras (`tracking-*`) em micro-labels.
- **Diagnóstico:** A fonte `Montserrat` é geométrica e naturalmente mais larga/robusta que fontes como Inter ou Roboto. O uso massivo de `font-black` (900) e `font-extrabold` (800) — presente em mais de 120 arquivos, incluindo badges de status, cabeçalhos de tabela, células de total em relatórios, títulos de lista e botões — deixava a interface visualmente pesada, "suja" e sem contraste real de hierarquia (tudo parecia em negrito forte ao mesmo tempo).

#### Escala Tipográfica Adotada (Padrão para a TI / IA)

| Papel na Interface | Antes | Depois | Motivo |
| --- | --- | --- | --- |
| **Títulos de página (`h1`)** | `text-3xl md:text-4xl font-black tracking-tighter` | `text-2xl md:text-3xl font-bold tracking-tight` | Presença forte e moderna sem exagero do peso 900 |
| **Títulos de seção / modal (`h2`, `h3`)** | `text-xl`/`text-2xl font-black tracking-tighter` | `text-lg md:text-xl font-semibold tracking-tight` | Hierarquia nítida abaixo do `h1` |
| **Subtítulos / descrições** | `font-medium` / `font-semibold` | `font-normal` (`text-sm`) | Cria contraste limpo com o título |
| **Breadcrumbs** | `text-xs font-bold uppercase tracking-widest` | `text-[11px] font-medium uppercase tracking-wider` | Navegação discreta que não compete com o título |
| **Tags, badges e status (`StatusBadge` e pills `rounded-full`)** | `text-xs font-black` (900) / `font-bold` (700) | `text-[11px] font-semibold` (600) com `px-2.5 py-0.5` | Mais fino, seco e legível em todo o sistema ("Ativo", "Inativo", status de extrato, tags de estrutura/TSE) |
| **Cabeçalhos de tabela (`th`), incluindo coluna "Ações"** | `text-[10px]`/`text-[11px] font-black uppercase tracking-widest` | `text-[11px] font-semibold uppercase tracking-wider` | Leitura limpa e contemporânea |
| **Células de tabela (`td`)** | `font-bold` / `font-semibold` em todas as colunas | Coluna principal: `font-semibold` ou `font-medium`; colunas secundárias: `font-normal` | Melhora escaneabilidade e reduz poluição visual |
| **Linha de Total em Relatórios (`ReportTable` `tfoot`)** | `font-black` (900) sobre linhas `font-bold` (700) | `font-semibold` (600) sobre linhas `font-medium` / `font-normal` | Total continua destacado sem parecer "grosso demais" |
| **Botões, abas e ações de linha** | `font-black` (900) / `font-bold` (700) | `font-semibold` (primários/abas ativas) e `font-medium` (secundários/abas inativas) | Acabamento mais leve e equilibrado |
| **KPIs e métricas (`MiniMetric`, `InfoRow`)** | `font-black` (900) em label e valor | Label `text-[11px] font-medium uppercase tracking-wider`; valor `font-semibold` (e `font-bold` em KPIs `text-2xl+`) | Contraste claro entre rótulo e dado |
| **Paginação (`PaginationControl`)** | `font-bold` / `font-black` | `font-normal` no texto e `font-semibold` apenas nos números | Rodapé discreto e limpo |

#### Principais Arquivos Editados Manualmente
1. `src/components/list/StatusBadge.tsx` — padroniza todas as tags de status do sistema (`px-2.5 py-0.5 text-[11px] font-semibold`).
2. `src/components/list/DataTable.tsx` — cabeçalhos `th` (inclusive coluna "Ações") de `font-black tracking-widest` para `font-semibold tracking-wider`; mensagem de lista vazia para `font-medium`.
3. `src/components/list/ListCard.tsx` — título/destaque para `font-semibold`, labels secundários para `font-semibold tracking-wider`.
4. `src/components/list/ListToolbar.tsx` — botões, labels de filtro e chips reduzidos de `font-black`/`font-bold` para `font-semibold`/`font-medium`.
5. `src/components/@core/PageHeader.tsx` — `h1` para `text-2xl md:text-3xl font-bold tracking-tight`, breadcrumb para `text-[11px] font-medium tracking-wider`, subtítulo para `text-sm font-normal`.
6. `src/components/common/PaginationControl.tsx` — texto base `font-normal` com contadores em `font-semibold`.
7. `src/components/common/Dialog.tsx` — título `text-lg font-semibold tracking-tight`, corpo `font-normal`.
8. `src/components/detail/MiniMetric.tsx` e `src/components/detail/InfoRow.tsx` — rótulos `text-[11px] font-medium tracking-wider` e valores `font-semibold`.
9. `src/features/reports/ReportTable.tsx` — cabeçalhos `font-semibold tracking-wider`, células de corpo `font-medium` (1ª coluna) / `font-normal` (demais) e linha de Total (`tfoot`) `font-semibold`.
10. `src/pages/Partners.tsx` — hierarquia de colunas (nome `font-semibold`; documento, cidade e segmento `font-normal`; abas `font-semibold`/`font-medium`).
11. `src/pages/Structure.tsx`, `src/features/structure/CompanyBox.tsx`, `src/features/structure/UnitBox.tsx`, `src/features/structure/PendingPanel.tsx` — títulos de empresa/unidade `font-semibold`, siglas `font-medium`, botões e abas sem `font-black`.
12. `src/pages/SyncConfig.tsx` — `h1` `font-bold`, `h2` `font-semibold`, descrições `font-normal`, âncoras `font-medium`.

#### Padronização Global Aplicada (`src/**/*.{ts,tsx}`, exceto testes e mocks — 122 arquivos)
- `font-black` / `font-extrabold` em textos grandes (`text-2xl` a `text-6xl`) → `font-bold`.
- `font-black` / `font-extrabold` em textos médios/pequenos, botões, tags, tabelas e labels → `font-semibold`.
- `font-bold` dentro de pills `rounded-full` → `font-semibold`.
- `uppercase tracking-widest` → `uppercase tracking-wider`.

---

### Etapa 02 — Hierarquia de Superfícies (Cards, Inputs, Botões, Chips e Bordas)
- **Data:** 15/12/2026
- **Diagnóstico:** O portal sofria de "choque de superfícies" causado por três fatores combinados:
  1. Em `src/index.css`, `--color-border` no tema claro era `#f3f4f6` (praticamente invisível sobre `#ffffff` e `#f9fafb`), e `--color-input` (`#f0f0f0` no light / `#1a1a1a` no dark) confundia-se com `--color-card` (`#f9fafb` no light / `#1a1a1a` no dark — literalmente a mesma cor no modo escuro).
  2. Telas diferentes usavam opacidades arbitrárias (`bg-card/40`, `bg-card/50`, `bg-page/40`, `bg-page/50`, ou nenhum fundo), criando múltiplos tons de cinza e cards "brancos" misturados com cards cinzas (Início, Fechamento Mensal, Estrutura, Solicitações, Sincronização TSE, Reenviar TSE).
  3. Controles internos aos cards (atalhos do Início, textareas do Reenviar TSE, chips removíveis com `X` no TSE, botões secundários) não se destacavam da superfície do card pai.

#### Arquitetura de 3 Camadas Adotada (`src/index.css`)

| Camada | Token | Light (Antes → Depois) | Dark (Antes → Depois) | Papel |
| --- | --- | --- | --- | --- |
| **Camada 0 — Página** | `--color-page` | `#ffffff` (mantido) | `#000000` (mantido) | Fundo principal da tela |
| **Camada 1 — Card / Container** | `--color-card` | `#f9fafb` → `#f4f5f7` | `#1a1a1a` → `#141417` | Superfície padrão de **todos** os cards, containers de tabela e barras de abas (`bg-card`) |
| **Camada 2 — Controles dentro do Card** | `--color-input` / `bg-page` | `#f0f0f0` → `#ffffff` | `#1a1a1a` → `#222227` | Inputs, textareas, selects, botões secundários, atalhos, sub-cards e chips com `X` |
| **Bordas** | `--color-border` | `#f3f4f6` → `#e2e5ea` | `#262626` → `#2b2b30` | Delimitação limpa e nítida em todos os cards, tabelas, botões e inputs |

#### Principais Correções Aplicadas
1. `src/index.css` — atualização dos tokens `--color-card`, `--color-input` e `--color-border` (Light e Dark).
2. `src/pages/home/AdminBlock.tsx` — botões de atalho (PJ, Casais, Funcionários, Relatórios, Usuários) alterados de `bg-page/40` para `bg-page border-border shadow-2xs font-semibold`, destacando-se claramente dentro do card.
3. `src/pages/MonthlyClosing.tsx` — os 7 cards de etapa no topo ganharam `bg-card` quando inativos (antes ficavam transparentes/brancos).
4. `src/features/structure/CompanyBox.tsx`, `UnitBox.tsx`, `PendingPanel.tsx` — `CompanyBox` e cards de `PendingPanel` padronizados em `bg-card border-border`; `UnitBox` (sub-card interno) e botões secundários em `bg-page border-border`.
5. `src/pages/GrantRequests.tsx` — container principal e barra de abas padronizados em `bg-card border-border`; botões secundários (`Recusar`, `Cancelar pedido`) em `bg-page border-border`.
6. `src/features/sync-config/components/OptionSelection.tsx` — chips removíveis (`OptionChips` com `X`) alterados para `bg-page border-border shadow-2xs font-medium` (contraste limpo contra o card cinza); botão `Adicionar ID` em `bg-page`.
7. `src/features/sync-ops/components/ReplayForm.tsx` — `fieldBox` (`select`, `textarea` de Chaves do TSE e `textarea` de Motivo) alterado de `bg-card` (mesma cor do card!) para `bg-input border-border font-normal outline-none focus:border-primary`.
8. **Varredura Global (50 arquivos em `src/`):** eliminadas opacidades inconsistentes (`bg-card/20..80` → `bg-card`, `bg-page/40..60` → `bg-page`, `border-border/40..60` → `border-border`) para garantir um único padrão visual de ponta a ponta.

---

### Etapa 03 — Alinhamento com Produção (`pp-876`), Tabelas Limpas e Remoção de Sombras de Cards
- **Data:** 15/12/2026
- **Contexto:** A `main` recebida no `.zip` estava no commit `3e428316`, anterior ao merge da branch de produção `release/pp-876-ajustes-interface-graficos` (que trouxe os gráficos responsivos do `visx` com tooltips/eixos corrigidos e o scroll vertical da sidebar).
- **Alterações aplicadas:**
  1. **Alinhamento com produção (`release/pp-876-ajustes-interface-graficos`):** incorporados os 6 commits de gráficos responsivos, tooltips, estados unificados (`PP-878`) e ajustes da sidebar (`PP-877`), corrigindo os rótulos/eixos quebrados nos gráficos de Relatórios.
  2. **Tabelas limpas (`ReportTable.tsx` e `DataTable.tsx`):** container de tabela com superfície contínua `bg-page` e divisores sutis (`border-border/40` / `divide-border/50`) em vez de grades escuras pesadas entre todas as linhas, mantendo o visual leve de produção com a tipografia refinada da Etapa 01.
  3. **Cards 100% flat (sem sombras):** removidas todas as classes `shadow-2xs`, `shadow-xs`, `shadow-sm` e `shadow-md` de cards/containers em 53 arquivos (mantendo `shadow-lg`/`shadow-2xl` apenas em overlays flutuantes como modais, popovers e tooltips).

---

### Etapa 04 — Padrão de Tabelas (2 Variantes de Design System) e Botões dentro de Cards
- **Data:** 15/12/2026
- **Diagnóstico:** Havia 4 combinações diferentes de cores de cabeçalho/corpo de tabela entre telas (tabelas invertidas com topo branco e corpo cinza fora de card, ou topo branco e corpo cinza dentro de card), além de botões dentro de cards que chocavam com o fundo (`Unidades` em `PolicySection`) ou não davam feedback claro quando habilitados (`+ Adicionar ID` em `OptionSelection`).

#### Especificação de Tabelas para o Design System

| Variante | Quando usar | Cabeçalho (`thead`) | Corpo (`tbody`) | Rodapé (`tfoot` / paginação) |
| --- | --- | --- | --- | --- |
| **Tipo A — Tabela Standalone (Default)** | Tabelas direto sobre o fundo da página (`bg-page`): `DataTable`, `Profiles`, `MonthlyClosing`, `PartnerAccount`, `AccountEntriesList`, `NotificationPreferences`, `ConsumedVouchersTable` | `bg-card/60 border-b border-border/60` (cinza suave) | `bg-page divide-y divide-border/50` (branco limpo) | `bg-card border-t border-border/60` (cinza suave) |
| **Tipo B — Tabela Embutida em Card** | Tabelas dentro de um card `bg-card`: `ReportTable`, `HomeWidgets` (Últimos Vouchers), `VoucherNotificationsTable`, `VoucherValidationsTable` | `bg-page border-b border-border/60` (folha branca contínua) | `bg-page divide-y divide-border/40` (branco limpo dentro de `rounded-2xl border border-border/60 bg-page`) | `bg-card/50 border-t border-border/70` (quando há linha Total) |

#### Especificação de Botões dentro de Cards (`bg-card`)

| Variante | Quando usar | Classes padrão |
| --- | --- | --- |
| **Primário (ação ativa / Adicionar habilitado)** | Confirmações e botões de ação acoplados a inputs quando válidos (ex.: `+ Adicionar ID` preenchido em `OptionSelection.tsx`) | `border-primary bg-primary text-white hover:bg-primary-hover` (quando vazio/disabled: `border-border bg-page text-text-muted opacity-50 cursor-not-allowed`) |
| **Primário Outline** | Ação principal secundária em linha de card (ex.: `Editar sincronização` em `PolicySection.tsx`) | `rounded-xl border border-primary/70 bg-page text-primary hover:bg-primary/5 hover:border-primary` |
| **Secundário Neutro** | Ação de apoio / toggle em linha de card (ex.: `Unidades` em `PolicySection.tsx`, `Recusar`, `Cancelar`) | `rounded-xl border border-border bg-page text-text-base hover:border-primary/50 hover:text-primary` |

---

### Etapa 05 — Estado Disabled do Botão Primário e Alinhamento dos Cards de Fechamento Mensal
- **Data:** 15/12/2026
- **Alterações aplicadas:**
  1. **Botão Primário Desabilitado consistente (`OptionSelection.tsx` — `+ Adicionar ID`):** passou a manter a identidade visual de botão primário (`bg-primary text-white`) com opacidade reduzida quando desabilitado (`disabled:opacity-45 disabled:cursor-not-allowed`), igual a `Revisar e reenviar` (`ReplayForm`) e `Processar configuração` (`GlobalFilterSection`). Elimina a ambiguidade de botões primários desabilitados ficarem brancos em algumas telas e roxos opacos em outras.
  2. **Alinhamento estrutural dos 7 cards de etapa (`MonthlyClosing.tsx`):** cada card passou a usar `flex h-full min-h-[120px] flex-col justify-between rounded-2xl p-4`, com título alinhado no topo (`leading-snug`), contagem no meio (`text-2xl font-bold leading-none tabular-nums`) e valor `R$` sempre alinhado na base (`text-xs font-medium tabular-nums`), mantendo alinhamento horizontal uniforme mesmo quando o rótulo quebra em 2–3 linhas.

---

### Etapa 06 — Padronização Global (Os 7 Pilares do Design System)
- **Data:** 15/12/2026
- **Alterações aplicadas:**
  1. **Alinhamento perfeito nos 7 cards de Fechamento Mensal (`MonthlyClosing.tsx`):** o número grande (`count`) e o valor `R$` foram agrupados em um único bloco inferior (`<div className="mt-auto pt-3">`), garantindo que tanto o contador quanto o valor fiquem alinhados na mesma linha horizontal em todos os 7 cards independentemente de o título quebrar em 1, 2 ou 3 linhas.
  2. **Cabeçalhos unificados com `<PageHeader>`:** migradas `Profiles`, `GrantRequests`, `Structure`, `SyncConfig`, `TseReplay`, `AuditPage`, `ExceptionsPage`, `MonthlyClosing` e `DetailedStatement` para usar `<PageHeader>` com breadcrumb (`Início › ...`), título `h1` (`text-2xl md:text-3xl font-bold tracking-tight`) e subtítulo `text-sm font-normal`.
  3. **Raios de borda (`border-radius`) unificados (108 arquivos):**
     - **Cards e containers:** `rounded-[28px]` e `rounded-3xl` → **`rounded-2xl`** (16px).
     - **Botões primários e inputs:** `rounded-2xl` em botões `bg-primary` → **`rounded-xl`** (12px).
     - **Badges/pills e avatares:** mantidos em `rounded-full`.
  4. **Botões secundários dentro de cards:** todos os botões `border border-border px-3` que estavam transparentes sobre `bg-card` passaram a usar `bg-page` (`PartnerClosingCard`, `PartnerSettingsPanel`, `Structure`, `StatementWindows`, `Notifications`, `GavUserPage`, `ColumnsPopover`, `ValueOptionsField`).
  5. **Badges migrados para `<StatusBadge>`:** `Profiles.tsx` (`Fixo`/`Editável`) e `GrantRequests.tsx` (`Pendente`/`Aprovado`/`Recusado`/`Expirado`/`Cancelado`) agora usam `<StatusBadge>` oficial em vez de `<span>` customizados.
  6. **Estado `disabled` unificado:** todas as opacidades divergentes (`disabled:opacity-40/50/60`) padronizadas para **`disabled:opacity-45`** (e `disabled:cursor-not-allowed` garantido em `ReplayForm.tsx` e botões primários).
  7. **Abas e largura de página padronizadas:** âncoras de `SyncConfig.tsx` padronizadas com sub-navegação `border-b-2` (igual `Structure.tsx`), e removido `max-w-7xl mx-auto` isolado de `SyncConfig.tsx` para manter a mesma largura e respiro (`flex flex-col gap-6 pb-10 px-1`) das demais telas.

---

### Etapa 07 — Refinamento da Sidebar (`SidebarLeft.tsx`)
- **Data:** 15/12/2026
- **Diretriz:** tornar a navegação lateral mais enxuta, moderna e legível (evitando truncamento prematuro de rótulos) **preservando 100% da identidade Elo GAV** (logo, botão de recolher roxo, item ativo `bg-primary` e grupo ativo `bg-primary/10`).
- **Alterações aplicadas em `src/components/@core/SidebarLeft.tsx`:**
  - **Largura e padding externo:** `<aside>` de `w-72` / `lg:w-24` e `py-9 px-6` para **`w-64` (256px) / `lg:w-[72px]`** e **`py-5 px-3`** — libera área útil para tabelas/gráficos e elimina o excesso de margem lateral.
  - **Cabeçalho do logo:** `mb-12` → `mb-6 px-2`, logo `40px` → `32px`, título `text-xl` → `text-base font-bold`, botão de recolher roxo reposicionado para `top-6`.
  - **Tipografia e densidade dos itens:** fonte reduzida de `16px` herdado para **`text-[13px]`** (`font-semibold` ativo / `font-medium` inativo), padding de `px-4 py-3 gap-4` para **`px-3 py-2 gap-2.5`** e ícones de `20px` para **`17px`** (principais) / **`15px`** (sub-itens).
  - **Sub-itens (grupos expandidos):** substituído `pl-8` solto por contêiner com linha guia vertical sutil (`ml-4 mt-0.5 border-l border-border pl-2.5`) e padding `px-2.5 py-1.5`.
  - **Item ativo flat:** removida a sombra pesada `shadow-lg shadow-primary/20`, mantendo `bg-primary text-white`.
  - **Badges de contagem:** refinados para `min-w-[18px] px-1.5 py-0.5 text-[10px] leading-none text-center`.
  - **Destaque de grupo ativo:** o cabeçalho do grupo só recebe destaque roxo (`bg-primary/10 font-semibold text-primary`) quando está **aberto** (`active && open`); quando fechado, mantém o estado neutro.

---

### Etapa 08 — Simplificação da Navegação Lateral (`nav-items.ts`)
- **Data:** 15/12/2026
- **Diagnóstico:** No código original (`v0-original-empresa`), `Parceiros` era um grupo com apenas 1 filho de mesmo nome (`Parceiros › Parceiros`, resquício da remoção do item `Benefícios` na PP-101) e `Vouchers` era um grupo com o filho `Vouchers` repetindo o próprio título + `Consultar`. Isso exigia um clique extra desnecessário para acessar telas frequentes.
- **Alterações aplicadas em `src/components/@core/nav-items.ts` (e `nav-items.test.ts`):**
  - `Vouchers` (`/vouchers`), `Consultar` (`/consultar`) e `Parceiros` (`/parceiros`) promovidos para itens diretos (`kind: 'leaf'`) na raiz da sidebar, igual a `Início`, `Relatórios` e `Estrutura`, mantendo exatamente as mesmas permissões (`canReadQrCodeAndCode`, `canValidateVouchers`, `PARTNERS_LIST`).
  - Permanecem como grupos apenas os menus que realmente possuem múltiplos sub-itens distintos: **Brindes** (`PJ`, `Casais`, `Funcionários`), **Financeiro** e **Administração**.

---

### Etapa 09 — Polimento do Tema Dark com Token de Elevação (`--color-surface`)
- **Data:** 15/12/2026
- **Diagnóstico:** No tema claro, usar `bg-page` (`#ffffff`) dentro de `bg-card` (`#f4f5f7`) criava elevação limpa. Porém, no tema escuro, `bg-page` voltava para `#000000` (preto puro), fazendo tabelas dentro de cards (Início, Relatórios) e o corpo das tabelas standalone parecerem "buracos vazados" até o fundo da tela.
- **Solução de Design System (0% de mudança no Tema Light):**
  - Criado o token semântico **`--color-surface`** em `src/index.css`:
    - **Light:** `--color-page: #ffffff` · `--color-card: #f4f5f7` · **`--color-surface: #ffffff`** · `--color-input: #ffffff` · `--color-border: #e2e5ea` (exatamente igual ao Light já aprovado).
    - **Dark (elevação progressiva — mais claro quanto mais elevado):**
      - `--color-page: #0b0b0e` (fundo grafite profundo confortável)
      - `--color-card: #141418` (cards principais e cabeçalhos de tabela standalone)
      - **`--color-surface: #1c1c22`** (tabelas dentro de cards, corpo das tabelas standalone, sub-cards, botões secundários e chips com `X` — destaca-se acima do card sem parecer vazado!)
      - `--color-input: #222229` (inputs e textareas)
      - `--color-border: #2c2c35` (bordas limpas)
  - Substituído `bg-page` por `bg-surface` em **64 arquivos** de tabelas, sub-cards, chips e botões internos (mantendo `bg-page` exclusivamente nos layouts raiz de página).

---

### Etapa 10 — Responsividade da Navbar e Sidebar (Mobile, Tablet/iPad e Desktop)
- **Data:** 16/12/2026
- **Diagnóstico:** Em celulares (`< 1024px`) e tablets/iPads (`1024px–1279px`), os 3 seletores do `ContextBar` (Empresa, Salas e Data) quebravam em múltiplas linhas e vazavam da altura fixa da `Navbar`, além de disputar espaço com a busca recolhida, tema, notificações e reload.
- **Alterações aplicadas:**
  1. **`Navbar.tsx` (limpa em 1 linha em qualquer resolução):**
     - **Mobile & Tablet (`< xl` / `< 1280px`):** exibe apenas `[Menu Hambúrguer (< lg)]` — `[Campo de Busca sempre aberto]` — `[Avatar do Usuário]`.
     - **Desktop (`xl+` / `>= 1280px`):** mantém `[ContextBar]` — `[Busca]` — `[Tema]` — `[Notificações]` — `[Avatar]`.
     - **Botão de Reload (`RefreshCw`):** **comentado** (sem excluir) no `Navbar.tsx` até decisão final de produto.
  2. **`GlobalSearch.tsx`:** campo de busca sempre aberto inline também no mobile e tablet (`flex-1 min-w-0`), sem exigir clique prévio no botão de lupa.
  3. **`ContextBar.tsx`:** adicionada variante `layout="stacked"` (seletores em largura total `w-full` com fundo `bg-surface`), dropdowns (`ListboxOptions`) protegidos contra overflow da viewport (`anchor={{ to: 'bottom start', gap: 4, padding: 12 }}` + `max-w-[calc(100vw-24px)]`) e `PeriodSelector` abrindo o calendário nativo (`showPicker()`) ao clicar/tocar em qualquer área do botão.
  4. **`SidebarLeft.tsx` e `DefaultLayout.tsx`:** logo abaixo do último item de menu (dentro da mesma área rolável, com separador `border-t border-border`, visível em `< xl` no menu mobile e tablets/iPads), adicionada seção contendo:
     - **Tema** (alternar claro/escuro);
     - **Notificações** (atalho direto para `/notificacoes` com o mesmo contador roxo `useUnreadCount()`);
     - **Filtros de contexto** (`ContextBar layout="stacked"` — Empresa, Salas e Data).

---

### Etapa 11 — Tela de Usuário GAV: Permissões Compactas, Blocos Recolhíveis e Padronização Visual
- **Data:** 16/12/2026
- **Diagnóstico:** A tela de detalhe/edição de Usuário GAV (`GavUserPage`) sofria com scroll excessivo quando a conta possuía muitas permissões (cada permissão adicional e cada item do histórico virava um card verde alto, e "Permissões do perfil" aparecia como um log vertical de 1 coluna), além de desvios de superfície (`bg-input/25`, `bg-card` invertido em inputs), `font-bold` remanescente em labels/botões e botão `+ Adicionar` sem estilo `disabled:opacity-45`.
- **Alterações aplicadas (estritamente visuais — zero alteração em API/lógica):**
  1. **`ProfilePicker.tsx`:** bloco **Permissões do perfil** elevado em `bg-surface`, **recolhível** (`defaultPermissionsOpen={false}` na página), exibindo contagem + resumo de categorias quando fechado e **grid limpo de 2 colunas** quando aberto.
  2. **`AdditionalPermissionsSection.tsx`:** substituídos os cards verdes gigantes por **lista compacta Tipo B** (`bg-surface` + `divide-y`), com badges de resumo no cabeçalho (`ativas`, `vencidas`, `redundantes`), **filtro rápido local** + **grupos recolhíveis por categoria** (quando > 6 itens) e linhas enxutas (~52px) com botão `Revogar` padronizado em `bg-surface`.
  3. **`AddAdditionalPermissionForm.tsx` e `GrantRequestForm.tsx`:** migrados de `bg-input/25` para **`bg-surface`**, recolhíveis (`defaultOpen={false}` na página) com contador de disponíveis e checkboxes refinados em `font-medium`/`font-semibold`.
  4. **`UserGrantsHistory.tsx`:** migrado para bloco **`bg-surface` recolhível** (`defaultOpen={false}` na página) com **lista compacta Tipo B**, metadados em linha única, badges limpos (sem `animate-pulse`) e sem poluição de código técnico cru.
  5. **Padrão de blocos recolhíveis (Accordion) e responsividade Mobile/Tablet:** cabeçalhos em coluna (`flex-col`) no mobile/tablet (`< md`) com título + contagem `whitespace-nowrap` lado a lado e botão de ação em largura total abaixo (evitando espremer o texto); no Dark Mode, botões roxos, tags de cidade e links (`Escolher salas específicas`) usam lavanda clara de alto contraste (`dark:text-purple-100/200/300` + `dark:bg-primary/25`).
  6. **`GavUserPage.tsx` e `ConvertUserButton.tsx`:** padronizados cards de empresa e bloco **Escopo de cidades** em `bg-surface` com `w-full min-w-0` nos `<fieldset>` (corrigindo overflow lateral no mobile), inputs de cidades em `bg-input`, botão **`+ Adicionar`** com `disabled:opacity-45`, barra final responsiva (`Salvar usuário GAV` e `Converter para usuário parceiro` em largura total no mobile), e labels/botões em `font-semibold`.

---

### Etapa 12 — Sincronização com o TSE (`/sync-config`): Política por Empresa/Unidade e Editor de Sincronização
- **Data:** 16/12/2026
- **Diagnóstico:** Na seção *Política por empresa e unidade*, a lista aberta de unidades ficava poluída (linha lateral crua com tags pesadas de status) e o painel *Editar sincronização* (empresa e unidade) exibia `select` e `Switch` desalinhados, textos de herança soltos e botões fora do padrão de raio, peso e contraste no Dark Mode.
- **Alterações aplicadas (estritamente visuais — zero alteração em API/lógica):**
  1. **`CombinedEffectBadge.tsx`:** refinado para indicador compacto e leve (`px-2.5 py-0.5 text-[11px] font-medium`) com bolinha de status (`size-1.5`) e tons suaves em Light e Dark Mode.
  2. **`PolicySection.tsx`:**
     - Busca de empresas padronizada com ícone `Search` e `rounded-xl h-10`.
     - Linhas de empresa com tag `TSE` em monospace discreta (`bg-surface`), botões responsivos (`Unidades` com `ChevronDown` rotativo e `Editar sincronização` com `SlidersHorizontal` e alto contraste no Dark Mode).
     - Lista expandida de unidades migrada para o **padrão Tipo B dentro de card** (`rounded-xl border border-border bg-surface divide-y divide-border/60`), com linhas limpas e painel do editor isolado abaixo da unidade em edição.
  3. **`SyncPolicyEditor.tsx`, `SyncFromPicker.tsx` e `InheritanceNote.tsx`:**
     - Editor enxuto sem aninhamento excessivo de cards: na empresa abre em 1 painel `bg-surface`; na unidade abre **embutido direto na linha** (`embedded`), sem borda extra.
     - `InheritanceNote` estilizado como nota limpa com filete roxo à esquerda (`border-l-2`), destacando **Gravado:** e **Vale:**.
     - Grid alinhado (`md:grid-cols-3 md:items-end`): `Situação` (`h-10`) e os dois `Switch` (*Sincronizar vouchers*, *Enviar e-mail na emissão*) em caixas de mesma altura (`h-10 rounded-xl`), perfeitamente alinhados na base.
     - `SyncFromPicker` separado por divisória fina (`border-t`) com `Herdar da empresa` alinhado no topo, input `h-10 bg-input` e texto auxiliar discreto.
     - Rodapé padronizado (`Fechar`, `Revisar alterações`, `Confirmar e salvar`) em `rounded-xl font-semibold`, largura total no mobile e contraste lavanda no Dark Mode.
  4. **`SyncStatusStrip.tsx` e `SyncConfig.tsx`:** blocos de status elevados em `bg-surface` dentro do card e hover de alto contraste nas abas âncora no Dark Mode.

---

### Etapa 13 — Página do Parceiro (`PartnerPage`, Visão Geral e Configurações) e Token Global `--color-primary-text`
- **Data:** 16/12/2026
- **Diagnóstico:** Na página de detalhe do parceiro (`/parceiros/:id`), os botões secundários roxos (`Ver conta do parceiro`, `Editar`, `Alterar`, `Editar empresas`, `Ver todas as janelas`), a aba ativa e a tag `Dados do TSE` ficavam apagados no Dark Mode; na aba **Visão Geral**, os KPI cards tinham alinhamento vertical irregular e a segunda linha deixava uma 3ª coluna vazia; além disso, existiam 196 ocorrências globais de `text-primary` (`#820ad1`) com baixo contraste (~2.6:1) sobre fundos escuros em todo o app.
- **Alterações aplicadas (estritamente visuais — zero alteração em API/lógica):**
  1. **Token global `--color-primary-text` em `src/index.css`:**
     - Light: `#820ad1` (0% de mudança no tema claro).
     - Dark: `#c084fc` (lavanda legível, contraste ~7:1 WCAG AA/AAA), aplicado automaticamente em `.dark .text-primary`, `.dark .hover\:text-primary:hover` e `.dark .border-primary` (preservando `bg-primary text-white` preenchidos e quaisquer overrides explícitos `dark:text-*`). Corrige de uma só vez as 196 ocorrências em todas as telas do sistema.
  2. **`PartnerOverviewTab.tsx` (Visão Geral padronizada):**
     - **Linha 1 (3 KPI cards — `sm:grid-cols-3`):** altura mínima uniforme (`min-h-[132px]`), título uppercase + ícone sutil no topo e valor principal (`tabular-nums`) + sublinha alinhados pela base (`justify-end`), seguindo o mesmo padrão de alinhamento do *Fechamento Mensal*.
     - **Linha 2 (`md:grid-cols-2`, eliminando o buraco vazio):** **Aging** em lista limpa `bg-surface divide-y` com contagem em pill separada do valor `R$`, e **Uso / exceções** em 2 mini-cards `bg-surface` alinhados lado a lado.
     - **Linha 3 (Pendências):** itens em lista `bg-surface divide-y`.
  3. **`PartnerPage.tsx`, `PartnerSettingsPanel.tsx`, `PartnerClosingCard.tsx`, `PartnerBenefitsTab.tsx` e `PartnerUsersTab.tsx`:**
     - Cards padronizados em `rounded-2xl` (removendo `rounded-[28px]`/`rounded-[36px]` e `shadow-xl`).
     - Botões de ação (`Ver conta do parceiro`, `Editar`, `Alterar`, `Editar empresas`) padronizados no estilo secundário roxo de alto contraste (`rounded-xl border-primary/35 bg-primary/10 text-primary hover:bg-primary hover:text-white` + variantes `dark:` lavanda).
     - Ícones de `InfoRow`/`CompanyRow`, badge `Dados do TSE` e aba ativa ajustados para alto contraste no Dark Mode, e pesos tipográficos refinados (`font-semibold`).

---

### Etapa 14 — Pente-fino Final: Detalhe do Voucher, Detalhe do Extrato, Login e Área do Parceiro
- **Data:** 16/12/2026
- **Alterações aplicadas (estritamente visuais — zero alteração em API/lógica):**
  1. **`VoucherDetails.tsx`:** cards padronizados em `rounded-2xl` (removendo `rounded-[28px]`/`rounded-[36px]` e `shadow-xl`), botões de ação (`Baixar PDF`, `Reenviar e-mail`, `Imprimir comprovante`) em `bg-surface` com `disabled:opacity-45`, e botão destrutivo `Cancelar` com contraste adequado no Dark Mode (`bg-red-500/10 text-red-600 dark:text-red-300`).
  2. **`StatementDetailPage.tsx`:** `CARD_CLASS` e cards de resumo padronizados em `rounded-2xl`, botões de export (`Baixar PDF`, `Baixar Excel`) e abas de extratos irmãos em `rounded-xl bg-surface`, botões de transição de status flat (sem `shadow-*`, com `disabled:opacity-45` e empilhamento `grid-cols-1 sm:grid-cols-2` no mobile).
  3. **`LoginVoucher.tsx`:** pesos refinados (`font-semibold`) em label/link/botão e botão principal `ENTRAR NO SISTEMA` flat em `rounded-xl`.
  4. **`MonthCards.tsx` (Área do Parceiro):** cards de extratos do mês organizados com título + `StatusBadge` no topo e `check-ins` + `R$` (`tabular-nums`) alinhados na base com divisória sutil.

---

## 4. Guia Rápido para Implementação pela TI (Entrega Final)

### 4.1 Garantia de Escopo (Zero Backend / API)
Todas as alterações das **Etapas 01 a 14** são **estritamente visuais, de layout, responsividade e CSS/Tailwind** (mais ajustes pontuais nos testes unitários correspondentes e documentação):
- `src/**/api/*` — **0 arquivos alterados**
- `src/lib/*` — **0 arquivos alterados**
- `src/hooks/*` — **0 arquivos alterados**
- `src/types/*` — **0 arquivos alterados**
- `src/providers/*` — **0 arquivos alterados**
- `src/mocks/`, `config/env.ts`, `src/main.tsx`, `vite-env.d.ts`, `.env` — **excluídos do patch** (existem apenas no protótipo para rodar sem backend).

### 4.2 Arquivos de Referência
- **Design System oficial:** `docs/DESIGN_SYSTEM.md` (use como spec principal e contexto para assistentes de IA).
- **Histórico completo das 14 etapas:** `docs/MELHORIAS_VISUAIS_UX.md` (este arquivo).
- **Patch consolidado (sem mocks):** `elo-web-melhorias-visuais-ux.patch` (gerado a partir do commit base `bf9cfa7b` — `release/pp-876-ajustes-interface-graficos` — contendo todas as melhorias visuais + ambos os `.md`, **192 arquivos**, 0 arquivos de mock/env).

### 4.3 Como aplicar o patch no repositório oficial
```bash
# 1. Crie uma branch a partir da main/develop atualizada (com release/pp-876 já mergeada)
git checkout -b feat/melhorias-visuais-design-system

# 2. Verifique se o patch aplica limpo (dry-run)
git apply --check elo-web-melhorias-visuais-ux.patch

# 3. Aplique o patch (use --3way se houver commits recentes após pp-876)
git apply --3way elo-web-melhorias-visuais-ux.patch

# 4. Valide build e testes
npx tsc -b
npm run build
npx vitest run
```

### 4.4 Checklist Final de Validação
- [ ] `npx tsc -b` passa com 0 erros.
- [ ] `npm run build` conclui sem erros.
- [ ] Conferência visual nos temas **Light** e **Dark** (Início, Vouchers, Detalhe do Voucher, Parceiros, Detalhe do Parceiro, Relatórios, Fechamento Mensal, Detalhe do Extrato, Usuários / Usuário GAV, Sincronização TSE, Login e Área do Parceiro).
- [ ] Conferência responsiva em **Mobile (375px)**, **Tablet (768px / 1024px)** e **Desktop (1280px / 1440px)**.

