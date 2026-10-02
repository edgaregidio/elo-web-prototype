# E2E do fechamento mensal em lote (PP-70 API + PP-73 web)

Cobre as tasks 5.1–5.4 de `openspec/changes/fechamento-mensal-em-lote-v6` (workspace raiz).
Roteiro para rodar **localmente**, com o seed de desenvolvimento. Não usar em staging/produção.

## 0. Branches

| Repo | Branch |
|---|---|
| `pagana-catalog-apps` | `feat/pp-70-transicoes-em-lote` (já inclui PP-58, PP-57, export, PP-72 e PP-66) |
| `pagana-voucher-web` | `feat/pp-73-fechamento-mensal-web` |

```bash
git -C pagana-catalog-apps checkout feat/pp-70-transicoes-em-lote
git -C pagana-voucher-web  checkout feat/pp-73-fechamento-mensal-web
```

> Para testar junto com o ledger (PP-141/142), use `feat/pp-141-ledger-conta-parceiro` na API
> e `feat/pp-142-conta-parceiro-web` no web: contêm tudo daqui.

## 1. Subir o ambiente

```bash
# API (a partir da raiz do repo)
docker compose up -d db
cd apps/voucher-api
cp .env.example .env     # preencher VOUCHER_JWT_ACCESS_SECRET, VOUCHER_JWT_REFRESH_SECRET e as 3 VOUCHER_QR_*
pnpm migration:up
pnpm seed                # todas as contas usam a senha 12345678
pnpm start               # http://localhost:3002 (VOUCHER_PORT)

# Web
cd pagana-voucher-web
echo 'VITE_API_URL=http://localhost:3002' > .env.local   # o vite faz proxy de /api → API
npm run dev
```

Para o passo 5.3 ficar rápido, antes de subir a API você pode reduzir a janela do bloqueio
(o padrão é 5 erros em 15 min): `VOUCHER_APPROVAL_PASSWORD_RATE_LIMIT=3` no `.env`.
`VOUCHER_APPROVAL_PASSWORD_RATE_WINDOW_MS` controla a janela (padrão 900000).

## 2. Contas do seed

| Papel | Login | Senha | Serve para |
|---|---|---|---|
| GAV Central (revisa extratos) | `gav.central@example.com` | `12345678` | 5.1, 5.2, 5.3 |
| Superusuário Pagana | `pagana@pagana.com.br` | `12345678` | alternativa ao anterior |
| Admin de parceiro (sem `canReviewStatements`) | `partner.admin@example.com` | `12345678` | 5.4 |
| Operador de parceiro | `partner.operator@example.com` | `12345678` | 5.4 |

## 3. Tarefas

### 5.1 Fechar um mês de ponta a ponta
1. Entrar como `gav.central@example.com`, abrir **Financeiro → Fechamento** (`/financeiro/fechamento`).
2. Selecionar extratos em `SUBMITTED` → **Iniciar análise** em lote. Esperado: passam a `IN_REVIEW`; sem pedir senha.
3. Selecionar extratos em `IN_REVIEW` → **Aprovar**. O modal pede a conferência ("Confirmo que conferi, em cada nota, o CNPJ faturado e o valor") e **Sua senha** (`12345678`).
   Esperado: resposta com `succeeded` = quantidade de itens válidos; os extratos passam a `APPROVED`.
4. Incluir de propósito um extrato em status ilegal para `APPROVE` (ex.: um `SUBMITTED`) no mesmo lote.
   Esperado: os válidos aprovam; o ilegal volta com `STATEMENT_ILLEGAL_TRANSITION` e a tela o mostra, sem derrubar o lote.
5. Selecionar extratos `APPROVED` → **Marcar como paga**. Esperado: `PAID`; sem senha.
6. Conferir na auditoria (`GET /audit?entity=Statement&entityId=<id>` como `pagana@pagana.com.br`)
   uma linha `statement.approval_confirmed` com `passwordConfirmed: true` para cada aprovado,
   e **nenhuma senha** em resposta, log ou auditoria.

### 5.2 CNPJ faturado
1. Na tela, anotar o CNPJ faturado de um extrato (coluna "CNPJ faturado" e no modal de aprovação).
2. `GET /statements/<id>` deve devolver o **mesmo** `billedTo.cnpj`.
3. Depois de aprovar/pagar, repetir o `GET`: o CNPJ **não muda**.
4. Extrato sem CNPJ mostra "sem CNPJ" na tela; conferir que o servidor recusa faturar contra empresa sem CNPJ
   (PP-66). *Confirmar no seu banco quais extratos do seed já têm `billedTo`; se nenhum tiver, o 5.2
   exige fechar um mês novo para o CNPJ ser gravado.*

### 5.3 Senha errada e bloqueio
Como `gav.central@example.com`, tentar **Aprovar** um lote:

| Tentativa | Esperado |
|---|---|
| Senha em branco | 422 `APPROVAL_PASSWORD_REQUIRED`; modal **continua aberto**, seleção intacta; nenhum extrato muda |
| Senha errada | 422 `APPROVAL_PASSWORD_INVALID` (**422, não 401** — o web não pode deslogar); nada muda |
| Erros repetidos até o limite | 429 `APPROVAL_PASSWORD_LOCKED`, com o tempo restante na mensagem |
| Senha **correta** dentro da janela do bloqueio | continua 429 — é isso que torna o limite um limite |
| Outro usuário revisor (`pagana@pagana.com.br`) no mesmo endereço | continua aprovando normalmente (contado por usuário) |
| Aprovação com a senha certa antes do limite | não consome orçamento |

Em todos os casos de erro: nenhum evento `statement.status_changed` publicado e nenhum extrato alterado.
Também vale `PATCH /statements/{id}` com `{"action":"APPROVE"}` sem senha → 422 (a regra vale no unitário).

### 5.4 Usuário sem permissão de revisão
1. Entrar como `partner.admin@example.com` (e depois `partner.operator@example.com`).
2. Esperado: **não há item de menu** "Fechamento"; abrir `/financeiro/fechamento` direto redireciona.
3. Na API, `POST /statements/transitions` com o token desse usuário → 403, nenhum extrato muda.

## 4. Limites e validações do corpo (opcional, via Swagger em `/api-docs`)
`POST /statements/transitions` recusa com 400, sem mover nada: lista vazia, ids repetidos,
uuid inválido, mais de **100** ids, ação `SUBMIT`. `REJECT` sem motivo recusa a requisição inteira
(422) antes do primeiro item; com motivo, o mesmo motivo é gravado em todos os rejeitados.

## 5. Divergências entre o texto do ticket PP-70 e o implementado
Atualizar o Jira (ou registrar como decisão) antes de fechar o ticket:

| Ticket diz | Implementado |
|---|---|
| `PASSWORD_CONFIRMATION_REQUIRED/INVALID/LOCKED` | `APPROVAL_PASSWORD_REQUIRED/INVALID/LOCKED` |
| Senha errada → **401** | **422** (401 dispararia o refresh e o logout no front) |
| Contador próprio em `libs/cache` (`approval-password:<userId>`) | Bucket `approvalPassword` do rate limit, por usuário, configurável por env |
| `Retry-After` no bloqueio | Tempo restante só na mensagem (de propósito) |

## 6. Fora do escopo deste E2E (bloqueado por dependência externa)
- Envio/substituição da nota fiscal de dentro da tela (PP-67 → PP-63/61/62 e PP-104).
- Fila financeira por abas e navegação para a página do extrato (PP-104 → PP-98 → PP-51 → PP-47/PR #345).

## 7. Registro de execução
| Task | Resultado | Data | Observações |
|---|---|---|---|
| 5.1 | | | |
| 5.2 | | | |
| 5.3 | | | |
| 5.4 | | | |
