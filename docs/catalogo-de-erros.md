# Catálogo de erros — mensagens em PT-BR

Como um erro da Voucher API vira o texto que o usuário lê. Vale para a Web
(PP-15) e para o App (PP-16), que compartilham a metade não específica de
operação.

Fonte da implementação: `src/lib/errors/`. A metade compartilhada com o App é
`src/lib/errors/sharedMessages.ts`, cuja **cópia canônica vive no repositório do
App** (`pagana-voucher-app/src/errors/sharedMessages.ts`) — uma mudança começa
por lá.

## Como a mensagem é escolhida

```
   erro de chamada de API
            │
            ▼
    ┌───────────────┐   sim   ┌──────────────────────┐
    │ tem `code`?   ├────────►│ camada 1: por código │
    └───────┬───────┘         └──────────────────────┘
            │ não / código desconhecido
            ▼
    ┌────────────────────┐  achou  ┌─────────────────────────────┐
    │ (operação, status) ├────────►│ camada 2: mensagem própria  │
    └───────┬────────────┘         └─────────────────────────────┘
            │ sem entrada
            ▼
    ┌───────────────┐   achou   ┌──────────────────────┐
    │ status HTTP   ├──────────►│ camada 3: por status │
    └───────┬───────┘           └──────────────────────┘
            │ status fora do catálogo
            ▼
    ┌──────────────────────────────────────────────┐
    │ camada 4: mensagem genérica — nunca o texto  │
    │ do backend, nunca string vazia               │
    └──────────────────────────────────────────────┘
```

Duas regras que sustentam o resto:

- **`code` antes de tudo.** É o único campo que o backend trata como estável.
  `apps/voucher-api/src/common/api-error.ts` diz literalmente *"branch on this,
  never on `message`"* — a prosa do backend pode ser reescrita sem aviso.
- **A operação, não a rota em texto.** A operação vem do call site como um union
  type, então o compilador cobra a cobertura. Casar `/statements/:id` com regex
  quebraria em silêncio quando a rota mudasse.

## O que esta change corrigiu aqui

`api-client.ts` construía o erro com `message: \`A API respondeu com status ${n}\``
e **nunca passava `code`**. Duas consequências:

1. o usuário lia o status HTTP como se fosse explicação;
2. `Beneficiaries.tsx` e `Vouchers.tsx` ramificavam em
   `err.code === 'BENEFIT_NOT_ELIGIBLE_FOR_KIND'` e **nunca disparavam** — a
   mensagem escrita para aquele caso era código morto. `src/lib/api/api-client.test.ts`
   fixa isso: rodado contra a versão anterior, ele falha.

## Camada 1 — códigos da API

Compartilhada com o App, idêntica.

| `code` | Mensagem |
|---|---|
| `SEGMENT_NOT_ISSUABLE` | Este benefício vale para um segmento inteiro, não para um estabelecimento específico, e por isso ainda não pode ser emitido. |
| `VALUE_TIER_NOT_POSITIVE` | O valor do benefício precisa ser maior que zero. |
| `BENEFIT_NOT_PRICED` | Este benefício ainda não tem valor definido no catálogo. Defina o valor antes de emitir. |
| `BENEFIT_NOT_ELIGIBLE_FOR_KIND` | Este benefício não pode ser emitido para esse tipo de beneficiário. Escolha outro benefício ou ajuste os tipos elegíveis. |
| `FORBIDDEN_ESTABLISHMENT` | Você não tem acesso a esse estabelecimento. |
| `ESTABLISHMENT_DEACTIVATED` | Este estabelecimento está desativado e não aceita novas emissões. |
| `ESTABLISHMENT_SCOPE_REQUIRED` | Seu usuário não está vinculado a nenhum estabelecimento. Peça ao GAV para fazer o vínculo. |
| `IDEMPOTENCY_KEY_CONFLICT` | Esta validação já foi registrada por outra origem. Refaça a leitura do código. |
| `EXCEPTION_ALREADY_ADJUDICATED` | Esta ocorrência já foi julgada e não pode ser alterada. Registre uma correção. |
| `SUPERSEDED_NOT_ADJUDICATED` | Só é possível corrigir uma ocorrência já julgada. Julgue a original antes. |
| `STATEMENT_ILLEGAL_TRANSITION` | Esta ação não é permitida na situação atual do extrato. Atualize para ver a situação mais recente. |
| `STATEMENT_ATTACHMENT_REQUIRED` | Anexe a nota fiscal antes de enviar o extrato. |
| `VOUCHER_NOT_RENDERABLE` | Este voucher não está mais válido, então não é possível gerar o comprovante. |
| `BENEFICIARY_HAS_NO_EMAIL` | Este beneficiário não tem e-mail cadastrado. Informe um endereço para enviar. |
| `GAV_ONLY_FLAG_ON_PARTNER` | Contas de parceiro não podem ter permissões exclusivas da GAV, nem pelo perfil nem por concessão. Nada foi gravado. |
| `PARTNER_PERMISSIONS_FIXED` | Contas de parceiro têm permissões fixas pelo perfil e não recebem concessões adicionais. |
| `PROFILE_ARCHIVED` | Este perfil foi arquivado e não pode ser atribuído. |
| `PROFILE_KIND_MISMATCH` | Este perfil não é compatível com o tipo desta conta. |

Dois códigos ficam no dicionário sem uso hoje: `EXCEPTION_ALREADY_ADJUDICATED` e
`SUPERSEDED_NOT_ADJUDICATED` pertencem ao módulo de ocorrências, que **ainda não
existe nesta aplicação**. Ficam prontos para quando existir; nada custa mantê-los.

## Camada 1b — códigos do cliente

Falhas que nunca chegam a ter resposta HTTP, mais `SESSION_REVOKED`, cuja mensagem vive no cliente. Compartilhada com o App.

| `code` | Quando | Mensagem |
|---|---|---|
| `NETWORK_UNAVAILABLE` | `fetch` rejeitou sem resposta | Sem conexão com a internet. Verifique sua rede e tente de novo. |
| `REQUEST_TIMEOUT` | passou de `VITE_API_TIMEOUT_MS` | O servidor demorou demais para responder. Tente de novo. |
| `UNREADABLE_RESPONSE` | corpo não é JSON (proxy devolvendo HTML, ou o `index.html` do fallback de SPA) | Recebemos uma resposta inesperada do servidor. Tente de novo em instantes. |
| `UPLOAD_FAILED` | PUT direto no storage falhou | Não foi possível enviar o arquivo. Verifique sua conexão e tente de novo. |
| `SESSION_REVOKED` | a API respondeu 401 com este `code` fora de uma escrita própria | Suas permissões ou os dados da sua conta mudaram. Entre novamente para continuar. |

**`SESSION_REVOKED` (PP-295).** O backend emite este `code` (401, "Token has been
revoked") em três casos: o `tokenVersion` da conta subiu depois que o token foi
emitido (troca de senha, mudança de acessos ou vínculos, marca de troca obrigatória),
uma concessão com prazo da qual o token nasceu venceu (sem nenhum incremento de
`tokenVersion`) ou a troca de senha encontrou o hash da senha diferente do verificado.
O cliente trata como sessão perdida: **não chama `/auth/refresh`** (renovar não
adiantaria), limpa a sessão com o motivo `session_revoked`, leva ao login com o aviso
acima e as outras abas acompanham pelo evento `storage`. Um refresh recusado com
`SESSION_REVOKED` (inclusive na abertura/restauração do app) termina com o mesmo aviso.
O texto é neutro de propósito: o cliente não sabe qual das causas aconteceu, então não
afirma uma. Um 401 **sem** `code` continua significando token expirado: segue o fluxo
normal de refresh. (`SESSION_INACTIVE`, conta desativada ou inexistente, é outro 401
com `code` próprio. A checagem de `tokenVersion` nunca dá `SESSION_REVOKED` a uma conta
desativada (o backend checa `active` antes: ela recebe `SESSION_INACTIVE`), mas uma
concessão com prazo vencida ainda pode produzir `SESSION_REVOKED` nesse caso, pois essa
regra vale antes de ler a conta. No refresh, `SESSION_INACTIVE` vem também de troca de
senha obrigatória, sessão de refresh ausente e reuso (replay). Fora de uma escrita própria ele segue o refresh
comum e termina em "expirou"; `src/features/auth/session-refusal.ts` só rotula as
escritas próprias.)

## Camada 2 — por operação

Específica desta aplicação. Só existe onde a mensagem de status seria enganosa.

| Operação | Status | Mensagem |
|---|---|---|
| `auth.login` | 401 | E-mail ou senha incorretos. |
| `user.get` | 404 | Não encontramos essa conta. |
| `user.create` | 400 | Revise os dados da conta: algum campo não foi aceito. |
| `user.create` | 403 | Você não pode criar contas com esse perfil ou nesse estabelecimento. |
| `user.create` | 409 | Este login já está em uso por outra conta. |
| `user.update` | 400 / 403 / 404 / 409 | (equivalentes de `user.create`, com "administrar" no lugar de "criar") |
| `user.deactivate` | 403 / 404 | Você não pode desativar contas com esse perfil ou estabelecimento. / Não encontramos essa conta. |
| `voucher.get` | 404 | Não encontramos nenhum voucher com esse código. |
| `voucher.issue` | 404 | Benefício ou beneficiário não encontrado. |
| `voucher.pdf` | 404 | Voucher não encontrado. |
| `voucher.sendEmail` | 404 | Voucher não encontrado. |
| `voucher.export` | 429 | Muitos downloads em sequência. Aguarde alguns minutos e tente de novo. (a tela troca "alguns minutos" pelo tempo do `Retry-After`, quando a API o devolve) |
| `account.export` | 429 | (igual a `voucher.export`) |
| `statement.list` | 403 | Você não tem acesso aos extratos desse estabelecimento. |
| `statement.get` | 404 | Extrato não encontrado. |
| `statement.attach` | 400 | O arquivo anexado não foi aceito. Tente enviar de novo. |
| `statement.attach` | 404 | Extrato não encontrado. |
| `statement.attach` | 409 | Este extrato não aceita mais anexos na situação atual. |
| `statement.transition` | 403 | Você não tem permissão para essa ação no extrato. |
| `statement.transition` | 422 | Informe o motivo para concluir esta ação. |
| `benefit.create` | 400 | Estabelecimento informado não existe. |
| `benefit.update` | 400 / 404 | Estabelecimento informado não existe. / Benefício não encontrado. |
| `benefit.remove` | 405 | Benefícios não podem ser excluídos, porque há vouchers vinculados a eles. |
| `beneficiary.create` | 400 | Perfil incompatível com o tipo de beneficiário. |
| `beneficiary.update` | 400 / 404 | Perfil incompatível com o tipo de beneficiário. / Beneficiário não encontrado. |
| `beneficiary.remove` | 405 | Beneficiários não podem ser excluídos. Edite o cadastro para anonimizá-lo. |
| `establishment.get` | 404 | Estabelecimento não encontrado. |
| `establishment.update` | 404 | Estabelecimento não encontrado. |
| `upload.presign` | 400 | Tipo de anexo não suportado. |
| `upload.presign` | 403 | Você não tem permissão para anexar esse tipo de arquivo. |
| `upload.presign` | 413 | O arquivo é grande demais. Envie um arquivo menor. |
| `upload.presign` | 422 | Formato de arquivo não aceito. |

Três dessas mensagens **agrupam erros distintos** que a operação e o status não
separam — `user.*` 403 (três causas), `beneficiary.*` 400 (duas) — porque a ação
que o usuário precisa tomar é a mesma em todos os casos agrupados. Ver
`design.md`, Decisão 6.

Operações sem entrada aqui usam a camada 3, porque para elas o texto genérico do
status já está correto.

## Camada 3 — por status HTTP

Compartilhada com o App, idêntica.

| Status | Mensagem |
|---|---|
| 400 | Alguns dados enviados não foram aceitos. Revise e tente de novo. |
| 401 | Sua sessão expirou. Entre novamente. |
| 403 | Você não tem permissão para fazer isso. |
| 404 | Não encontramos o que você procurou. |
| 405 | Esta operação não é permitida. |
| 409 | Este item mudou enquanto você trabalhava nele. Atualize e tente de novo. |
| 413 | O conteúdo enviado é grande demais. |
| 422 | Os dados estão corretos, mas a situação atual não permite esta ação. |
| 429 | Muitas tentativas em pouco tempo. Aguarde um instante e tente de novo. |
| 500, 502, 503, 504 | O sistema está com instabilidade. Tente de novo em alguns instantes. |

## Camada 4 — genérico

> Não foi possível concluir a ação. Tente de novo — se o problema continuar, fale com o suporte.

## Como usar numa borda

```ts
import { notifyApiError } from '../lib/errors'

const mutation = useMutation({
  mutationFn: issueVoucher,
  onError: (err) => notifyApiError('Erro ao emitir voucher', err),
})
```

`notifyApiError` faz duas coisas que toda borda fazia à mão, cada uma de um
jeito: pega o texto PT-BR do catálogo, e **cala a boca quando o aviso global de
sistema indisponível já está cobrindo o caso** — falha de rede, timeout e 5xx já
levantam o `SystemUnavailable`, e um toast em cima conta a mesma coisa duas
vezes.

Precisa só do texto, sem notificar? `userMessageOf(error)`.

Precisa de um texto mais específico que o do catálogo? Sobrescreva na borda,
como `Beneficiaries.tsx` faz para `BENEFIT_NOT_ELIGIBLE_FOR_KIND` (só ali se
sabe QUAL tipo de beneficiário o operador escolheu). Mas **guarde pela
operação**, não só pelo status — um 401 de `auth.login` é credencial recusada,
um 401 de qualquer outra operação é sessão expirada, e confundir os dois foi
exatamente o bug que `isCredentialRejection` existe para impedir.

## Como adicionar ou mudar uma mensagem

1. **Mensagem específica de uma operação** → `src/lib/errors/operationMessages.ts`.
   Só deste repositório, não precisa mexer no App.
2. **Código novo ou texto de status** → `src/lib/errors/sharedMessages.ts`, que é
   compartilhado. A versão canônica está no App: mude lá primeiro, copie para cá,
   rode o teste de paridade nos dois repositórios e atualize `CANONICAL_DIGEST`
   em ambos. O teste do outro lado falha até isso acontecer — é o mecanismo que
   impede divergência silenciosa.
3. **Operação nova** → adicione em `src/lib/errors/operations.ts` e passe a `op`
   no `apiRequest`. O `satisfies` e o teste de exaustividade cobram a cobertura.

Ver `openspec/changes/translate-api-errors-ptbr/` para as decisões por trás
disso — em especial a Decisão 4, que registra o gatilho para promover o
dicionário compartilhado a pacote publicado.
