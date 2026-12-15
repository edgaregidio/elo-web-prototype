# Dados Fictícios e API Mock (`src/mocks/`)

Esta pasta simula o backend completo do **Pagana Voucher Web** em memória, permitindo rodar e explorar todas as telas do portal (Central GAV e Área do Parceiro) sem precisar de servidor backend.

## Como ativar/desativar

No arquivo `.env` na raiz de `pagana-voucher-web`:

```env
VITE_USE_MOCKS=true
VITE_PARTNER_WEB=true
```

Para voltar a usar um backend real, mude `VITE_USE_MOCKS=false` (ou remova a variável).

## Contas de demonstração (qualquer senha funciona)

| Perfil | E-mail | Área |
| --- | --- | --- |
| **Administrador GAV** (acesso total) | `admin@gav.com.br` | Portal Central GAV (`/`) |
| **Gestor do Parceiro** (Restaurante Sabor da Praia) | `parceiro@gav.com.br` | Área do Parceiro (`/parceiro`) |
| **Analista Financeiro** | `financeiro@gav.com.br` | Portal Central GAV (Financeiro/Relatórios) |

> Qualquer outro e-mail válido digitado no login também entra automaticamente como Administrador GAV.

## Estrutura da pasta

- `data/` — **Todos os dados fictícios** separados por domínio (`vouchers.data.ts`, `establishments.data.ts`, `statements.data.ts`, `users.data.ts`, `companies.data.ts`, `benefits.data.ts`, `beneficiaries.data.ts`, `exceptions.data.ts`, `account.data.ts`, `notifications.data.ts`, `audit.data.ts`, `sync.data.ts`).
- `handlers/` — Simuladores de cada grupo de rotas REST (suportam filtros, paginação, ordenação, criação, edição, cancelamento, transições de extrato, validação de voucher e downloads PDF/XLSX).
- `utils/` — Utilitários de JWT mock, paginação e respostas HTTP/Blob.
- `router.ts` e `index.ts` — Interceptador de `fetch` (e `XMLHttpRequest` para uploads simulados).
