# Plano de Ação & Registro de Melhorias Visuais e UX — Pagana Voucher Web

> **Propósito deste documento:** registrar, etapa por etapa, todos os refinamentos visuais e de experiência do usuário (UX) aplicados na branch `feat/melhorias-visuais-ux` em relação à `main`.  
> **Público-alvo:** equipe de desenvolvimento (TI) e uso direto como contexto/prompt em ferramentas de IA para replicar as alterações no repositório oficial com segurança e agilidade.

---

## 1. Diretrizes do Projeto de Melhorias

- **Tag de referência original da empresa:** `v0-original-empresa` (código original puro antes do mock e antes das melhorias).
- **Branch base do protótipo:** `main`.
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

## 4. Guia Rápido para Implementação pela TI (Resumo Final)

> Esta seção será consolidada ao final de todas as etapas, após aprovação final, contendo:
> - Lista completa de arquivos de código alterados (excluindo `src/mocks/`);
> - Tokens/estilos globais atualizados;
> - Componentes compartilhados modificados;
> - Checklist de validação (`npx tsc -b`, testes unitários, responsividade e tema claro/escuro).
