# Lista de valores do benefício e tela de detalhe do voucher — Web Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Web mostra e edita a lista de valores do benefício, deixa escolher o valor ao emitir, corrige os rótulos da lista de vouchers e ganha a página `/vouchers/:idOrCode` com cartões e seções por permissão.

**Architecture:** Tipos e cliente de API mudam primeiro (contrato com o voucher-api); as regras de domínio ficam em módulos puros testáveis (`is-issuable.ts`, `format-value-options.ts`, `voucher-status.ts`); as páginas só desenham. A página de detalhe segue `PartnerDetails` (hero, cartões 1/3 + 2/3), com `InfoRow`/`MiniMetric` extraídos para `components/detail/`. Cada seção opcional é uma query própria que trata 403 como "ausente".

**Tech Stack:** React 19, TanStack Query, react-router, Tailwind, Vitest + Testing Library (`renderWithProviders`). Scripts: `npm run lint`, `npm test`, `npm run build` (os dois últimos exigem `VITE_API_URL` e a segunda `VITE_*` do `.env`; ver memória `voucher-web-ci-gate`).

**Spec:** `docs/superpowers/specs/2026-10-01-beneficio-lista-de-valores-e-detalhe-do-voucher-design.md` → canônicas no catalog-apps: `2026-10-01-beneficio-com-lista-de-valores-design.md` §7 e `2026-10-01-tela-de-detalhe-do-voucher-design.md` §4.

**Jira:** PP-219 (Task 1), PP-215 (Tasks 2–4), PP-226 (Task 5), PP-227 (Task 6).

## Global Constraints

- Contratos com a API (fonte: planos do catalog-apps `2026-10-01-beneficio-com-lista-de-valores.md` e `2026-10-01-tela-de-detalhe-do-voucher.md`):
  - `Benefit.valueOptionsCents: number[]` (≥ 1, crescente); `valueTierCents` deprecated (1 item → o item; vários → `null`).
  - `POST /vouchers` aceita `valueCents?: number`; 422 `VOUCHER_VALUE_REQUIRED` / `VOUCHER_VALUE_NOT_ALLOWED`; `POST /benefits` 422 `VALUE_OPTIONS_INVALID`. `BENEFIT_NOT_PRICED` e `VALUE_TIER_NOT_POSITIVE` deixam de existir.
  - `GET /vouchers/:idOrCode` ganha `issuerCompany {id,name}`, `salesUnit {id,name} | null`, `consumedPeriod: string | null`, `beneficiary.email?` (só Pagana/GAV).
  - `GET /vouchers/:id/timeline` → `{ items: TimelineItem[], truncated }`; `/notifications` → `VoucherNotification[]`; `/tse` → `VoucherTseInfo`. 403 = seção ausente; 404 = voucher fora do escopo.
- Tasks 2–4 só mergeiam depois de PP-213 (API) em staging; Tasks 5–6 depois de PP-221/222/223/225. A Task 1 é independente.
- Dicionário de erros: no `origin/main` desta Web não existe `sharedMessages.ts`/`CANONICAL_DIGEST` (PP-190 tocou o app). Se existir quando a task rodar (`grep -rn CANONICAL_DIGEST src`), as mensagens novas entram lá TAMBÉM, com o digest recalculado; senão, entram em `issue-voucher-error.ts` e `Benefits.tsx` como hoje.
- Páginas não têm teste de unidade de regra: regra de domínio vai para módulo próprio com `.test.ts`.
- Gate por task: `npm run lint && npm test && npm run build`.

## Ordem de deploy: API antes da Web

Rollout: **elo-api (voucher-api da branch `tse-brinde-valores`) → gav-tse → web**. Esta Web só vai para um ambiente depois que a API dele já serve a lista de valores. Não há fallback de escrita na Web — é proposital: a leitura tolera resposta antiga (`valueOptionsOf` cai para `valueTierCents`), a escrita não.

O que quebra se a ordem for invertida (Web nova contra a API de `main`, conferido no código da API):

- Ordenar benefícios por valor: `sort=valueOptionsCents` não está na lista permitida → **400**.
- Criar benefício: o POST manda `valueOptionsCents` sem `valueTierCents` → **400** (campo obrigatório ausente).
- Editar benefício: com a regra nova a Web envia só `eligibleKinds`, que a API antiga já aceitava; nada é descartado em silêncio na edição. (Antes da decisão de 02/10 o formulário mandava também `valueOptionsCents`, que a API antiga descartava pelo whitelist com 200.)
- Emitir: `valueCents` também é descartado em silêncio — o voucher sai com o `valueTierCents` do benefício, ignorando a escolha do operador.

Por isso o portão é o deploy da API, não um teste da Web.

**Rollout parcial (Web nova, API velha):** as seções Linha do tempo, Envios e TSE tratam 404 como "ausente" e somem em silêncio, exatamente como no 403 de quem não tem permissão. Com a API ainda sem as rotas `/timeline`, `/notifications` e `/tse`, o detalhe aparece sem essas seções e isso PARECE falta de permissão. Antes de investigar perfil/grant, confirme a versão da API do ambiente.

**Regra de edição de benefício (decisão do dono, 02/10/2026): edição = só elegibilidade; os demais campos não são editáveis.** O PATCH leva exatamente `{ eligibleKinds }` (`UpdateBenefitInput` só tem esse campo). No modo edição, nome, lista de valores, estabelecimento e validade padrão aparecem somente leitura (`readOnly` + `aria-readonly`, descritos pela nota "Nome, valores, estabelecimento e validade não são editáveis aqui; só a elegibilidade."), sem o `ValueOptionsField` nem a busca de estabelecimento. A nota é neutra de propósito: a API recusa esses campos para QUALQUER benefício, inclusive os criados na plataforma (`assertOnlyEloOwnedFields` não olha a origem, e a entidade não tem campo de origem), então "definido no TSE" seria falso. As validações de nome, lista vazia, rascunho de valor e estabelecimento valem só na criação; na edição só resta "ao menos um tipo elegível". Motivo: a API recusa qualquer um dos outros campos com 409 `TSE_OWNED_RESOURCE_READ_ONLY` (`CatalogService.update` → `assertOnlyEloOwnedFields`, `identity/tse-ownership.ts`; `ELO_OWNED_FIELDS.BENEFIT = ['eligibleKinds']`). A tradução do 409 continua mapeada, por defesa. Salvar a edição com sucesso fecha o modal (`setShowCreateModal(false)` junto de `setEditingBenefit(null)`).

**Portões dos botões:** Editar = Pagana + `canManageMasterData`, SEM `benefitWrites`; Criar = Pagana + `canManageMasterData` + `benefitWrites` (o POST tem `@TseOwnedWrite('benefitWrites')`, no `<Can>` do botão "Novo Benefício"). O `PATCH /benefits/:id` não tem `@TseOwnedWrite` nem gate de capability e a rota só exige `canManageMasterData` (`@RequirePermission` da classe), mas o Editar continua exigindo Pagana, como em `main`: `Benefit` não tem tenant e o `CatalogService.update` carrega o benefício só pelo id, então um GAV central de um tenant editaria a elegibilidade de benefício de outro tenant. A decisão do dono (02/10) foi "a edição volta a funcionar" (PATCH só `eligibleKinds`, sem depender de `benefitWrites`), não "quem edita". Mesmo critério nos dois lados, sem checagem repetida e inalcançável: na edição, o portão é `canEditBenefits`, que decide se a coluna "Ações" existe, e o botão dela é o único chamador de `handleOpenEdit` (conferido); por isso `handleOpenEdit` e o submit da edição não checam Pagana de novo. Na criação, o formulário só abre por `handleOpenCreate`, atrás de `<Can requirePagana>`, que já confere Pagana; o submit não repete.

**Sucesso atrasado:** cada abertura do modal (Novo ou Editar) ganha um número (`modalOpening`, ref). O POST e o PATCH levam o número da abertura que salvou (o `opening` fica na Web e não vai no corpo); nos dois `onSuccess`, toast e invalidação acontecem sempre, mas o modal só fecha e o formulário só é limpo se ele ainda é aquela abertura. Editar A → Salvar → Cancelar → abrir Novo (ou A de novo) não é fechado pelo 200 atrasado de A; Novo → Salvar → Cancelar → Editar A não volta o formulário de A ao vazio (o que re-marcaria tipos desmarcados e o próximo PATCH os gravaria), nem fecha um Novo aberto depois. O sucesso na mesma abertura continua fechando o modal. Erro (409/422) mantém o modal aberto.

## Review Focus

1. Benefício antigo na resposta sem `valueOptionsCents` (API ainda não deployada, ou cache): `isIssuable` e `formatValueOptions` caem para `valueTierCents` em vez de quebrar. Teste na Task 2.
2. Seletor de valor com benefício de vários valores e o operador troca de benefício depois de escolher: `valueCents` é limpo, o botão volta a ficar desabilitado. Teste na Task 4.
3. Formulário de benefício: o operador digita `50,00` duas vezes ou `0`: a lista rejeita repetido/zero ANTES do POST com mensagem clara. Teste na Task 3.
4. Página de detalhe por CÓDIGO (`/vouchers/K7M2QX`) e por id: as duas resolvem (a API aceita ambos); `queryKeys.vouchers.detail(idOrCode)` não colide. Teste na Task 5.
5. `/timeline` com `truncated: true`: a página avisa que a lista é parcial (eventos recentes + marcos + consumo vigente), sem prometer número de itens e sem esconder os que vieram. Teste na Task 6.

---

### Task 1: Correções da lista de vouchers (PP-219)

**Files:**

- Create: `src/features/vouchers/voucher-status.ts`, `src/features/vouchers/voucher-status.test.ts`
- Modify: `src/pages/Vouchers.tsx:31-39,232,259-261`
- Modify: `src/features/vouchers/types/voucher.types.ts:28,53-62`
- Modify: `src/features/vouchers/api/vouchers-api.ts:4,86-95` (remover `validateVoucher`)

**Interfaces:**

- Produces: `VOUCHER_STATUS_BADGE: Record<VoucherStatus, { tone: BadgeTone; label: string }>` e `isConsumedStatus(status): boolean` em `voucher-status.ts`; `Voucher.origin?: 'INTERNAL' | 'MANUAL_EXCEPTION' | 'CORPORATE' | 'TSE_SYNC'` e `VOUCHER_ORIGIN_LABELS`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from 'vitest'
import { VOUCHER_STATUS_BADGE, isConsumedStatus } from './voucher-status'

describe('VOUCHER_STATUS_BADGE', () => {
  it('distingue cancelado de bloqueado e reserva de consumo (PP-219)', () => {
    expect(VOUCHER_STATUS_BADGE.CANCELLED.label).toBe('Cancelado')
    expect(VOUCHER_STATUS_BADGE.BLOCKED.label).toBe('Bloqueado')
    expect(VOUCHER_STATUS_BADGE.VALIDATED.label).toBe('Reservado')
    expect(VOUCHER_STATUS_BADGE.CONSUMED.label).toBe('Consumido')
  })
  it('cobre todos os sete status', () => {
    expect(Object.keys(VOUCHER_STATUS_BADGE).sort()).toEqual([
      'AVAILABLE',
      'BLOCKED',
      'CANCELLED',
      'CONSUMED',
      'EXPIRED',
      'ISSUED',
      'VALIDATED',
    ])
  })
})

describe('isConsumedStatus', () => {
  it('só CONSUMED conta como utilizado — reserva não é consumo', () => {
    expect(isConsumedStatus('CONSUMED')).toBe(true)
    expect(isConsumedStatus('VALIDATED')).toBe(false)
  })
})
```

- [ ] **Step 2: Run test to verify it fails** — `npm test -- voucher-status` → módulo inexistente.

- [ ] **Step 3: Implementation**

`voucher-status.ts`:

```ts
import type { BadgeTone } from '../../components/list/StatusBadge'
import type { VoucherStatus } from './types/voucher.types'

/** Um mapa só para a lista e o detalhe (PP-219): antes CANCELLED e BLOCKED liam "Bloqueado" e VALIDATED lia "Consumido". */
export const VOUCHER_STATUS_BADGE: Record<VoucherStatus, { tone: BadgeTone; label: string }> = {
  ISSUED: { tone: 'green', label: 'Disponível' },
  AVAILABLE: { tone: 'green', label: 'Disponível' },
  VALIDATED: { tone: 'amber', label: 'Reservado' },
  CONSUMED: { tone: 'amber', label: 'Consumido' },
  EXPIRED: { tone: 'red', label: 'Expirado' },
  CANCELLED: { tone: 'red', label: 'Cancelado' },
  BLOCKED: { tone: 'slate', label: 'Bloqueado' },
}

export function isConsumedStatus(status: VoucherStatus): boolean {
  return status === 'CONSUMED'
}

export const VOUCHER_ORIGIN_LABELS = {
  INTERNAL: 'Plataforma',
  MANUAL_EXCEPTION: 'Exceção manual',
  CORPORATE: 'Corporativo',
  TSE_SYNC: 'TSE',
} as const
```

`Vouchers.tsx`: apagar o mapa local; importar o novo; `const consumed = isConsumedStatus(v.status)` e `Utilizado em: {formatDate(v.consumedAt)}`. `voucher.types.ts`: `origin?: 'INTERNAL' | 'MANUAL_EXCEPTION' | 'CORPORATE' | 'TSE_SYNC'`; remover `VerificationRequestInput`/`VerificationResult`. `vouchers-api.ts`: remover `validateVoucher` e o import dos dois tipos.

- [ ] **Step 4: Run tests to verify they pass** — `npm test -- voucher-status Vouchers` (ajustar em `Vouchers.test.tsx` qualquer asserção de rótulo "Bloqueado" para cancelado).

- [ ] **Step 5: Commit**

```bash
git add src/features/vouchers src/pages/Vouchers.tsx
git commit -m "fix(vouchers): rótulos de status distintos, consumedAt e origem TSE (PP-219)"
```

---

### Task 2: Tipos, cliente e regras puras da lista de valores (PP-215)

**Files:**

- Modify: `src/features/benefits/types/benefit.types.ts`, `src/features/vouchers/types/voucher.types.ts:6-11`, `src/features/vouchers/api/vouchers-api.ts:6-20`
- Create: `src/features/benefits/value-options.ts`, `src/features/benefits/value-options.test.ts`
- Modify: `src/features/benefits/is-issuable.ts`, `src/features/benefits/is-issuable.test.ts`

**Interfaces:**

- Produces: `Benefit.valueOptionsCents?: number[]` (opcional NO TIPO por um release: resposta antiga pode não trazer), `valueTierCents?: number | null` (deprecated); `CreateBenefitInput.valueOptionsCents: number[]`; `UpdateBenefitInput.valueOptionsCents?: number[]`; `BenefitSummary.valueOptionsCents?: number[]`; `IssueVoucherInput.valueCents?: number`.
  `valueOptionsOf(b: Pick<Benefit, 'valueOptionsCents' | 'valueTierCents'>): number[]` (lista, ou `[tier]`, ou `[]`); `formatValueOptions(cents: number[]): string` (`R$ 50,00 · R$ 100,00 · R$ 150,00`; `—` vazia); `formatValueRange(cents: number[]): string` (`R$ 50,00 a R$ 150,00`; um só → o valor); `isSingleValue(cents: number[]): boolean`.

- [ ] **Step 1: Write the failing tests**

`value-options.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import {
  formatValueOptions,
  formatValueRange,
  isSingleValue,
  valueOptionsOf,
} from './value-options'

describe('valueOptionsOf', () => {
  it('prefere a lista; cai para o tier deprecated; vazio sem nenhum', () => {
    expect(valueOptionsOf({ valueOptionsCents: [5000, 10000], valueTierCents: null })).toEqual([
      5000, 10000,
    ])
    expect(valueOptionsOf({ valueTierCents: 5000 })).toEqual([5000])
    expect(valueOptionsOf({ valueTierCents: null })).toEqual([])
    expect(valueOptionsOf({})).toEqual([])
  })
})

describe('formatValueOptions', () => {
  it('lista separada por ponto; vazia é travessão', () => {
    expect(formatValueOptions([5000, 10000, 15000])).toBe('R$ 50,00 · R$ 100,00 · R$ 150,00')
    expect(formatValueOptions([])).toBe('—')
  })
})

describe('formatValueRange', () => {
  it('faixa para vários, valor único para um', () => {
    expect(formatValueRange([5000, 15000])).toBe('R$ 50,00 a R$ 150,00')
    expect(formatValueRange([5000])).toBe('R$ 50,00')
  })
})

describe('isSingleValue', () => {
  it('só com exatamente um', () => {
    expect(isSingleValue([5000])).toBe(true)
    expect(isSingleValue([])).toBe(false)
    expect(isSingleValue([5000, 10000])).toBe(false)
  })
})
```

`is-issuable.test.ts` — substituir os casos de `valueTierCents` por:

```ts
it('aceita lista não vazia; recusa vazia (a API responde VOUCHER_VALUE_* ou 422 na emissão)', () => {
  expect(isIssuable({ valueOptionsCents: [5000], establishment, establishmentId: null })).toBe(true)
  expect(isIssuable({ valueOptionsCents: [], establishment, establishmentId: null })).toBe(false)
})
it('resposta antiga só com valueTierCents continua emissível', () => {
  expect(isIssuable({ valueTierCents: 5000, establishment, establishmentId: null })).toBe(true)
  expect(isIssuable({ valueTierCents: null, establishment, establishmentId: null })).toBe(false)
})
```

- [ ] **Step 2: Run tests to verify they fail** — `npm test -- value-options is-issuable`.

- [ ] **Step 3: Implementation**

`value-options.ts`:

```ts
import { formatCentsBRL } from '../../lib/format'
import type { Benefit } from './types/benefit.types'

/** A lista de valores (spec 2026-10-01 §7.1). Resposta antiga (só `valueTierCents`) vira lista de um — por um release. */
export function valueOptionsOf(
  b: Partial<Pick<Benefit, 'valueOptionsCents' | 'valueTierCents'>>,
): number[] {
  if (b.valueOptionsCents && b.valueOptionsCents.length > 0) return b.valueOptionsCents
  return b.valueTierCents != null ? [b.valueTierCents] : []
}

export function isSingleValue(cents: number[]): boolean {
  return cents.length === 1
}

export function formatValueOptions(cents: number[]): string {
  return cents.length === 0 ? '—' : cents.map((c) => formatCentsBRL(c)).join(' · ')
}

export function formatValueRange(cents: number[]): string {
  if (cents.length === 0) return '—'
  if (cents.length === 1) return formatCentsBRL(cents[0])
  return `${formatCentsBRL(cents[0])} a ${formatCentsBRL(cents[cents.length - 1])}`
}
```

`is-issuable.ts`: `hasValue = valueOptionsOf(benefit).length > 0`; assinatura `Pick<Benefit, 'valueOptionsCents' | 'valueTierCents' | 'establishment' | 'establishmentId'>` com os dois opcionais; reescrever o docblock (a API recusa com `VOUCHER_VALUE_REQUIRED`/`NOT_ALLOWED` na emissão; lista vazia é dado legado).

Tipos e `IssueVoucherInput.valueCents?: number` com docblock: "O valor escolhido entre `valueOptionsCents` do benefício. Obrigatório quando há vários (422 `VOUCHER_VALUE_REQUIRED`); com um só, omitir."

- [ ] **Step 4: Run tests to verify they pass** — `npm test -- value-options is-issuable` e `npm run build` (os tipos mudaram; corrigir os usos de `valueTierCents` que o `tsc` apontar, nas páginas — eles são as Tasks 3–4; aqui só o mínimo para compilar, p.ex. `?? null`).

- [ ] **Step 5: Commit** — `feat(benefits): tipos e regras da lista de valores (PP-215)`

---

### Task 3: Catálogo de benefícios com lista editável (PP-215)

**Files:**

- Create: `src/features/benefits/components/ValueOptionsField.tsx`, `src/features/benefits/components/ValueOptionsField.test.tsx`
- Create: `src/features/benefits/parse-value-input.ts`, `src/features/benefits/parse-value-input.test.ts`
- Modify: `src/pages/Benefits.tsx:31-60,105-140,175-250,278-287,530-544`

**Interfaces:**

- Produces: `parseBrlToCents(text: string): number | null` (`"50,00"`→5000, `"50"`→5000, `"abc"`/`"0"`→`null`); `<ValueOptionsField value={number[]} onChange={(cents: number[]) => void} />` — input "R$" + botão "Adicionar"; lista com remover; recusa repetido e ≤ 0 com `notify.error` e não altera a lista; mantém crescente. `BenefitFormData.valueOptionsCents: number[]`.

- [ ] **Step 1: Write the failing tests**

`parse-value-input.test.ts`:

```ts
import { describe, expect, it } from 'vitest'
import { parseBrlToCents } from './parse-value-input'
describe('parseBrlToCents', () => {
  it('vírgula e ponto decimais, inteiro, espaços', () => {
    expect(parseBrlToCents('50,00')).toBe(5000)
    expect(parseBrlToCents('50.5')).toBe(5050)
    expect(parseBrlToCents(' 50 ')).toBe(5000)
  })
  it('zero, negativo e lixo → null', () => {
    expect(parseBrlToCents('0')).toBeNull()
    expect(parseBrlToCents('-5')).toBeNull()
    expect(parseBrlToCents('abc')).toBeNull()
    expect(parseBrlToCents('')).toBeNull()
  })
})
```

`ValueOptionsField.test.tsx`:

```tsx
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ValueOptionsField } from './ValueOptionsField'

vi.mock('../../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn() },
}))
import { notify } from '../../../components/@core/CustomToast'

describe('ValueOptionsField', () => {
  it('adiciona em ordem crescente e remove', async () => {
    const onChange = vi.fn()
    render(<ValueOptionsField value={[10000]} onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Novo valor (R$)'), '50,00')
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    expect(onChange).toHaveBeenLastCalledWith([5000, 10000])
  })

  it('recusa repetido e zero sem alterar a lista', async () => {
    const onChange = vi.fn()
    render(<ValueOptionsField value={[5000]} onChange={onChange} />)
    await userEvent.type(screen.getByLabelText('Novo valor (R$)'), '50')
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    await userEvent.clear(screen.getByLabelText('Novo valor (R$)'))
    await userEvent.type(screen.getByLabelText('Novo valor (R$)'), '0')
    await userEvent.click(screen.getByRole('button', { name: 'Adicionar valor' }))
    expect(onChange).not.toHaveBeenCalled()
    expect(notify.error).toHaveBeenCalledTimes(2)
  })

  it('remove um valor', async () => {
    const onChange = vi.fn()
    render(<ValueOptionsField value={[5000, 10000]} onChange={onChange} />)
    await userEvent.click(screen.getByRole('button', { name: 'Remover R$ 50,00' }))
    expect(onChange).toHaveBeenLastCalledWith([10000])
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implementation**

`parse-value-input.ts`:

```ts
export function parseBrlToCents(text: string): number | null {
  const n = parseFloat(text.trim().replace(',', '.'))
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.round(n * 100)
}
```

`ValueOptionsField.tsx`: estado local `draft: string`; `add()` → `parseBrlToCents(draft)`; `null` → `notify.error('Valor inválido', 'Informe um valor maior que R$ 0,00.')`; já na lista → `notify.error('Valor repetido', 'Esse valor já está na lista.')`; senão `onChange([...value, cents].sort((a, b) => a - b))` e limpa o draft. Lista: `<ul>` com `formatCentsBRL(c)` e botão `aria-label={`Remover ${formatCentsBRL(c)}`}`. Input com `<label htmlFor="value-option-draft">Novo valor (R$)</label>`; botão "Adicionar valor". Classes dos inputs/botões iguais às do formulário atual de `Benefits.tsx`.

`Benefits.tsx`: `BenefitFormData.valueOptionsCents: number[]` (substitui a string); `emptyForm` com `[]`; `handleOpenEdit` com `valueOptionsOf(benefit)`; `handleSubmitForm` valida `form.valueOptionsCents.length > 0` (`notify.error('Informe ao menos um valor', 'O benefício precisa de pelo menos um valor possível.')`) e envia `valueOptionsCents`; `updateMutation` envia só `{ eligibleKinds }` (regra de 02/10, ver "Regra de edição de benefício"); no formulário, substituir o `<input>` "Valor de Face (R$)" por `<ValueOptionsField value={form.valueOptionsCents} onChange={(v) => setForm({ ...form, valueOptionsCents: v })} />` com label "Valores possíveis (R$)"; coluna "Valor" → `formatValueOptions(valueOptionsOf(row.original))` com `meta: { sortKey: 'valueOptionsCents' }`; `describeBenefitWriteError`: `VALUE_OPTIONS_INVALID` → `{ title: 'Lista de valores inválida', description: 'Informe ao menos um valor maior que R$ 0,00.' }` (remover `VALUE_TIER_NOT_POSITIVE`).

- [ ] **Step 4: Run tests to verify they pass** — `npm test -- ValueOptionsField parse-value-input Benefits` (atualizar `Benefits.test.tsx`: fixtures com `valueOptionsCents`, a coluna mostra a lista, o POST manda `valueOptionsCents`).

- [ ] **Step 5: Commit** — `feat(benefits): catálogo com lista de valores editável (PP-215)`

---

### Task 4: Seletor de valor na emissão (PP-215)

**Files:**

- Modify: `src/features/vouchers/components/IssueVoucherModal.tsx:36-98,246-280`
- Modify: `src/features/vouchers/issue-voucher-error.ts:49-60`
- Test: `src/features/vouchers/components/IssueVoucherModal.test.tsx`

**Interfaces:**

- Consumes: `valueOptionsOf`, `isSingleValue`, `formatValueRange`, `IssueVoucherInput.valueCents`.
- Produces: estado `pickedBenefit: Benefit | null` + `valueCents: number | null`; `canSubmit` exige `valueCents` quando `!isSingleValue(options)`; o POST leva `valueCents` só quando há vários; trocar de benefício zera `valueCents`.

- [ ] **Step 1: Write the failing tests** (no `IssueVoucherModal.test.tsx`; `BENEFICIO` passa a ter `valueOptionsCents: [15000]`; criar `BENEFICIO_VARIOS` com `[5000, 10000, 15000]`):

```tsx
it('benefício de um valor: sem seletor, POST sem valueCents', async () => {
  renderWithProviders(
    <IssueVoucherModal fixedBeneficiary={PJ} onClose={() => {}} onIssued={() => {}} />,
    { user: paganaUser({ memberships: UM_VINCULO }) },
  )
  await pickBenefit(BENEFICIO) // helper existente do spec que abre o combobox e escolhe
  expect(screen.queryByRole('radiogroup', { name: 'Valor do voucher' })).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'Emitir Voucher' }))
  expect(vi.mocked(issueVoucher)).toHaveBeenCalledWith(
    expect.not.objectContaining({ valueCents: expect.anything() }),
  )
})

it('vários valores: seletor obrigatório, sem pré-seleção; POST leva o escolhido', async () => {
  renderWithProviders(
    <IssueVoucherModal fixedBeneficiary={PJ} onClose={() => {}} onIssued={() => {}} />,
    { user: paganaUser({ memberships: UM_VINCULO }) },
  )
  await pickBenefit(BENEFICIO_VARIOS)
  const group = screen.getByRole('radiogroup', { name: 'Valor do voucher' })
  expect(
    within(group)
      .getAllByRole('radio')
      .every((r) => !(r as HTMLInputElement).checked),
  ).toBe(true)
  expect(screen.getByRole('button', { name: 'Emitir Voucher' })).toBeDisabled()
  await userEvent.click(within(group).getByLabelText('R$ 100,00'))
  await userEvent.click(screen.getByRole('button', { name: 'Emitir Voucher' }))
  expect(vi.mocked(issueVoucher)).toHaveBeenCalledWith(
    expect.objectContaining({ valueCents: 10000 }),
  )
})

it('trocar de benefício limpa o valor escolhido', async () => {
  renderWithProviders(/* idem */)
  await pickBenefit(BENEFICIO_VARIOS)
  await userEvent.click(screen.getByLabelText('R$ 100,00'))
  await pickBenefit(BENEFICIO)
  await pickBenefit(BENEFICIO_VARIOS)
  expect(screen.getByRole('button', { name: 'Emitir Voucher' })).toBeDisabled()
})

it('422 VOUCHER_VALUE_NOT_ALLOWED tem mensagem própria', async () => {
  vi.mocked(issueVoucher).mockRejectedValueOnce(
    new ApiError({ status: 422, code: 'VOUCHER_VALUE_NOT_ALLOWED', message: '' }),
  )
  // ...emitir...
  expect(notify.error).toHaveBeenCalledWith(
    'Valor fora da lista',
    expect.stringContaining('Escolha um dos valores'),
  )
})
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implementation**

Estado: `const [pickedBenefit, setPickedBenefit] = useState<Benefit | null>(null)` e `const [valueCents, setValueCents] = useState<number | null>(null)`; o `Combobox` do benefício ganha `onSelectItem={(b) => { setPickedBenefit(b); setValueCents(null) }}` e `onChange={(v) => { setBenefitId(v ?? ''); if (!v) { setPickedBenefit(null); setValueCents(null) } }}`. `const options = pickedBenefit ? valueOptionsOf(pickedBenefit) : []`; `const needsValue = options.length > 1`; `canSubmit = … && (!needsValue || valueCents !== null)`; `mutation.mutate({ …, ...(needsValue && valueCents !== null ? { valueCents } : {}) })`. `benefitLabel`: `${benefit.name} - ${formatValueRange(valueOptionsOf(benefit))}`. Abaixo do benefício:

```tsx
{
  needsValue && (
    <fieldset role="radiogroup" aria-label="Valor do voucher">
      <legend className="mb-2 block text-sm font-bold text-text-base">Valor do voucher</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((c) => (
          <label
            key={c}
            className={`cursor-pointer rounded-xl border px-4 py-2 text-sm font-bold ${valueCents === c ? 'border-primary text-primary' : 'border-border text-text-muted'}`}
          >
            <input
              type="radio"
              name="issue-value"
              className="sr-only"
              value={c}
              checked={valueCents === c}
              onChange={() => setValueCents(c)}
            />
            {formatCentsBRL(c)}
          </label>
        ))}
      </div>
      <p className="mt-1 text-[11px] text-text-muted">
        Este benefício tem mais de um valor possível; escolha o que vale para este voucher.
      </p>
    </fieldset>
  )
}
{
  pickedBenefit && !needsValue && options.length === 1 && (
    <p className="text-xs font-semibold text-text-muted">
      Valor do voucher: {formatCentsBRL(options[0])}
    </p>
  )
}
```

`issue-voucher-error.ts`: remover `BENEFIT_NOT_PRICED`; em `TITLED_ISSUE_ERRORS` acrescentar `VOUCHER_VALUE_REQUIRED: { title: 'Escolha o valor', description: 'Este benefício tem mais de um valor possível. Escolha um antes de emitir.' }` e `VOUCHER_VALUE_NOT_ALLOWED: { title: 'Valor fora da lista', description: 'Escolha um dos valores oferecidos por este benefício.' }`.

- [ ] **Step 4: Run tests to verify they pass** — `npm test -- IssueVoucherModal Vouchers Beneficiaries` e `npm run build`.

- [ ] **Step 5: Commit** — `feat(vouchers): seletor de valor na emissão (PP-215)`

---

### Task 5: Página `/vouchers/:idOrCode` (PP-226)

**Files:**

- Create: `src/components/detail/InfoRow.tsx`, `src/components/detail/MiniMetric.tsx` (movidos de `PartnerDetails.tsx:1729-1750`; `PartnerDetails` passa a importá-los)
- Create: `src/pages/VoucherDetails.tsx`, `src/pages/VoucherDetails.test.tsx`
- Modify: `src/routes.tsx:91` (rota), `src/components/list/DataTable.tsx` (`onRowClick?: (row: T) => void`), `src/pages/Vouchers.tsx` (navegação). `Beneficiaries.tsx` não lista vouchers e não ganhou navegação (conferido na implementação).
- Modify: `src/features/vouchers/types/voucher.types.ts` (`issuerCompany`, `salesUnit`, `consumedPeriod`), `src/features/vouchers/api/vouchers-api.ts` (`getVoucher` já existe)

**Interfaces:**

- Produces: rota `vouchers/:idOrCode` → `<VoucherDetails />` (sem guarda, como a lista); `DataTable.onRowClick`; `Voucher.issuerCompany?: { id: string; name: string }`, `salesUnit?: { id: string; name: string } | null`, `consumedPeriod?: string | null`.

- [ ] **Step 1: Write the failing test** (`VoucherDetails.test.tsx`, mock de `getVoucher`; `renderWithProviders` com `MemoryRouter initialEntries={['/vouchers/K7M2QX']}` — se o helper não aceitar `initialEntries`, acrescente a opção no `renderWithProviders`):

```tsx
it('mostra cabeçalho, cartões e ações conforme permissão', async () => {
  renderWithProviders(
    <Routes>
      <Route path="/vouchers/:idOrCode" element={<VoucherDetails />} />
    </Routes>,
    { user: paganaUser({ memberships: UM_VINCULO }), initialEntries: ['/vouchers/K7M2QX'] },
  )
  expect(await screen.findByText('K7M2QX')).toBeInTheDocument()
  expect(screen.getByText('Reservado')).toBeInTheDocument()
  expect(screen.getByText('R$ 100,00')).toBeInTheDocument() // valor oficial
  expect(screen.getByText('R$ 50,00 · R$ 100,00 · R$ 150,00')).toBeInTheDocument() // lista do benefício
  expect(screen.getByText('SALINAS PREMIUM RESORT')).toBeInTheDocument()
  expect(screen.getByText('2026-10')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /PDF/ })).toBeInTheDocument()
})

it('404 → "Voucher não encontrado." com link para a lista; erro → tentar novamente', async () => {
  /* como implementado: a página fica, não redireciona */
})

it('parceiro sem canIssueVouchers não vê PDF nem reenvio', async () => {
  /* user sem a flag */
})
```

`Vouchers.test.tsx`: clicar na linha navega para `/vouchers/<id>` (asserir com `useLocation` num elemento sentinela ou `MemoryRouter` + rota de destino com texto).

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implementation**

`DataTable.tsx`: prop `onRowClick?: (row: T) => void`; no `<tr>` do corpo: `onClick={onRowClick ? () => onRowClick(row.original) : undefined}` e `className` com `cursor-pointer hover:bg-input/40` quando definido. Botões das células já fazem `e.stopPropagation()` onde precisam (copiar código, ações) — conferir e acrescentar onde faltar.

`VoucherDetails.tsx` (esqueleto; o estilo copia `PartnerDetails`):

```tsx
export function VoucherDetails() {
  const { idOrCode = '' } = useParams<{ idOrCode: string }>()
  const { isPagana, hasPermission, hasAnyPermission } = usePermission()
  const canIssue = hasPermission('canIssueVouchers')
  const voucherQuery = useQuery({ queryKey: queryKeys.vouchers.detail(idOrCode), queryFn: () => getVoucher(idOrCode), enabled: Boolean(idOrCode) })
  const [emailModal, setEmailModal] = useState(false)

  if (voucherQuery.isPending) return <p className="p-10 text-center font-bold text-text-muted">Carregando voucher...</p>
  // Como implementado: 404 NÃO redireciona; mostra "Voucher não encontrado." com link "Voltar para vouchers".
  if (voucherQuery.error instanceof ApiError && voucherQuery.error.status === 404) return (/* "Voucher não encontrado." + <Link to="/vouchers"> */)
  if (voucherQuery.isError || !voucherQuery.data) return (/* bloco de erro igual ao de PartnerDetails */)

  const v = voucherQuery.data
  const badge = VOUCHER_STATUS_BADGE[v.status]
  const options = v.benefit ? valueOptionsOf(v.benefit) : []
  const renderable = v.status === 'ISSUED' || v.status === 'AVAILABLE'
  const canSeeStatement = hasAnyPermission(['canViewPartnerStatementPage', 'canReviewStatements'])

  return (
    <div className="flex flex-col gap-6 md:gap-8 ...">
      <header> <Link to="/vouchers">← Voltar para vouchers</Link>
        {/* hero: Ticket icon, StatusBadge, <h1>{v.code}</h1> + botão copiar, valor oficial formatCentsBRL(v.valueSnapshotCents), origem VOUCHER_ORIGIN_LABELS[v.origin] */}
        {/* ações: canIssue → PDF (disabled !renderable, downloadVoucherPdf) e Reenviar e-mail (abre o mesmo modal de Vouchers.tsx — extrair para `features/vouchers/components/SendVoucherEmailModal.tsx` nesta task) */}
      </header>
      <section className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-1 flex flex-col gap-6">
          <Card title="Benefício"> InfoRow Gift nome; InfoRow Building2 estabelecimento; lista: options.map → MiniMetric com destaque quando c === v.valueSnapshotCents </Card>
          <Card title="Beneficiário"> InfoRow nome; tipo (BENEFICIARY_KIND_LABELS); e-mail se vier </Card>
        </div>
        <div className="xl:col-span-2 flex flex-col gap-6">
          <Card title="Emissão"> origem; issuerCompany.name; salesUnit?.name ?? '—'; formatDateTime(issuedAt); validade formatDate(expiresAt) </Card>
          <Card title="Consumo"> formatDateTime(consumedAt) ?? 'Ainda não consumido'; establishment.name; consumedPeriod em TEXTO, sem link (como implementado: não há rota de extrato por período no router desta Web; o link da spec fica para quando ela existir) </Card>
          {/* Task 6 pendura as seções aqui */}
        </div>
      </section>
    </div>
  )
}
```

`routes.tsx`: `<Route path="vouchers/:idOrCode" element={<VoucherDetails />} />` logo após `vouchers`. `Vouchers.tsx`: `onRowClick={(v) => navigate(`/vouchers/${v.id}`)}` e o código vira `<Link to={`/vouchers/${v.id}`}>`.

- [ ] **Step 4: Run tests to verify they pass** — `npm test -- VoucherDetails Vouchers PartnerDetails` e `npm run build`.

- [ ] **Step 5: Commit** — `feat(vouchers): página de detalhe do voucher (PP-226)`

---

### Task 6: Seções Linha do tempo, Envios e TSE (PP-227)

**Files:**

- Modify: `src/features/vouchers/types/voucher.types.ts` (tipos das três seções), `src/features/vouchers/api/vouchers-api.ts` (`getVoucherTimeline`, `getVoucherNotifications`, `getVoucherTse`), `src/lib/query/query-keys.ts` (`vouchers.timeline/notifications/tse`)
- Create: `src/features/vouchers/components/VoucherTimeline.tsx`, `VoucherNotificationsTable.tsx`, `VoucherTseCard.tsx`, e `src/features/vouchers/hooks/use-optional-section.ts` (+ `.test.ts`)
- Create: `src/features/vouchers/timeline-labels.ts` (+ `.test.ts`)
- Modify: `src/pages/VoucherDetails.tsx`, `src/pages/VoucherDetails.test.tsx`

**Interfaces:**

- Produces (tipos espelhando os DTOs da API):

```ts
export type TimelineKind =
  | 'ISSUED'
  | 'READ'
  | 'RESERVED'
  | 'CONSUMED'
  | 'CONSUMPTION_REATTRIBUTED'
  | 'REVERTED'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'REJECTED'
export interface TimelineItem {
  kind: TimelineKind
  occurredAt: string
  recordedAt: string | null
  actor: { id: string; name: string | null } | null
  establishmentId: string | null
  method: 'QR' | 'CODE' | 'MANUAL' | null
  offline: boolean | null
  outcome: string | null
  reason: string | null
  details: Record<string, unknown> | null
  superseded: boolean
}
export interface VoucherTimeline {
  items: TimelineItem[]
  truncated: boolean
}
export interface VoucherNotification {
  id: string
  notificationId: string
  channel: 'EMAIL' | 'WHATSAPP'
  template: string
  recipient: string
  recipientSource: string | null
  status: 'SENT' | 'FAILED' | 'SKIPPED_NO_CONTACT' | 'SKIPPED_DISABLED'
  detail: string | null
  providerRef: string | null
  attemptedAt: string
  requestedBy: { id: string; name: string | null } | null
}
export type TseState = 'MIRRORED' | 'WRITTEN' | 'PENDING' | 'SKIPPED' | 'FAILED' | 'NOT_APPLICABLE'
export interface VoucherTseInfo {
  state: TseState
  source: { system: string; sourceId: string; syncVersion: number } | null
  issuanceWrite: {
    requestedAt: string
    settledAt: string | null
    applied: boolean | null
    tseId: string | null
    error: string | null
    skippedReason: string | null
  } | null
  consumptionWriteback: {
    requestedAt: string
    settledAt: string | null
    applied: boolean | null
    error: string | null
  } | null
}
```

`useOptionalSection<T>(key, fetcher)` → `{ status: 'loading' | 'hidden' | 'error' | 'ready'; data?: T; retry() }` — 403 e 404 viram `hidden` (404 = voucher fora do escopo do perfil, ou rota ausente numa API velha), outros erros `error`. `TIMELINE_KIND_LABELS`, `TSE_STATE_LABELS`, `NOTIFICATION_STATUS_LABELS` em pt-BR.

- [ ] **Step 1: Write the failing tests**

`use-optional-section.test.ts`: fetcher que rejeita com `ApiError({ status: 403 })` ou `404` → `hidden`; com 500 → `error`; resolve → `ready` com data.

`timeline-labels.test.ts`: cada `TimelineKind` tem rótulo; `CANCELLED` com `reason: 'TSE_REVERSED'` lê "Cancelado — estornado no TSE"; `REJECTED` com `outcome: 'EXPIRED'` lê "Recusado — expirado".

`VoucherDetails.test.tsx`:

```tsx
it('mostra as três seções quando os três endpoints respondem 200', async () => {
  /* mocks resolvem; asserir headings "Linha do tempo", "Envios", "TSE" e um item por seção */
})
it('esconde a seção cujo endpoint responde 403, sem erro na tela', async () => {
  /* getVoucherNotifications rejeita 403 → não há "Envios" nem mensagem de erro */
})
it('avisa quando a linha do tempo está truncada', async () => {
  /* truncated: true → aviso "Lista parcial: …" que não cita 500 (ver contrato do truncamento abaixo) */
})
```

- [ ] **Step 2: Run tests to verify they fail**

- [ ] **Step 3: Implementation**

`use-optional-section.ts`:

```ts
export function useOptionalSection<T>(
  queryKey: readonly unknown[],
  queryFn: () => Promise<T>,
  enabled = true,
) {
  const q = useQuery({ queryKey, queryFn, enabled, retry: false })
  if (q.isPending && enabled) return { status: 'loading' as const, retry: q.refetch }
  if (q.error instanceof ApiError && (q.error.status === 403 || q.error.status === 404))
    return { status: 'hidden' as const, retry: q.refetch }
  if (q.isError) return { status: 'error' as const, retry: q.refetch }
  return { status: 'ready' as const, data: q.data as T, retry: q.refetch }
}
```

`VoucherTimeline.tsx`: `<ol>` vertical; por item: ícone por `kind` (lucide: Ticket, Eye, Clock, CheckCircle2, RefreshCw, Undo2, CalendarX, Ban, AlertCircle), `formatDateTime(occurredAt)`, rótulo de `timeline-labels`, `actor?.name ?? actor?.id`, `method`, `offline && 'offline'`, `<details>` com `JSON.stringify(details)` quando houver; rodapé "Lista parcial: mostrando os eventos mais recentes, os marcos do voucher (emissão, expiração, cancelamento) e o consumo vigente; há registros anteriores omitidos." se `truncated`. A lista é renderizada na ordem da API, sem reordenar.

**Contrato do truncamento (catalog-apps PR #381, commit 83cbd61c; spec §3.2 da API).** Os campos não mudaram (`{ items, truncated }`), o significado sim:

- `truncated: true` = a lista PODE estar incompleta (mais de 500 itens, ou uma fonte — auditoria ou validações — bateu o teto de leitura). A lista é então a janela mais recente, sem buracos dentro dela, MAIS os itens fixados onde caírem: ISSUED, EXPIRED, CANCELLED e o consumo vigente (CONSUMED com `superseded: false`). No máximo 500 itens e possivelmente bem menos: a Web não supõe 500 em texto nenhum.
- Os marcos fixados podem ser bem mais antigos que o resto; a ordem exibida é a da API (por `occurredAt`, empates em ordem fixa por `kind`), e a Web não reordena (teste em `VoucherTimeline.test.tsx`).
- `occurredAt` de READ/RESERVED/CONSUMED/REJECTED é o relógio do aparelho LIMITADO ao recebimento no servidor (`recordedAt`): relógio adiantado aparece como `recordedAt`; atrasado aparece como veio. Por isso o consumo vigente se decide por `superseded`, nunca pela posição.
- "Emitido por": como o ISSUED é sempre mantido, o "—" com a nota "O evento de emissão não veio na linha do tempo." (só com `truncated: true` e sem ISSUED) é defesa para API anterior; não cita janela de 500. Sem truncar e sem ISSUED, o campo não aparece (não inventa emissor).
- Voucher consumido sem item de consumo na timeline pronta (`consumptionUnrecorded` em `VoucherDetails.tsx`). "Consumido" é decidido pelo STATUS (`status: 'CONSUMED'` ou `consumedAt`): o brinde espelhado do TSE já baixado nasce CONSUMED direto no `em.create`, sem `consume()`, com `consumedAt` e `consumedPeriod` null (`sync-issue-voucher.service.ts`), e não tem CONSUMED na timeline. Operador/Método/Conexão aparecem como "Não registrado/registrada"; "Consumido em" mostra "Não registrado" quando o status é consumido e a data é null ("Ainda não consumido" fica só para voucher não consumido). Nota:
  - `origin: 'TSE_SYNC'` SEM `consumedAt` (nasceu baixado), truncada ou não: "Nenhum consumo foi registrado nesta plataforma para este voucher (por exemplo, já baixado no TSE quando chegou aqui)." Ali não existe registro, então a variante "lista parcial" seria falsa.
  - com `consumedAt` (qualquer origem, inclusive TSE_SYNC consumido no balcão ou por `consumeFromTse`), ou lista truncada: "O registro deste consumo não veio na linha do tempo." — com " (lista parcial)" quando truncada. Truncada cobre a linha legada sem `consumingEventId` e a API anterior à fixação do vigente; com `consumedAt` e sem truncar é inalcançável com a API atual, mas "nenhum consumo registrado" ao lado da data seria contradição.
  - sem `consumedAt`, sem truncar e fora de TSE_SYNC: "Nenhum consumo foi registrado nesta plataforma para este voucher." (sem o exemplo do TSE).
  - A nota tem id estável (`useId`); as três linhas Operador/Método/Conexão são `role="group"` com `aria-label` = rótulo e `aria-describedby` = a nota (prop `describedBy` do `InfoRow`; sem ela, a linha segue `<div>` sem papel).
  - Os itens da linha do tempo levam `data-kind` (e `data-superseded` no substituído), atributos estáveis para os testes acharem o consumo vigente sem depender do primeiro texto "Consumido".
  - Nunca usa o ator de outro item (READ/REJECTED) como operador. Com a timeline em 403/404 (seção some) ou erro, nenhuma dessas linhas aparece: só com `ready`.
- Baixa feita no TSE e refletida aqui (`consumeFromTse`, tanto para o espelhado AVAILABLE baixado depois quanto para o voucher INTERNAL do write-through com link): o CONSUMED vem sem ator, `method: 'MANUAL'` e `offline: false`. Todo consumo de balcão grava o operador do token (`process-validation.service.ts`, `actorUserId: claims.sub`) e `consumeFromTse` é o único outro criador de `CONSUME`, então a assinatura "CONSUMED sem ator + MANUAL" identifica a baixa no TSE, sem depender da origem. Nesse caso: Operador "Não registrado", Método "Baixa no TSE", Conexão "Não se aplica (baixa no TSE)"; o item da linha do tempo lê "Consumido · Baixa no TSE". A regra é UMA função, `isTseBaixa` em `timeline-labels.ts`, com `describeConsumptionMethod` usada pelo cartão e pelo item (não há segunda cópia). Contrato do backend de que ela depende, citado no comentário da função e sem teste que o garanta deste lado: `process-validation.service.ts:199-210` grava `actorUserId: claims.sub` em todo consumo de balcão; `consumeFromTse` (`sync-issue-voucher.service.ts`) grava MANUAL sem ator; `restrictForPartner` (`voucher-timeline.ts`) só anonimiza ISSUED/REVERTED/EXPIRED/CANCELLED, então o CONSUMED chega ao parceiro com ator. Se um desses mudar, a Web passa a rotular consumo de balcão como baixa no TSE. Em qualquer CONSUMED vigente sem ator, Operador mostra "Não registrado" em vez de sumir; método e conexão de um CONSUMED sem ator que não é MANUAL aparecem como vieram.
- `currentConsumption` NÃO cai mais para um CONSUMED `superseded: true`: se a lista truncada só traz o substituído (linha legada sem `consumingEventId` cujo vencedor caiu da janela), não há consumo vigente na lista e o cartão mostra a ausência explícita com a nota "lista parcial", em vez de apresentar como vigente o operador que a linha do tempo rotula "Consumo substituído".
- Reenvio de e-mail: a rota é 202 e o `NotificationLog` é gravado depois pelo worker. O toast diz "Envio solicitado … aparece em "Envios" … em instantes"; o modal faz a recarga imediata e chama `onSent`, e o detalhe agenda mais duas invalidações de `notifications(voucher.id)` em 4 s e 12 s (`useScheduledInvalidation`, timers no componente da página porque o modal desmonta; cancelados ao desmontar, ao trocar de voucher ou ao reagendar). O `onSuccess` da mutation roda mesmo com o modal fechado ou a página desmontada, então o hook RECUSA agendar quando já desmontou ou quando o escopo do envio (o `v.id` passado por `onSent`) não é mais o atual — o 202 de A que chega com a página em B não agenda nada para A. O modal é guardado por ABERTURA: `emailModal = { id, nonce } | null`, com nonce novo (contador em ref) a cada clique em "Reenviar e-mail" e `key={nonce}` no modal, então cada abertura é uma instância nova. O `onClose` passado ao modal leva o nonce daquela abertura e só fecha se ele ainda é o atual: o fechamento manual (Cancelar/X/Esc) da instância atual funciona; o fechamento vindo do `onSuccess` de uma instância ANTIGA (o 202 do envio que foi feito antes de fechar o modal, ou antes de A→B→A) é ignorado e não fecha, nem apaga o texto de, um modal aberto depois — nem do mesmo voucher. O sucesso do envio da instância atual fecha normalmente. A mesma corrida existe na LISTA (`Vouchers.tsx`, mesmo modal, sem nonce): por isso o próprio `SendVoucherEmailModal` só chama `onClose` no `onSuccess` se a instância ainda está montada (`mounted` em ref, reativada no re-mount do StrictMode); toast, recarga imediata e `onSent` acontecem mesmo assim, porque o envio aconteceu. O nonce do detalhe continua, como segunda guarda. Cancelar/X/Esc continuam habilitados durante o envio (o token resolve a corrida sem piorar a UX). O estado é ZERADO quando o `idOrCode` muda (ajuste durante o render, comparando com o anterior): trocar de voucher fecha o modal e A→B→A não o reabre. O `onSent` agenda pelo VOUCHER, não pela abertura: o envio aconteceu, então "Envios" do voucher deve recarregar mesmo com o modal já fechado; o `forScope` do hook recusa quando a página já está em outro voucher ou desmontou. Testes com timers falsos determinísticos (sem `shouldAdvanceTime`; avanço explícito com `advanceTimersByTimeAsync` dentro de `act`), e o `QueryClient` de teste fixa `staleTime: 0` e `gcTime: Infinity`. Escolhido em vez de `refetchInterval`: não precisa decidir quando "a linha nova chegou" e termina sozinho.
- Caminhos da API (`vouchers-api.ts`, `voucherPath`): id/código vai com `encodeURIComponent` (detalhe, timeline, envios, TSE, reenvio, PDF). "." e ".." não têm codificação que os proteja (o URL resolve `%2e` como ponto), então são recusados como 404 sem chamar a API.

**Contrato do consumo vigente (catalog-apps PR #381, commit 01ec5941; spec §3.2 da API, ADR-0011).** Cada item da timeline traz `superseded: boolean`, `true` só no CONSUMED cujo consumo foi substituído por uma reatribuição (o deslocado, mantido para o registro); `false` em todos os outros. `occurredAt` de CONSUMED/REJECTED é sempre o relógio do aparelho, então o vencedor de uma reatribuição (leitura offline anterior) costuma ser o CONSUMED MAIS ANTIGO — "o último CONSUMED" não é o vigente.

- Operador/Método/Conexão do detalhe (`currentConsumption` em `VoucherDetails.tsx`): (1) o CONSUMED com `superseded` ≠ `true` (se houver mais de um — não deveria —, o de maior `occurredAt`); (2) sem ele (API anterior à fixação do vigente, ou linha legada sem `consumingEventId`), o CONSUMPTION_REATTRIBUTED mais recente; (3) senão, nenhum: um CONSUMED `superseded: true` nunca é tomado como vigente (sem item, o cartão mostra a ausência explícita com a nota de lista parcial — ver o item de `currentConsumption` acima). Não usa mais `consumedAt` para casar o item.
- Na linha do tempo, o CONSUMED com `superseded: true` lê "Consumo substituído" (`SUPERSEDED_CONSUMED_LABEL` em `timeline-labels.ts`), com a frase "Não é o consumo vigente…" em texto, ícone próprio e tom apagado (a cor só reforça o texto); o vigente segue "Consumido".
- Compatibilidade defensiva: a API anterior ao campo não o manda; `isSuperseded(item)` só considera `superseded === true` (e só em CONSUMED), então o item sem o campo conta como não substituído — o comportamento de antes, sem quebrar. O tipo declara o campo como obrigatório, espelhando o DTO.

`VoucherNotificationsTable.tsx`: tabela canal / template / destinatário / status (`StatusBadge`, tom por status) / data / detalhe (`detail`). Status desconhecido: rótulo cru e tom neutro. `recipient` vazio (envio automático sem registro) → "Não registrado". A coluna é "Detalhe" (o `detail` é o detalhe do provedor, também em envio bem-sucedido) e só leva tom de erro quando o status é FAILED. `VoucherTseCard` também cai para rótulo cru e tom neutro com `state` desconhecido. Na lista (`Vouchers.tsx`), voucher consumido sem `consumedAt` lê "Utilizado em: Não registrado", como o detalhe.

`VoucherTseCard.tsx`: `StatusBadge` com `TSE_STATE_LABELS[state]`; `MiniMetric`s com id do brinde, datas, erro. O rótulo da liquidação depende de `applied`, não só de `settledAt` (`settlementLabel`): `settledAt` + `applied: true` → "Emissão/Baixa concluída", ou "… concluída com aviso" quando vem `error` junto (o `succeeded` sem `tseId` de `settleGiftWrite`, que grava `error` e mantém `applied: true`; o badge segue WRITTEN e o texto aparece como "Aviso na emissão", não "Erro"); `settledAt` + `applied: false` → "… não aplicada" (na emissão é o FAILED de `deriveTseState`; na baixa é o no-op que o gav-tse responde quando o TSE já tinha baixado, disparado pelo `consumeFromTse`); `settledAt` com `applied` null → "… encerrada", sem afirmar resultado. Na API atual (`voucher-tse-info.ts`, catalog-apps 9d1b4693) uma emissão liquidada nunca é PENDING: `settledAt` com `applied` e `error` nulos (dead terminal) deriva FAILED, então o cartão mostra "Falhou" + "Emissão encerrada". Contra a API ANTIGA a mesma linha vinha PENDING e a Web mostra "Pendente" + "encerrada" (a Web só repete o `state`); é limitação da ordem de deploy, documentada em teste. Isso NÃO é resposta antiga: é o que o backend grava hoje para um comando que o gav-tse não conhece (404) — `settleLostGiftWrite`/`settleLost` em `tse-writeback-sweep.service.ts` liquidam com `error` e sem `applied` ("liquidado sem saber"); na emissão o badge é FAILED e o erro aparece ao lado. Sem `settledAt` → só "… solicitada". Emissão SKIPPED (liquidada, não aplicada, com `skippedReason`) mostra só "Emissão não enviada".

`VoucherDetails.tsx`: três `useOptionalSection` (`enabled: !!v`); renderizar cada `<Card>` só em `ready` (em `error`, um aviso curto com "Tentar novamente"; em `hidden`, nada).

- [ ] **Step 4: Run tests to verify they pass** — `npm test` completo e `npm run build`.

- [ ] **Step 5: Commit** — `feat(vouchers): seções de linha do tempo, envios e TSE no detalhe (PP-227)`

---

## Fora deste plano

- L8 (PP-218): remover `valueTierCents` dos tipos quando a API o retirar.
- L6 (PP-216): dicionário de erros do app.
- D7 (PP-228): UAT em staging com três perfis.
