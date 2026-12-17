# Elo GAV — Design System (Web)

> **Guia oficial de tokens, superfícies, tipografia e componentes do portal `pagana-voucher-web`.**
> Escrito para ser usado tanto por desenvolvedores quanto como contexto direto para assistentes de IA — garantindo que qualquer nova tela ou ajuste siga 100% o mesmo padrão visual nos temas **Light** e **Dark**, em **Desktop, Tablet e Mobile**.

---

## 1. Princípios Fundamentais

1. **Identidade preservada:** fonte `Montserrat` e roxo Elo GAV (`#820ad1`).
2. **Flat & limpo:** cards **não usam drop-shadow** (`shadow-*`). A hierarquia vem de **superfícies + bordas finas** (`border border-border`).
3. **Elevação por contraste (Light e Dark):** elementos dentro de cards sempre mudam de camada (`bg-card` → `bg-surface` / `bg-input`) para nunca "chocarem" com o fundo.
4. **Contraste acessível no Dark Mode:** o roxo escuro `#820ad1` é usado em **botões preenchidos (`bg-primary text-white`)**. Para **texto, ícones, links, abas e bordas** no Dark Mode, usamos lavanda clara (`#c084fc` / `purple-100..300`).
5. **Tipografia enxuta:** `Montserrat` já tem traço encorpado. Evite `font-black` e `font-extrabold` em todo o sistema.
6. **Zero acoplamento visual à lógica:** melhorias visuais nunca alteram contratos de API, payloads, hooks de dados ou permissões.

---

## 2. Tokens de Cor (`src/index.css`)

### Tema Light (`:root` / `@theme`)

| Token CSS | Hex | Uso |
|---|---|---|
| `--color-page` | `#ffffff` | Fundo raiz da página (`DefaultLayout`) |
| `--color-card` | `#f4f5f7` | Cards principais, sidebar, cabeçalho de tabela Tipo A |
| `--color-surface` | `#ffffff` | Elementos elevados dentro de `bg-card` (sub-cards, tabelas Tipo B, botões secundários, corpo de tabela Tipo A) |
| `--color-input` | `#ffffff` | Inputs, selects e textareas |
| `--color-border` | `#e2e5ea` | Bordas e divisórias padrão |
| `--color-text-base` | `#1f1f1f` | Texto principal |
| `--color-text-muted` | `#6b7280` | Rótulos secundários, metadados, subtítulos |
| `--color-primary` | `#820ad1` | Ações primárias preenchidas, switches ativos, item ativo da sidebar |
| `--color-primary-hover` | `#9b36e0` | Hover do botão primário |
| `--color-primary-text` | `#820ad1` | Texto/ícone/link roxo |
| `--color-quantitative` | `#0369a1` | Selo de referência quantitativa (brinde sem valor) |

### Tema Dark (`.dark`) — Elevação Progressiva

> Quanto mais elevado o elemento, **mais claro** o grafite — evitando o efeito de "buraco preto vazado".

| Token CSS | Hex | Uso |
|---|---|---|
| `--color-page` | `#0b0b0e` | Fundo raiz da página |
| `--color-card` | `#141418` | Cards principais, sidebar, cabeçalho de tabela Tipo A |
| `--color-surface` | `#1c1c22` | Sub-cards, tabelas Tipo B, corpo de tabela Tipo A, botões secundários |
| `--color-input` | `#222229` | Inputs, selects e textareas |
| `--color-border` | `#2c2c35` | Bordas e divisórias |
| `--color-text-base` | `#ffffff` | Texto principal |
| `--color-text-muted` | `#a3a3a3` | Texto secundário e metadados |
| `--color-primary` | `#820ad1` | **Exclusivo para fundos preenchidos** (`bg-primary text-white`) |
| `--color-primary-hover` | `#6a08aa` | Hover do botão primário |
| `--color-primary-text` | `#c084fc` | Texto/ícone/link/borda roxa (contraste ~7:1 WCAG AA/AAA) |
| `--color-quantitative` | `#38bdf8` | Selo de referência quantitativa |

> **Regra global automática (`src/index.css`):** no tema `.dark`, `.text-primary`, `.hover:text-primary:hover` e `.border-primary` (quando não têm `bg-primary` nem override explícito `dark:text-*`) usam automaticamente `var(--color-primary-text)` (`#c084fc`).

---

## 3. Hierarquia de Superfícies (3+1 Camadas)

```text
Camada 0 — bg-page      (fundo da tela)
  └─ Camada 1 — bg-card   (card principal da seção)
       ├─ Camada 2 — bg-surface  (sub-card, tabela interna, accordion, botão secundário, chip)
       └─ Camada 2 — bg-input    (input, select, textarea)
```

### Anti-padrões (NUNCA fazer)
- ❌ Colocar `bg-card` dentro de `bg-card` com a mesma cor (use `bg-surface`).
- ❌ Usar transparências inconsistentes como `bg-card/40`, `bg-input/25`, `border-border/40` em cards principais.
- ❌ Usar `bg-page` em elementos internos de card (no Dark Mode vira preto `#0b0b0e` e parece vazado).
- ❌ Empilhar mais de 2 níveis de borda ("card dentro de card dentro de card"). Para painéis embutidos em linhas (ex.: `SyncPolicyEditor`), use `embedded` com apenas `border-t border-border`.

---

## 4. Tipografia (`Montserrat`)

| Elemento | Classes Tailwind padrão | Peso |
|---|---|---|
| Título da página (`h1` / `PageHeader`) | `text-2xl md:text-3xl font-bold tracking-tight text-text-base` | 700 |
| KPI / número grande | `text-2xl font-bold tabular-nums leading-tight text-text-base` | 700 |
| Título de seção (`h2`) | `text-lg font-semibold tracking-tight text-text-base` | 600 |
| Título de card interno / item (`h3` / `h4`) | `text-sm font-semibold text-text-base` ou `text-[13px] font-semibold` | 600 |
| Label de campo / botão | `text-xs font-semibold text-text-muted` (label) · `font-semibold` (botão) | 600 |
| Label de seção / cabeçalho de tabela | `text-[11px] font-semibold uppercase tracking-wider text-text-muted` | 600 |
| Badges / tags (`StatusBadge`) | `text-[11px] font-semibold` (ou `text-[10px]` em micro-tags) | 600 |
| Corpo / célula de tabela / texto | `text-sm font-normal text-text-base` (ou `text-xs font-medium`) | 400–500 |
| Metadados / notas auxiliares | `text-xs text-text-muted` ou `text-[11px] text-text-muted` | 400 |
| Códigos técnicos (`TSE`, IDs) | `font-mono text-[11px] rounded-md border border-border bg-surface px-1.5 py-0.5` | 400–500 |

- **Proibido:** `font-black` (900) e `font-extrabold` (800).
- **Números em colunas/KPIs:** sempre incluir `tabular-nums` para alinhamento vertical.

---

## 5. Raios de Borda (`border-radius`)

| Componente | Classe padrão |
|---|---|
| Cards principais e containers de tabela | `rounded-2xl` (evitar `rounded-[28px]`/`rounded-[36px]`) |
| Sub-cards, inputs, selects, botões, painéis internos | `rounded-xl` |
| Ícones em quadrado (header de accordion / `InfoRow`) | `rounded-lg` (`size-7`) ou `rounded-xl` (`size-9`) |
| Badges, tags de status, contadores, avatares | `rounded-full` |

---

## 6. Padrões de Botões

Todos os botões interativos devem incluir `cursor-pointer transition-colors disabled:cursor-not-allowed disabled:opacity-45`.

### 6.1 Primário (ação principal da tela/modal)
```tsx
className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-45"
```

### 6.2 Secundário Roxo (ação relevante dentro de card/seção — *Editar*, *Ver permissões*, *Expandir grupos*)
```tsx
className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3.5 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-45 dark:border-purple-400/40 dark:bg-primary/25 dark:text-purple-100 dark:hover:border-primary dark:hover:bg-primary dark:hover:text-white"
```

### 6.3 Secundário Neutro (dentro de `bg-card` — *Cancelar*, *Fechar*, *Baixar PDF*, *Unidades*)
```tsx
className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3.5 py-1.5 text-xs font-semibold text-text-base transition-colors hover:border-primary/40 hover:text-primary disabled:cursor-not-allowed disabled:opacity-45"
```

### 6.4 Destrutivo (*Cancelar voucher*, *Revogar*)
```tsx
className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:border-red-600 hover:bg-red-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-45 dark:text-red-300 dark:hover:bg-red-600 dark:hover:text-white"
```

> **Estado desabilitado (`disabled`):** sempre `disabled:opacity-45 disabled:cursor-not-allowed`. Botões primários desabilitados permanecem roxos (opacos), nunca mudam para branco/cinza sem padrão.

---

## 7. Padrão de Tabelas (2 Variantes Oficiais)

| Variante | Quando usar | Container | Cabeçalho (`thead`) | Corpo (`tbody`) |
|---|---|---|---|---|
| **Tipo A — Standalone** | Tabela solta diretamente na página (`DataTable`, `Profiles`, `MonthlyClosing`, `PartnerAccount`, `ConsumedVouchersTable`) | `overflow-hidden rounded-2xl border border-border bg-card` | `bg-card` (cinza) | `bg-surface` com `divide-y divide-border/60` |
| **Tipo B — Dentro de Card** | Tabela ou lista estruturada dentro de um `bg-card` (`ReportTable`, `HomeWidgets`, `VoucherValidationsTable`, `AdditionalPermissionsSection`, `UnitList`, `Aging`) | `overflow-hidden rounded-xl border border-border bg-surface` | `bg-surface` ou `bg-card/60` | `bg-surface` com `divide-y divide-border/60` |

---

## 8. KPI Cards e Alinhamento

Para grades de KPI cards (*Fechamento Mensal*, *Visão Geral do Parceiro*):
- Sempre usar `flex flex-col` com altura uniforme (`min-h-[132px]`).
- **Topo:** título uppercase (`text-[11px] font-semibold uppercase tracking-wider text-text-muted`) + ícone sutil opcional (`size-7 rounded-lg bg-primary/10 text-primary dark:bg-primary/25 dark:text-purple-200`).
- **Base (`mt-auto pt-4` ou `flex-1 justify-end`):** número grande (`text-2xl font-bold tabular-nums`) + sublinha fixa de 1 linha (`text-xs text-text-muted`).
- Nunca deixar rótulos de 2–3 linhas desalinharem o número principal entre cards vizinhos.
- Evitar grids com coluna vazia solta (ex.: 5 cards → linha 1 com `sm:grid-cols-3`, linha 2 com `md:grid-cols-2`).

---

## 9. Blocos Recolhíveis (Accordion / Toggle)

Padrão adotado em `ProfilePicker`, `AdditionalPermissionsSection`, `AddAdditionalPermissionForm`, `GrantRequestForm` e `UserGrantsHistory`:
- Container: `overflow-hidden rounded-2xl border bg-surface transition-colors` (`border-primary/35` aberto, `border-border hover:border-primary/30` fechado).
- **Cabeçalho responsivo:** `flex flex-col gap-3 md:flex-row md:items-center md:justify-between`
  - **Mobile/Tablet (`< md`):** ícone + título + badge de contagem (`whitespace-nowrap`) no topo, descrição abaixo ocupando toda a largura, e pill de ação (`Ver permissões v`, `Adicionar v`, `Ocultar ^`) em largura total (`w-full justify-center`) abaixo.
  - **Desktop (`md+`):** tudo em 1 linha com a pill à direita (`md:w-auto`).
- **Estado aberto:** faixa do cabeçalho ganha fundo sutil `bg-primary/[0.05]`, ícone acende em `bg-primary text-white`.
- **Grupos internos (ex.: categorias de permissão):** seta `ChevronRight` à esquerda (rotaciona `90deg` quando aberto) + contagem + mini-pill `Expandir`/`Recolher` à direita.

---

## 10. Responsividade (Breakpoints Tailwind)

| Breakpoint | Largura | Comportamento padrão |
|---|---|---|
| Mobile | `< 640px` (`default`) | `Navbar`: `[Hambúrguer] — [Busca sempre aberta] — [Avatar]`. Toggles e ações finais empilham em coluna (`flex-col`, botões `w-full`). |
| Tablet pequeno | `640px–1023px` (`sm`/`md`) | Mesma `Navbar` limpa; `ContextBar`, Tema e Notificações vivem dentro da `SidebarLeft` logo abaixo do último menu. |
| Tablet / iPad | `1024px–1279px` (`lg`) | Sidebar fixa visível; `ContextBar` continua no rodapé da sidebar (`xl:hidden`) para não quebrar a `Navbar`. |
| Desktop | `>= 1280px` (`xl+`) | `Navbar` completa: `[ContextBar] — [Busca] — [Tema] — [Notificações] — [Avatar]`. |

- **Regra anti-overflow em formulários:** todo `<fieldset>` que contém texto `truncate` ou cards deve incluir **`w-full min-w-0`** (sobrescrevendo o `min-width: min-content` padrão do navegador).
- **Dropdowns (`ListboxOptions`):** sempre usar `anchor={{ to: 'bottom start', gap: 4, padding: 12 }}` e `max-w-[calc(100vw-24px)]` para nunca vazar da viewport.

---

## 11. Checklist Rápido para PRs e Prompts de IA

Antes de aprovar qualquer nova tela ou componente:
- [ ] Usa apenas tokens semânticos (`bg-page`, `bg-card`, `bg-surface`, `bg-input`, `border-border`, `text-text-base`, `text-text-muted`) — sem hex solto.
- [ ] Sem `shadow-*` em cards principais e sem `font-black`/`font-extrabold`.
- [ ] Cards principais em `rounded-2xl`; inputs/botões em `rounded-xl`; badges em `rounded-full`.
- [ ] Botões roxos secundários têm contraste no Dark Mode (`dark:bg-primary/25 dark:text-purple-100`).
- [ ] Botões desabilitados usam `disabled:opacity-45 disabled:cursor-not-allowed`.
- [ ] Tabelas seguem **Tipo A** (standalone) ou **Tipo B** (dentro de card).
- [ ] Testado em **Light + Dark** e **Mobile (375px) + Tablet (768px/1024px) + Desktop (1440px)**.
