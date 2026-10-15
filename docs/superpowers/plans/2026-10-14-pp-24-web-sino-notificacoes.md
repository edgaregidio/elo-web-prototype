# PP-24 (web) — sino, página e preferências de notificações: plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** entregar PP-91 em `pagana-voucher-web` na branch `feat/pp-91-sino-notificacoes` ← `release/pp-24-notificacoes`.

**Architecture:** feature `src/features/notifications/` no padrão das vizinhas (api + types + hooks + components), sino no `Navbar` do shell PP-98, página `/notificacoes` com `useListState` + `DataTable`, contador por polling leve do TanStack Query.

**Tech Stack:** React 19, react-router-dom 7, TanStack Query 5 / Table 9, Tailwind 4, headlessui 2, lucide-react, vitest + testing-library + msw. Node 22.

**Spec:** `/home/lucas/www/pagana-catalog-apps/docs/superpowers/specs/2026-10-14-pp-24-notificacoes-in-app-web-push-design.md` (seções 2.5 e 3). O backend ainda não está mergeado: os testes mockam `apiRequest`/msw conforme o contrato da §2.5.

## Global Constraints

- Toda rota nova de API ganha um `op` em `src/lib/errors/operations.ts` e mensagens em `operationMessages.ts`; nunca inventar código de erro do backend (CLAUDE.md/AGENTS.md, mantidos idênticos; os 5 arquivos de erros são byte-idênticos ao app, não alterar).
- `useMutation` com `onError` próprio leva `meta: { skipGlobalErrorToast: true }`.
- `import type` para tipos (`verbatimModuleSyntax`); typecheck é `npx tsc -b`.
- Tailwind puro, sem UI kit; estado de lista na URL; pt-BR em todos os textos.
- Sem elemento decorativo: `Navbar.test.tsx` já proíbe e deve continuar verde.
- Gate: `npm run lint && npm test && npm run build`.
- Commits pequenos em pt-BR (`feat(notifications): … (PP-91)`), com `Co-Authored-By: Claude Fable 5.1 <noreply@anthropic.com>`.

## Review Focus

1. Painel aberto com 0 não lidas e lista vazia: mostra o estado vazio, não erro.
2. `unreadCount` inicial do `/auth/me` vale até o primeiro poll; o badge nunca "pisca" zero.
3. "Marcar todas como lidas" enviando `before` = instante de abertura: um item que chegou depois continua não lido.
4. Clique num item cuja navegação é `null` (tipo desconhecido) só marca lida e não navega.
5. Usuário sem membership (`bare` layout) acessa `/notificacoes` e não vê o sino: a página funciona sem o shell completo.

---

### Task 1: API client, tipos, ops e query keys
**Files:** `src/features/notifications/api/notifications-api.ts` (+ `.test.ts`), `src/features/notifications/types/notification.types.ts`, `src/lib/errors/operations.ts`, `src/lib/errors/operationMessages.ts`, `src/lib/query/query-keys.ts`, `src/features/auth/types/auth.types.ts` (`notifications?: { unreadCount: number }`).
- [x] Teste no padrão `account-api.test.ts`: cada função chama `apiRequest` com path, método/body e `op` certos (`/notifications?unread=true&limit=10&offset=0`, `PATCH /notifications/:id/read`, `POST /notifications/read-all` com `{ before }`, `GET/PUT /notifications/preferences`).
- [x] Implementar; commit `feat(notifications): cliente da API da caixa de notificações (PP-91)`.

### Task 2: `formatRelative` e `linkFor`
**Files:** `src/lib/format.ts` (+ `format.test.ts`), `src/features/notifications/link-for.ts` (+ `.test.ts`).
- [x] Testes: `formatRelative(iso, now)` → "agora", "há 5 min", "há 2 h", "ontem", "há 3 dias", data curta após 7 dias; `linkFor` conforme spec §3 para todos os tipos, incluindo `null`.
- [x] Commit `feat(notifications): tempo relativo e destino por tipo (PP-91)`.

### Task 3: contador e sino
**Files:** `src/features/notifications/hooks/use-unread-count.ts`, `hooks/use-mark-read.ts` (mutations otimistas com rollback e invalidação de `notifications.all`), `components/NotificationBell.tsx` (+ `.test.tsx`), `src/components/@core/Navbar.tsx` (+ `Navbar.test.tsx`), `src/components/@core/AccountMenu.tsx` (item "Notificações").
- [x] Testes com `QueryClientProvider` + `apiRequest` mockado: badge com N e `99+`; `aria-label`; lista de 10; clique marca lida e navega (`MemoryRouter`); erro mostra "Tentar de novo"; dois usuários mockados (troca de `user.id` no `AuthContext` mock e `queryClient.clear()`) não compartilham itens; `refetchInterval` 60 s configurado (`queryClient.getQueryCache().find(...).options.refetchInterval`).
- [x] Commit `feat(notifications): sino com contador e painel no cabeçalho (PP-91)`.

### Task 4: página `/notificacoes`
**Files:** `src/pages/Notifications.tsx` (+ `.test.tsx`), `src/routes.tsx` (rota ao lado de `conta`), `src/features/notifications/components/NotificationTypeIcon.tsx`, `components/NotificationPreferences.tsx` (+ test).
- [x] Testes: quick filter `status` reflete na URL (`?status=nao-lidas`), paginação, seleção múltipla chama `markRead` por item, estado vazio, aba Preferências mostra matriz, `IN_APP` bloqueado quando `locked`, `PUSH` desabilitado na web, `PUT` com os itens alterados.
- [x] Commit `feat(notifications): página de notificações com filtros e preferências (PP-91)`.

### Task 5: gate e PR
- [x] `npm run lint && npm test && npm run build`.
- [x] Push; PR `feat/pp-91-sino-notificacoes` → `release/pp-24-notificacoes`, título `Lê notificações no sino e na página de notificações (PP-91)`, corpo no padrão do repo, dependência explícita da PR da API (PP-89).
- [ ] PR `release/pp-24-notificacoes` → `main`, título `PP-24 (release) :: Notificações no sino e na página (web)`.
