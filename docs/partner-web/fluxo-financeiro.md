# Fluxo financeiro da área do parceiro (web)

O que o administrador do estabelecimento faz com o extrato do mês em
`/parceiro/extratos/:id`, e o que cada permissão libera. Fonte da verdade do
backend: `apps/voucher-api/src/statement/statement-transitions.ts` e
`apps/voucher-api/src/account/partner-account.controller.ts` (repo
`pagana-catalog-apps`).

## Estados do extrato e quem transita cada um

Rótulos em `STATEMENT_STATUS_LABELS` (`src/features/statements/types/statement.types.ts`).

| Estado | Rótulo | Como chega aqui | Quem sai dele |
| --- | --- | --- | --- |
| `OPEN` | Aberto | Mês corrente, escrito pela projeção | Só o job de fechamento |
| `CLOSED` | Fechado | Job de fechamento | Só o job: `CLOSED → PENDING_ATTACHMENT`, sem ator humano |
| `PENDING_ATTACHMENT` | Pendente de anexo | Job de fechamento | **Parceiro** (`SUBMIT`) |
| `SUBMITTED` | Enviado | `SUBMIT` | **GAV** (`START_REVIEW`) |
| `IN_REVIEW` | Em análise | `START_REVIEW` | **GAV** (`APPROVE` ou `REJECT`) |
| `APPROVED` | Aprovado | `APPROVE` | **GAV** (`MARK_PAID`) |
| `REJECTED` | Rejeitado | `REJECT`, com motivo (até 1000 caracteres) | **Parceiro** (`SUBMIT` de novo) |
| `PAID` | Pago | `MARK_PAID` | — |

A área do parceiro só faz `SUBMIT`. Aprovar, rejeitar e marcar como pago ficam na
web da central. `SUBMIT` é legal a partir de `PENDING_ATTACHMENT` **e** de
`REJECTED`, e exige NF anexada; uma transição ilegal responde 409
`STATEMENT_ILLEGAL_TRANSITION` (outra pessoa já moveu o extrato).

## Envio da nota fiscal

`useStatementUpload` (`src/features/partner-area/statements/use-statement-upload.ts`):

1. `POST /uploads/presign` com `{ kind: 'STATEMENT_ATTACHMENT', contentType, sizeBytes, statementId }`.
2. `PUT` direto no storage, com o **mesmo** `Content-Type` do presign, por
   `XMLHttpRequest` (para o progresso: `uploadFileToPresignedUrl(url, file, { contentType, onProgress })`).
3. `POST /statements/:id/attachment` com `{ key }`.
4. `PATCH /statements/:id` com `{ action: 'SUBMIT' }`. A resposta é o `StatementDetail`
   novo e é gravada em `queryKeys.statements.detail(id)`; as listas de extrato são
   invalidadas.

Antes de qualquer chamada, `src/features/uploads/statement-attachment.ts` recusa
arquivo vazio, tipo fora de PDF/JPEG/PNG/WEBP (o tipo vem da extensão quando
`file.type` está vazio) e mais de 10 MiB.

Se o passo 3 passou e o 4 falhou, o anexo já está gravado: a tela mostra "Anexo
gravado, envio pendente" e "Repetir envio" refaz **só** o `SUBMIT`. Um 409
`STATEMENT_ILLEGAL_TRANSITION` também refaz o detalhe.

### Reenvio em `REJECTED`

É o mesmo fluxo ("Corrigir e enviar", com a confirmação "O arquivo anterior será
substituído."). O servidor guarda um único anexo: o novo substitui o anterior. O
motivo da recusa e o link do anexo antigo continuam na tela até o detalhe voltar
como `SUBMITTED`.

## Conta do parceiro: ausente ≠ zero

`GET /establishments/{id}/account?period` devolve as contagens sempre; os valores
(`currentBalanceCents`, `openingBalanceCents`, `creditsCents`, `debitsCents`,
`closingBalanceCents`) **só com permissão monetária — a chave não existe sem ela,
nunca vale zero**. Em `GET …/account/entries`, `balanceAfterCents` some do mesmo
jeito, e uma linha `quantitative` (cortesia) é contada, nunca somada.

Regras na tela:

- Nenhuma célula usa `?? 0`; cada célula de valor existe só se a **própria** chave veio.
- Saldo negativo é "Crédito da GAV", sem sinal.
- Nada é somado das linhas: saldo, entradas e saídas são os da API.
- `balanceAfterCents` ausente mostra "—".

## Flags que gateiam cada bloco

| Bloco | Flag | Sem a flag |
| --- | --- | --- |
| Rota `/parceiro/extratos` e `/parceiro/extratos/:id` | `canViewPartnerStatementPage` | Tela de acesso restrito (`RestrictedCard`); sem item no menu |
| Valores do extrato (`consumedTotalCents`, `exceptionsTotalCents`, `totalDueCents`) | `canViewMonthlyHistory` | Só as contagens, mais o aviso `TOTALS_REQUIRE_ADMIN` |
| Colunas de dinheiro e valores da conta do parceiro | `canViewMonthlyHistory` | Só contagens; a lista perde as colunas Valor e Saldo após |
| Enviar / reenviar a NF | `canAttachFilesToGav` | Sem botão nem campo; texto `ATTACH_REQUIRES_ADMIN` (`role="note"`) |
| Cards do mês e saldo no início (`/parceiro`) | `canViewPartnerStatementPage` **e** `canViewMonthlyHistory` | Nenhuma chamada a `/statements` ou `/account`; o bloco nem é renderizado |

"Ver histórico" e "ver extrato" são tratadas como sempre concedidas juntas.

Os textos de restrição estão em
`src/features/partner-area/statements/restriction-texts.ts`.
