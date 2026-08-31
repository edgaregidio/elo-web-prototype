/**
 * Metade COMPARTILHADA do dicionário de erros — idêntica, caractere a
 * caractere, à cópia em `pagana-voucher-app/src/errors/sharedMessages.ts`.
 *
 * Duas regras que fazem essa cópia funcionar:
 *
 * 1. **Zero imports.** É o que permite copiar o arquivo entre um app Expo e um
 *    SPA Vite sem arrastar nada junto. Um único `import` aqui quebra a cópia e
 *    o teste de paridade não tem como avisar por quê.
 * 2. **Só o que precisa ser igual nos dois clientes.** Camada 2 — as mensagens
 *    por `(operação, status)` — mora em `operationMessages.ts`, porque os
 *    conjuntos de operação do App e da Web são diferentes por natureza.
 *
 * Alterar qualquer texto daqui exige alterar os dois repositórios no mesmo
 * ciclo; `sharedMessages.test.ts` falha nomeando as chaves divergentes.
 * Ver `openspec/changes/translate-api-errors-ptbr/design.md` — Decisão 4,
 * inclusive o gatilho escrito para promover isto a pacote publicado.
 */

/**
 * Camada 1 — códigos de erro emitidos pela Voucher API, em
 * `apps/voucher-api/src/common/api-error.ts`.
 *
 * O backend trata `code` como o campo estável e `message` como texto livre
 * ("branch on this, never on `message`"), então é por aqui que passa toda
 * mensagem que precisa sobreviver a uma reescrita de prosa no backend.
 */
export const API_CODE_MESSAGES = {
  SEGMENT_NOT_ISSUABLE:
    'Este benefício vale para um segmento inteiro, não para um estabelecimento específico, e por isso ainda não pode ser emitido.',
  VALUE_TIER_NOT_POSITIVE: 'O valor do benefício precisa ser maior que zero.',
  BENEFIT_NOT_PRICED:
    'Este benefício ainda não tem valor definido no catálogo. Defina o valor antes de emitir.',
  BENEFIT_NOT_ELIGIBLE_FOR_KIND:
    'Este benefício não pode ser emitido para esse tipo de beneficiário. Escolha outro benefício ou ajuste os tipos elegíveis.',
  FORBIDDEN_ESTABLISHMENT: 'Você não tem acesso a esse estabelecimento.',
  ESTABLISHMENT_DEACTIVATED: 'Este estabelecimento está desativado e não aceita novas emissões.',
  ESTABLISHMENT_SCOPE_REQUIRED:
    'Seu usuário não está vinculado a nenhum estabelecimento. Peça ao GAV para fazer o vínculo.',
  IDEMPOTENCY_KEY_CONFLICT:
    'Esta validação já foi registrada por outra origem. Refaça a leitura do código.',
  EXCEPTION_ALREADY_ADJUDICATED:
    'Esta ocorrência já foi julgada e não pode ser alterada. Registre uma correção.',
  SUPERSEDED_NOT_ADJUDICATED:
    'Só é possível corrigir uma ocorrência já julgada. Julgue a original antes.',
  STATEMENT_ILLEGAL_TRANSITION:
    'Esta ação não é permitida na situação atual do extrato. Atualize para ver a situação mais recente.',
  STATEMENT_ATTACHMENT_REQUIRED: 'Anexe a nota fiscal antes de enviar o extrato.',
  VOUCHER_NOT_RENDERABLE:
    'Este voucher não está mais válido, então não é possível gerar o comprovante.',
  BENEFICIARY_HAS_NO_EMAIL:
    'Este beneficiário não tem e-mail cadastrado. Informe um endereço para enviar.',
  /**
   * Ainda NÃO emitido pelo backend — ver design.md, Decisão 6. Hoje
   * `POST /auth/refresh` responde 401 tanto para conta desativada quanto para
   * token revogado, sem distinção possível, e as duas situações levam o usuário
   * a caminhos diferentes. A entrada fica pronta aqui: no dia em que o backend
   * passar a emitir o código, a mensagem certa aparece sem tocar em mais nada.
   */
  AUTH_SESSION_REVOKED: 'Sua senha foi alterada ou sua sessão foi encerrada. Entre novamente.',
} as const

/**
 * Camada 1b — códigos sintéticos, produzidos pelo próprio cliente para falhas
 * que nunca chegam a ter uma resposta HTTP.
 *
 * Existem porque o backend não tem filtro global de exceção: uma falha de rede,
 * um gateway devolvendo HTML ou um timeout não produzem body nenhum, e sem um
 * código próprio essas falhas cairiam todas no genérico, que não diz ao usuário
 * a única coisa acionável — que o problema pode ser a conexão dele.
 */
export const CLIENT_CODE_MESSAGES = {
  NETWORK_UNAVAILABLE: 'Sem conexão com a internet. Verifique sua rede e tente de novo.',
  REQUEST_TIMEOUT: 'O servidor demorou demais para responder. Tente de novo.',
  UNREADABLE_RESPONSE: 'Recebemos uma resposta inesperada do servidor. Tente de novo em instantes.',
  UPLOAD_FAILED: 'Não foi possível enviar o arquivo. Verifique sua conexão e tente de novo.',
} as const

/**
 * Camada 3 — fallback por status HTTP, quando nem o código nem o par
 * `(operação, status)` cobrem o erro.
 *
 * Cada texto precisa ser verdadeiro para QUALQUER rota que devolva aquele
 * status, o que é justamente o motivo de a camada 2 existir: onde o texto
 * genérico do status seria enganoso, a operação escreve o seu.
 */
export const STATUS_MESSAGES = {
  400: 'Alguns dados enviados não foram aceitos. Revise e tente de novo.',
  401: 'Sua sessão expirou. Entre novamente.',
  403: 'Você não tem permissão para fazer isso.',
  404: 'Não encontramos o que você procurou.',
  405: 'Esta operação não é permitida.',
  409: 'Este item mudou enquanto você trabalhava nele. Atualize e tente de novo.',
  413: 'O conteúdo enviado é grande demais.',
  422: 'Os dados estão corretos, mas a situação atual não permite esta ação.',
  429: 'Muitas tentativas em pouco tempo. Aguarde um instante e tente de novo.',
  500: 'O sistema está com instabilidade. Tente de novo em alguns instantes.',
  502: 'O sistema está com instabilidade. Tente de novo em alguns instantes.',
  503: 'O sistema está com instabilidade. Tente de novo em alguns instantes.',
  504: 'O sistema está com instabilidade. Tente de novo em alguns instantes.',
} as const

/**
 * Camada 4 — o último degrau da cadeia.
 *
 * É o que garante o critério de aceite comum a PP-15 e PP-16: um erro sem
 * tradução mapeada vira mensagem amigável, nunca o texto técnico original.
 * Nenhum caminho de resolução pode terminar em outro lugar que não aqui.
 */
export const GENERIC_MESSAGE =
  'Não foi possível concluir a ação. Tente de novo — se o problema continuar, fale com o suporte.'

export type ApiErrorCode = keyof typeof API_CODE_MESSAGES
export type ClientErrorCode = keyof typeof CLIENT_CODE_MESSAGES
export type KnownErrorCode = ApiErrorCode | ClientErrorCode
