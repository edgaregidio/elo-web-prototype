# Tratamento de erros — regras para adicionar um erro novo

Este arquivo e `CLAUDE.md` são mantidos idênticos de propósito (não há gerador aqui, ao
contrário do `pagana-catalog-apps`) — edite os dois juntos.

## Arquitetura, em uma frase

`api-client.ts` lança `ApiError`/`NetworkError`/`TimeoutError`/`UnreadableResponseError`/
`UploadError` (`src/lib/api/api-error.ts`) exatamente como sempre lançou —
`normalizeError()` (`src/lib/errors/normalizeError.ts`) envelopa isso em `AppError` **na
borda de consumo** (mutation/query/componente), nunca dentro do cliente HTTP. Não recrie
essa hierarquia nem mude `api-client.ts` pra "simplificar" — é uma decisão deliberada: o
fluxo de refresh token (fila `failedQueue`/`isRefreshing`) depende de `error instanceof
ApiError` continuar funcionando sem narrowing estranho, e trocar a hierarquia por baixo do
refresh é fácil de quebrar sem perceber.

## Como adicionar um erro novo

1. **O backend já emite um `code` pra esse erro?** Confira em
   `../pagana-catalog-apps/apps/voucher-api/src/common/api-error.ts` (fonte da verdade —
   não confie em memória, o arquivo pode ter ganhado código novo). Se sim, adicione a
   mensagem em `src/lib/errors/sharedMessages.ts` → `API_CODE_MESSAGES`. **Nunca invente
   um código** que o backend não emite de fato.
2. **Precisa de mensagem específica por rota, mas não tem `code`?** (ex.: um 404 que
   significa coisas diferentes em rotas diferentes) → `src/lib/errors/operationMessages.ts`,
   como par `(operação, status)`. Esse arquivo **não é compartilhado** com o App — a Web
   fala com ~38 operações, o app com ~14.
3. **É um status novo sem entrada em nenhuma camada?** → `src/lib/errors/sharedMessages.ts`
   → `STATUS_MESSAGES` (mensagem genérica por status, compartilhada).
4. **A operação em si é nova** (rota nova que a Web passa a chamar)? → adicione em
   `src/lib/errors/operations.ts` → `API_OPERATIONS` (union fechado) e passe o `op` na
   função de `src/features/*/api/`. Nunca derive a operação da URL por regex.
5. **É um status que não tem classificação de negócio óbvia** (`AppErrorKind`)? Antes de
   inventar uma nona categoria, veja se cabe em alguma das 9 existentes
   (`AUTH|FORBIDDEN|NOT_FOUND|VALIDATION|CONFLICT|RATE_LIMIT|SERVER|NETWORK|UNKNOWN` —
   `src/lib/errors/ErrorKind.ts`) e ajuste `src/lib/errors/statusMapper.ts`, documentando o
   porquê inline. `statusMapper.ts` já tem exemplos desse raciocínio: `400`/`413`→
   `VALIDATION` porque as duas são, na prática, requisição malformada (uma por conteúdo,
   outra por tamanho) — mesma classe do `422`; `405`→`UNKNOWN` porque não tem tratamento
   de negócio próprio, é essencialmente erro de programação.

### Arquivos compartilhados com o App — mantenha byte-idênticos

`ErrorKind.ts`, `statusMapper.ts`, `AppError.ts`, `errorRegistry.ts`, `getErrorMessage.ts`
(em `src/lib/errors/`) têm cópia **verbatim** em `pagana-voucher-app/src/errors/`. Depois
de editar QUALQUER um desses cinco:

```bash
cp src/lib/errors/<arquivo>.ts ../pagana-voucher-app/src/errors/<arquivo>.ts
diff src/lib/errors/<arquivo>.ts ../pagana-voucher-app/src/errors/<arquivo>.ts  # deve estar vazio
```

Depois rode `parity.test.ts` nos dois repos — se você mudou o COMPORTAMENTO (não só
comentário), o digest vai falhar; regenere `CANONICAL_DIGEST` rodando o teste, lendo o
valor recebido no erro, e colando o mesmo valor nos dois repositórios.

`sharedMessages.ts` continua com seu próprio mecanismo de paridade
(`sharedMessages.test.ts`, `CANONICAL_DIGEST` separado) — mesma disciplina, arquivo
diferente.

`normalizeError.ts` e o presenter (`src/lib/errors/errorPresenter.ts`) **não são
compartilhados** — cada repo importa a hierarquia de erro local (`../api/api-error` aqui,
`./apiErrors` no App) e usa a lib de toast local.

## Apresentação de erro

- `webErrorPresenter.present(error, { title? })` (`src/lib/errors/errorPresenter.ts`) é o
  único jeito sancionado de mostrar erro **globalmente** (toast). Um componente que quer
  tratar localmente (erro dentro do próprio formulário, ex.: `AuthContext.tsx` no login)
  simplesmente **não chama `present`** — não existe nem deve existir um campo em
  `AppError` pra marcar "local vs global vs silencioso"; é decisão de quem captura o
  erro, não do erro em si.
- **`useMutation` NOVA**: se você escrever seu próprio `onError` (toast ou tratamento
  local), marque `meta: { skipGlobalErrorToast: true }` — senão o default global do
  `MutationCache` (`src/lib/query/query-client.ts`) TAMBÉM dispara, e o toast dobra (ou,
  se seu erro é tratado só localmente como no `Verification.tsx`, aparece um toast que não
  deveria existir). **Se você NÃO escrever `onError`**, tudo bem deixar sem a flag — é
  exatamente o caso que o default global cobre. Também sem a flag: um `onError` que não mostra nada e
  só arruma o cache — desfaz um otimista (`use-mark-read.ts`) ou relê a query
  (`NotificationPreferences.tsx`) —, porque o toast continua sendo o do default global,
  um só. Isso já causou um bug real: uma auditoria
  inicial, feita só a partir dos call sites de `notifyApiError`, contou 3 mutations — a
  real eram 17 (tinha mutation toastando via `notify.error` direto, e uma tratando erro só
  localmente, sem toast nenhum). Se adicionar uma mutation nova e não tiver certeza se
  precisa da flag, rode
  `grep -rn "useMutation({" src/pages src/features` e confira as vizinhas.
- `message` de um `AppError` é **sempre seguro pra tela** por construção —
  `normalizeError` é o único lugar que decide isso. Nunca escreva
  `err instanceof X ? err.message : 'fallback'` num componente.
- A Web não distingue hoje "senha errada" de "sessão expirada": `AuthContext.tsx` mostra o
  texto do catálogo pro 401 de `auth.login` e não tem outro call site que precise separar
  os dois casos, então não existe (nem deve existir só por paridade) um
  `isCredentialRejection` aqui — o App tem o dele porque tem call sites reais (telas de
  login por etapas). Se um dia a Web precisar, a forma certa é guardar por
  `op === 'auth.login'`, nunca só por `status === 401` (ver `src/errors/isCredentialRejection.ts`
  do App).

## Armadilhas específicas da Web (já nos morderam uma vez)

- **`tsconfig.app.json` tem `verbatimModuleSyntax: true`.** Todo import que é *só* tipo
  (`interface`, `type X = ...` — ex.: `AppErrorKind`, `ApiOperation`, `ErrorPresenter`)
  PRECISA ser `import type { X }`. Sem isso, o dev server quebra em runtime com
  `SyntaxError: ... doesn't provide an export named: 'X'` (o arquivo de tipo puro não gera
  nenhum export real, e o bundler não elide o import sozinho com essa flag ligada).
  Classes (`AppError`, `ApiError`) são type+value ao mesmo tempo, então não têm esse
  problema mesmo usadas só como tipo.
- **`npx tsc --noEmit` sozinho NÃO checa nada de verdade** — `tsconfig.json` da raiz é um
  solution file vazio (`files: []`). O comando real é `npx tsc -b` (o mesmo que
  `npm run build` já usa). Isso já mascarou os dois bugs acima numa sessão de verificação
  inteira.
- **Não declare `Register.defaultError: AppError`** no augmentation do TanStack Query.
  `api-client.ts` continua lançando `ApiError` de verdade — `AppError` só existe depois de
  `normalizeError()`. Declarar isso tipa `err` como `AppError` em todo
  `onError`, e como `AppError.kind` e `ApiError.kind` são tipos incompatíveis, qualquer
  `err instanceof ApiError` reduz a interseção a `never` e apaga `.status`/`.code` — quebra
  em runtime de tipo, não de bundle, então só aparece no `tsc -b` de verdade.
  `Register.mutationMeta` (pro `skipGlobalErrorToast`) não tem esse problema.

## Testes

Todo erro novo alcançável merece um caso em `normalizeError.test.ts` ou
`getErrorMessage.test.ts` (Vitest) seguindo o padrão já usado: 400/401/403/404/409/422/
429/500/502/503/timeout/rede/código-conhecido/código-desconhecido/já-`AppError`/
completamente-desconhecido — e sempre verificando que texto técnico não aparece em
`message`.
