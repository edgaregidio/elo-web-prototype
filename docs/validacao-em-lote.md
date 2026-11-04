# Validação em lote (`/parceiro/validar/lote`)

O caixa lê vários QR em sequência, confere a fila e confirma uma vez: um único
`POST /validations` com até 100 eventos `CONSUME`. A rota exige as mesmas permissões
de `/parceiro/validar` (`src/features/partner/partner-routes.ts`) e só existe com
`VITE_PARTNER_WEB` ligada. Cards: PP-741 a PP-746 (épico PP-511).

## Arquivos

| Peça                                | Arquivo                                                  |
| ----------------------------------- | -------------------------------------------------------- |
| Página                              | `src/pages/parceiro/ValidarLote.tsx`                     |
| Store da fila (`sessionStorage`)    | `src/features/validation/batch/batch-queue-store.ts`     |
| Lista da fila                       | `src/features/validation/batch/BatchQueue.tsx`           |
| Rodapé (contagem, total, confirmar) | `src/features/validation/batch/BatchFooter.tsx`          |
| Montagem do corpo do lote           | `src/features/validation/batch/build-batch-events.ts`    |
| Baixa em lote (mutation)            | `src/features/validation/batch/use-consume-batch.ts`     |
| Resultado item a item               | `src/features/validation/batch/BatchResult.tsx`          |
| Textos e prazos da tela             | `src/features/validation/batch/batch-messages.ts`        |
| Chamada HTTP                        | `consumeBatch` em `src/features/validation/api/validations-api.ts` |
| Política de falha                   | `src/features/validation/validation-failure-policy.ts`   |
| Limpeza no fim de sessão            | `onSessionEndCleanup` em `src/lib/list-state-storage.ts` |

## Fila

- Cada QR lido passa pelo `READ` (`useReadVoucher`). Só `SUCCESS` entra; a recusa vira um
  aviso compacto de 5 s e a leitura segue com o foco no campo.
- A duplicata é por `voucher.id` ("Já está na fila"). Código digitado é recusado: o lote
  aceita só QR.
- Limite de 100 (`BATCH_LIMIT`, o `VALIDATION_BATCH_LIMIT` da API). A partir de 50
  (`BATCH_WARNING_AT`) a página avisa; aos 100 o campo de leitura é bloqueado até confirmar.
  O hook também recusa localmente mais de 100, sem chamar a API.
- Rodapé: contagem para todo perfil; "Total" só com `canViewMonthlyHistory`, somado em
  centavos inteiros (`summarizeBatch`) e só calculado com a permissão. Cortesias
  (`quantitative_reference`) são contadas e não somadas.

## Chaves de idempotência

- Cada item recebe a sua `idempotency_key` ao entrar na fila e a mantém até o fim. A
  confirmação **nunca** gera chave (`buildBatchEvents` é pura).
- O `occurred_at` é fixado no primeiro envio do item (`markSending`) e reaproveitado no
  reenvio: o corpo precisa ser idêntico para a API reconhecer o replay (`replayed: true`).
- A resposta é casada com a fila por posição.

## Resultado e reenvio

- Após a confirmação, cada item vai para "Validados" (`SUCCESS`, inclusive `replayed`) ou
  "Recusados" (demais `outcome`, com o texto de `outcomes.ts`). A recusa é definitiva.
- "Concluir" remove os itens respondidos (`clearResolved`), invalida
  `PARTNER_TODAY_QUERY_KEY` e devolve o foco ao campo.

## Estado de incerteza

- Queda de rede, 5xx ou resposta ilegível no `POST` (`mayHaveBeenRecorded`) marcam todos os
  itens enviados como `uncertain` ("Pode ter sido registrado. Reenvie para conferir — não
  é consumido duas vezes"). Resposta mais curta que o lote deixa o item sem resposta
  também `uncertain`.
- 429, 403, 400, 413 e o 409 `IDEMPOTENCY_KEY_CONFLICT` provam que nada foi gravado:
  os itens voltam a `queued`, com as mesmas chaves.
- "Tentar novamente os pendentes" reenvia só os `uncertain`, com as chaves e o
  `occurred_at` originais.
- Enquanto houver item `uncertain`, "Remover" desse item e "Limpar fila" pedem confirmação
  que explica o risco.

## Restauração e limpeza

- A fila fica em `sessionStorage` (`batch-queue:<establishmentId>`) com `version`,
  `userId`, `establishmentId`, `savedAt` e `items`. Qualquer falha de leitura/escrita é
  engolida: sem storage a página funciona, só não sobrevive a um refresh.
- Ao abrir a página, a fila só é restaurada se for da versão atual do esquema, do mesmo
  usuário e estabelecimento e de menos de 12 h (`BATCH_QUEUE_MAX_AGE_MS`; `savedAt` se
  renova a cada mudança). Restaurada: aviso "Restauramos n vouchers lidos antes de
  recarregar a página; confira antes de confirmar". Fora da validade: descartada, com aviso.
- Um item que estava `sending` no refresh volta `uncertain`, nunca `queued`.
- Fim de sessão (`clearTokens` com qualquer motivo, `logoutAndReset`, e a aba que segue o
  fim de sessão de outra aba) chama `clearStoredListStates`, que dispara
  `onSessionEndCleanup`: apaga as chaves `batch-queue:*` e descarta a cópia em memória.
  O próximo login começa com a fila vazia.
