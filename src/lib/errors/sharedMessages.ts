/**
 * Metade COMPARTILHADA do dicionário de erros — idêntica, caractere a
 * caractere, à cópia do outro cliente (app ↔ web).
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
 * Ver `translate-api-errors-ptbr/design.md` (openspec do app) — Decisão 4,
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
  VALUE_TIER_NOT_POSITIVE: 'O valor do benefício precisa ser maior que zero.',
  BENEFIT_NOT_PRICED:
    'Este benefício ainda não tem valor definido no catálogo. Defina o valor antes de emitir.',
  BENEFIT_NOT_ELIGIBLE_FOR_KIND:
    'Este benefício não pode ser emitido para esse tipo de beneficiário. Escolha outro benefício ou ajuste os tipos elegíveis.',
  FORBIDDEN_ESTABLISHMENT: 'Você não tem acesso a esse estabelecimento.',
  APP_ACCESS_DISABLED:
    'Seu acesso ao aplicativo está desativado. Fale com o administrador do seu estabelecimento.',
  TARGET_NOT_OPERATOR: 'Esta conta de usuário não é um operador do estabelecimento.',
  ESTABLISHMENT_DEACTIVATED: 'Este estabelecimento está desativado e não aceita novas emissões.',
  ESTABLISHMENT_SCOPE_REQUIRED:
    'Seu usuário não está vinculado a nenhum estabelecimento. Peça ao GAV para fazer o vínculo.',
  /**
   * A API responde este 409 quando o registro da tentativa esbarra num índice
   * único e não pode devolver o que está gravado com a chave — a regra exata
   * de quando isso acontece é do backend, ver
   * `pagana-catalog-apps/apps/voucher-api/src/validation/process-validation.service.ts#replay`.
   * Em todos os casos ESTA tentativa foi desfeita inteira e nada dela ficou
   * gravado. O texto é neutro de propósito — o código vem de mais de uma rota
   * (`POST /validations`, na leitura e na entrega, e `POST /exceptions`), e o
   * mesmo POST pode vir de telas diferentes —, então não fala em "entrega"
   * nem aponta um botão de uma tela só.
   *
   * "Tente de novo" pressupõe que a tentativa seguinte vai com chave nova e
   * que o conflito era da chave — e em ambas as rotas ele é: o código de
   * protocolo repetido em `POST /exceptions`, que chave nova não resolve, tem
   * código próprio desde a PP-185 (`PROTOCOL_CODE_ALREADY_USED`, abaixo).
   */
  IDEMPOTENCY_KEY_CONFLICT: 'Não foi possível concluir agora e nada foi registrado. Tente de novo.',
  /**
   * A API responde este 409 em `POST /exceptions` quando o código de
   * protocolo enviado já pertence a outra ocorrência deste estabelecimento,
   * emitido pelo próprio servidor (um código do lote já gasto, ou um que o
   * servidor gerou) — ver PP-185,
   * `pagana-catalog-apps/apps/voucher-api/src/exception/open-exception.service.ts#resolveCode`.
   * Nada foi registrado, e reenviar com chave nova não resolve: o problema é
   * o código. Segundo o backend, a ocorrência que já tem o código é quase
   * sempre este mesmo incidente, registrado antes; se não for (um código
   * gerado no aparelho que colidiu por acaso), é preciso reenviar com outro
   * código. O texto cobre os dois caminhos, nessa ordem.
   *
   * Nenhum cliente chama `POST /exceptions` ainda (PP-190): a mensagem entra
   * desde já para estar pronta no dia em que o app ou a Web passarem a chamar
   * essa rota.
   */
  PROTOCOL_CODE_ALREADY_USED:
    'Este código de protocolo já está em outra ocorrência deste estabelecimento, e nada foi registrado agora. Confira se a ocorrência já não foi registrada; se não foi, use outro código.',
  EXCEPTION_ALREADY_ADJUDICATED:
    'Esta ocorrência já foi julgada e não pode ser alterada. Registre uma correção.',
  SUPERSEDED_NOT_ADJUDICATED:
    'Só é possível corrigir uma ocorrência já julgada. Julgue a original antes.',
  STATEMENT_ILLEGAL_TRANSITION:
    'Esta ação não é permitida na situação atual do extrato. Atualize para ver a situação mais recente.',
  STATEMENT_ATTACHMENT_REQUIRED: 'Anexe a nota fiscal antes de enviar o extrato.',
  /**
   * ADR-0026 (PP-70): 422 do `APPROVE` quando o extrato não tem empresa
   * faturada resolvível — nem a configurada no parceiro, nem uma emissora
   * única no período. Vem do `PATCH /statements/{id}` e, por item, do lote
   * `POST /statements/transitions`. Quem destrava é a GAV, configurando a
   * empresa de faturamento do parceiro (PP-371). O app não aprova extrato: a
   * mensagem está aqui para manter o contrato com a Web.
   */
  STATEMENT_BILLED_TO_UNDEFINED:
    'Este extrato não tem CNPJ de faturamento definido. Configure a empresa de faturamento do parceiro antes de aprovar.',
  VOUCHER_NOT_RENDERABLE:
    'Este voucher não está mais válido, então não é possível gerar o comprovante.',
  BENEFICIARY_HAS_NO_EMAIL:
    'Este beneficiário não tem e-mail cadastrado. Informe um endereço para enviar.',
  /**
   * Os quatro abaixo são recusas de senha (422/400) que NÃO encerram a sessão:
   * o usuário corrige o campo e tenta de novo.
   * - `CURRENT_PASSWORD_INVALID` e `PASSWORD_UNCHANGED`: troca de senha
   *   (`POST /auth/change-password`, PP-41);
   * - `PASSWORD_CONFIRMATION_MISMATCH`: a troca de senha e também a
   *   confirmação da redefinição por e-mail (`POST /auth/password-reset/confirm`,
   *   PP-40);
   * - `CANNOT_RESET_OWN_PASSWORD`: ação de senha de administrador sobre a
   *   própria conta — `password` no `PATCH /users/{id}`, exigir troca
   *   (`POST /users/{id}/password-reset`) e gerar senha temporária
   *   (`POST /users/{id}/temporary-password`).
   */
  CURRENT_PASSWORD_INVALID: 'Senha atual incorreta.',
  PASSWORD_UNCHANGED: 'A nova senha precisa ser diferente da atual.',
  PASSWORD_CONFIRMATION_MISMATCH: 'As senhas não conferem.',
  CANNOT_RESET_OWN_PASSWORD: 'Para trocar a sua própria senha, use a troca de senha da sua conta.',
  /**
   * 403 só para o token restrito (`scope: 'password-change'`, PP-41) fora de
   * `POST /auth/change-password` (`PasswordChangeScopeGuard`): a conta precisa
   * de uma senha nova, por exigência de troca ou por senha temporária. Um
   * token comum nunca recebe este código.
   */
  PASSWORD_CHANGE_REQUIRED: 'É preciso definir uma nova senha para continuar.',
  /**
   * A API responde este 409 em `PATCH /users/{id}` quando o corpo manda
   * `version` (lido de um `GET` anterior) e ele não bate mais com a linha —
   * outro administrador salvou uma alteração nesse meio-tempo (PP-240). Nada
   * foi gravado; o chamador precisa recarregar a conta antes de tentar de
   * novo.
   */
  USER_VERSION_CONFLICT:
    'Este usuário foi alterado por outra pessoa. Atualize a tela e tente de novo.',
  /**
   * Os cinco abaixo são as recusas (400) do link de validação de e-mail,
   * `POST /auth/email-verification/confirm` (PP-247). Ao contrário do link de
   * senha, o backend diz POR QUE recusou — um código por motivo —, porque
   * cada motivo pede uma ação diferente: pedir outro link, abrir o mais novo
   * ou não fazer nada (o e-mail já está validado).
   */
  EMAIL_VERIFICATION_TOKEN_INVALID:
    'Este link de validação não é válido. Confira se ele foi aberto inteiro, como veio no e-mail.',
  EMAIL_VERIFICATION_TOKEN_USED:
    'Este link de validação já foi usado. Se foi você quem o abriu, seu e-mail já está validado.',
  EMAIL_VERIFICATION_TOKEN_EXPIRED: 'Este link de validação expirou. Peça um novo link.',
  EMAIL_VERIFICATION_TOKEN_SUPERSEDED:
    'Um link de validação mais novo foi enviado depois deste. Use o link do e-mail mais recente.',
  EMAIL_VERIFICATION_ADDRESS_CHANGED:
    'O e-mail da conta mudou depois que este link foi enviado. Use o link enviado para o endereço novo.',
  /**
   * Os dois abaixo são do pedido de link, `POST /auth/email-verification`
   * (PP-247): 422 quando a conta não tem e-mail (nada é enviado) e 409 quando
   * o e-mail atual já está validado. O texto do 422 não diz COMO cadastrar o
   * e-mail: quem pode editá-lo muda de cliente para cliente.
   */
  EMAIL_VERIFICATION_NO_EMAIL:
    'Sua conta não tem e-mail cadastrado, então não há para onde enviar o link.',
  EMAIL_ALREADY_VERIFIED: 'Seu e-mail já está validado.',
  /**
   * Os quatro abaixo são o e-mail como credencial (PP-250): o `email` é o que
   * se digita para entrar, único em todo o sistema (sem diferenciar
   * maiúsculas), e só um administrador o troca — a troca fica pendente até o
   * endereço novo confirmar pelo link.
   * - `EMAIL_TAKEN` (409): o endereço já é de outra conta — na criação, no
   *   pedido de troca e na confirmação de uma troca pendente. A API não diz de
   *   quem nem onde, e o texto também não;
   * - `LOGIN_EMAIL_MISMATCH` (400): a criação mandou o `login` antigo
   *   diferente do `email` — o login agora é sempre o próprio e-mail;
   * - `EMAIL_CHANGE_NOT_SELF_SERVICE` (400): `PATCH /auth/me` tentou trocar o
   *   próprio e-mail;
   * - `EMAIL_CHANGE_UNAVAILABLE` (409): a confirmação por e-mail está
   *   desligada no ambiente, então a troca nunca poderia ser confirmada e é
   *   recusada.
   */
  EMAIL_TAKEN: 'Este e-mail já está em uso por outra conta.',
  LOGIN_EMAIL_MISMATCH:
    'O login da conta é o próprio e-mail: os dois precisam ser o mesmo endereço.',
  EMAIL_CHANGE_NOT_SELF_SERVICE:
    'Você não pode trocar o seu próprio e-mail. Peça a um administrador para fazer a troca.',
  EMAIL_CHANGE_UNAVAILABLE:
    'A troca de e-mail não está disponível neste ambiente, porque a confirmação por e-mail está desligada. Nada foi alterado.',
  /**
   * PP-89: `PUT /notifications/preferences` desligando o IN_APP de um tipo que
   * pede uma ação de quem recebe (400). As telas já travam esse switch
   * (`locked`); o código cobre uma tela que ficou para trás do catálogo.
   */
  NOTIFICATION_PREFERENCE_LOCKED:
    'O aviso no sistema é obrigatório para este tipo de notificação e não pode ser desligado. Nenhuma alteração foi salva.',
  /**
   * A API responde este 403 (PP-496/PP-17) quando o ato deixaria uma conta de
   * PARCEIRO (com estabelecimento) com uma flag exclusiva da GAV pelo perfil:
   * criação num estabelecimento com um perfil que carrega a flag (`POST /users`,
   * `POST /establishments/{id}/users`), troca de perfil (`PATCH roleId`), mover
   * a conta para um estabelecimento (`PATCH establishmentId`), conversão para
   * parceiro e a edição de um perfil que uma conta de parceiro ainda tem
   * (`PATCH /profiles/{id}`). Concessão a parceiro é outro código
   * (`PARTNER_PERMISSIONS_FIXED`, abaixo). Vale para
   * qualquer chamador, superadmin incluído — não é permissão do chamador que
   * falta, então o texto não diz "você não tem permissão". Nada é gravado.
   *
   * O texto é neutro entre App e Web, porque o código vence `(operação,
   * status)`: no app o caminho é a criação de operador, em que a flag vem do
   * perfil configurado; na Web, quem concede ou troca o perfil é quem pode
   * corrigir. Por isso cita "pelo perfil" e "por concessão", não fala em
   * "essa permissão" e não manda falar com o suporte. "Nada foi gravado" cobre
   * criação e edição.
   */
  GAV_ONLY_FLAG_ON_PARTNER:
    'Contas de parceiro não podem ter permissões exclusivas da GAV, nem pelo perfil nem por concessão. Nada foi gravado.',
  /**
   * PP-358: conta de PARCEIRO (com estabelecimento) nunca recebe concessão
   * adicional, de nenhuma flag e de nenhum chamador (superadmin incluído):
   * `POST /users/{id}/grants` e os pedidos de concessão (criar e aprovar)
   * respondem 403 `PARTNER_PERMISSIONS_FIXED` — ver
   * `pagana-catalog-apps/apps/voucher-api/src/common/api-error.ts`. Nada é
   * alterado e nenhuma sessão é revogada. Não é falta de permissão de quem
   * pediu, então o texto não diz "você não tem permissão".
   */
  PARTNER_PERMISSIONS_FIXED:
    'Contas de parceiro têm permissões fixas pelo perfil e não recebem concessões adicionais.',
  /**
   * PP-358: o perfil (`roleId`) governa a conta. A API recusa atribuir um
   * perfil arquivado (409, `PROFILE_ARCHIVED`) ou de outro tipo que o da conta
   * (400, `PROFILE_KIND_MISMATCH`) — ver
   * `pagana-catalog-apps/apps/voucher-api/src/common/api-error.ts`. Nada é
   * gravado; o usuário escolhe outro perfil.
   */
  PROFILE_ARCHIVED: 'Este perfil foi arquivado e não pode ser atribuído.',
  PROFILE_KIND_MISMATCH: 'Este perfil não é compatível com o tipo desta conta.',
  /**
   * PP-545: códigos que a API já emite e ainda não tinham texto. Só entram
   * códigos de `common/api-error.ts`. A Web é o painel inteiro (equipe, extrato,
   * conta, concessões, perfis, TSE, sync-config), então a regra é "todo código
   * emitido tem texto", com as exceções abaixo.
   *
   * - `CODE_CONSUME_FORBIDDEN` (403, PP-590): baixa digitando o código sem
   *   `canConsumeByCode`; o QR continua valendo.
   * - `TEMPORARY_PASSWORD_TOO_SHORT` (400): senha temporária curta demais.
   * - Ficam de fora de propósito os códigos que já têm texto por
   *   `(operação, status)` em `operationMessages.ts`, porque um texto por código
   *   passaria na frente (ordem `code` > `(operação, status)` > status):
   *   `USER_INACTIVE`, `TEMPORARY_PASSWORD_PENDING`, `TEMPORARY_PASSWORD_EXPIRED`
   *   e `PERMISSION_PREREQUISITE_MISSING` (App, PP-443: no `team.create` 409 o
   *   texto neutro é de propósito); `SUPERADMIN_REQUIRED`, `TSE_REPLAY_*` (4) e
   *   `UNIT_NOT_ACTIVATABLE` (Web, PP-344/PP-345: o texto diz a ação certa da
   *   tela). Também ficam sem texto aqui `SHARED_ESTABLISHMENT_REQUIRES_SUPERADMIN`
   *   e `UNCLASSIFIED_ESTABLISHMENT_REQUIRES_SUPERADMIN` (a Web os trata por tela,
   *   em `features/users/user-errors.ts`) e `SESSION_REVOKED` (sintético, em
   *   `CLIENT_CODE_MESSAGES`). Fora esses 13, todo código da API tem texto.
   * - Os textos que dependem de dado da resposta (tempo restante de bloqueio,
   *   tamanho e limite, mínimo e máximo da justificativa) ficam genéricos aqui:
   *   o dicionário não interpola, e o detalhe vem em `message` da API.
   * - `EMAIL_REQUIRED` (400) e `EMAIL_CHANGE_CONFLICTING_INTENT` (400):
   *   `PATCH` de operador que apaga o e-mail, ou cancela e pede troca juntos.
   * - `SESSION_INACTIVE` (401): conta desativada ou inexistente (a API
   *   responde igual de propósito, então o texto também não distingue).
   * - `PASSWORD_RESET_TOKEN_INVALID` (400): link de redefinição inexistente,
   *   usado, expirado ou de conta desativada (um código só, de propósito).
   * - `STATEMENT_ATTACHMENT_*`: envio da nota fiscal do extrato.
   * - `*_EXPORT_ROW_LIMIT_EXCEEDED` (422): o recorte passa do teto; o remédio
   *   é estreitar o filtro, nunca repetir o pedido.
   */
  CODE_CONSUME_FORBIDDEN:
    'Seu usuário não pode dar baixa digitando o código. Use o QR ou peça a permissão ao GAV.',
  TEMPORARY_PASSWORD_TOO_SHORT:
    'A senha temporária é curta demais. Gere uma senha pelo sistema ou digite uma mais longa.',
  EMAIL_REQUIRED: 'O e-mail é o login da conta e não pode ser apagado.',
  EMAIL_CHANGE_CONFLICTING_INTENT:
    'Não dá para cancelar a troca de e-mail e pedir outra no mesmo envio. Faça uma de cada vez.',
  SESSION_INACTIVE: 'Sua conta foi desativada ou não existe mais. Fale com o administrador.',
  PASSWORD_RESET_TOKEN_INVALID:
    'Este link de redefinição de senha não é mais válido. Peça um novo link.',
  STATEMENT_ATTACHMENT_EXISTS:
    'Este extrato já tem uma nota fiscal anexada. Aguarde a GAV removê-la ou recusar o extrato para enviar outra.',
  STATEMENT_ATTACHMENT_FORBIDDEN:
    'Seu usuário não tem permissão para enviar a nota fiscal deste extrato.',
  STATEMENT_ATTACHMENT_KEY_OUT_OF_SCOPE:
    'O arquivo enviado não pertence a este extrato. Envie a nota fiscal de novo.',
  VOUCHER_EXPORT_ROW_LIMIT_EXCEEDED:
    'O recorte pedido tem linhas demais para exportar. Reduza o período ou os filtros e tente de novo.',
  ACCOUNT_EXPORT_ROW_LIMIT_EXCEEDED:
    'O recorte da conta tem linhas demais para exportar. Reduza o período e tente de novo.',
  ACCOUNT_ADJUSTMENT_NOTE_INVALID:
    'A justificativa do ajuste está vazia ou fora do tamanho permitido. Revise o texto e tente de novo.',
  ACCOUNT_SPANS_OUTSIDE_SCOPE:
    'Esta conta tem vínculos fora do seu alcance. Peça a quem alcance a conta inteira, ou ao superadmin.',
  APPROVAL_PASSWORD_INVALID:
    'A senha de confirmação não confere. Digite a senha da sua conta e tente de novo.',
  APPROVAL_PASSWORD_LOCKED:
    'Houve confirmações demais com senha errada. Aguarde um pouco antes de tentar de novo.',
  APPROVAL_PASSWORD_REQUIRED: 'Digite a senha da sua conta para confirmar a aprovação.',
  BILLING_COMPANY_WITHOUT_DOCUMENT:
    'A empresa de faturamento escolhida não tem CNPJ cadastrado. Cadastre o documento ou escolha outra empresa.',
  CANNOT_CONVERT_OWN_ACCOUNT:
    'Você não pode converter a sua própria conta. Peça a outra pessoa com essa permissão.',
  CANNOT_CONVERT_SUPERADMIN:
    'Contas de superadmin não podem ser convertidas. Retire primeiro o acesso de superadmin da conta.',
  CENTRAL_MOVE_REQUIRES_SUPERADMIN:
    'Só o superadmin pode mover uma conta de parceiro para a central.',
  COMPANY_NOT_APPLICABLE: 'Esta conta não usa empresa. Envie o cadastro sem o campo de empresa.',
  COMPANY_REQUIRED: 'Escolha a empresa da nova conta central.',
  COUPLE_NAME_IS_DERIVED:
    'O nome do casal é formado pelos nomes dos dois noivos e não é editado direto. Altere o nome de cada um.',
  COUPLE_PHONE_NOT_BRAZILIAN: 'O telefone precisa ser um número brasileiro, com DDD.',
  FORBIDDEN_STRUCTURE:
    'Você escolheu uma empresa ou unidade fora do seu vínculo. Escolha uma das suas.',
  GRANT_SELF_APPROVAL:
    'Você não pode aprovar nem recusar um pedido em que é o solicitante ou o beneficiário. Peça a outra pessoa.',
  ISSUER_COMPANY_REQUIRED: 'Escolha a empresa emissora do voucher.',
  LAST_MEMBERSHIP:
    'Este é o último vínculo da conta. Vincule a conta a outra empresa antes de remover este, ou desative a conta.',
  LOGIN_IMMUTABLE: 'O login da conta não pode ser alterado.',
  NO_ACTIVE_MEMBERSHIP:
    'Sua conta ainda não está vinculada a nenhuma empresa. Procure o superadmin.',
  PERMISSION_COVERED_BY_PROFILE:
    'O perfil desta conta já inclui essa permissão. Não é preciso concedê-la à parte.',
  PERMISSION_REQUIRED_BY_GRANTED:
    'Outra permissão concedida depende desta. Revogue primeiro a que depende dela.',
  PROFILE_IMMUTABLE: 'Este perfil é contratual e não pode ser alterado nem arquivado.',
  PROFILE_IN_USE:
    'Este perfil ainda está em uso por contas ou concessões. Troque o perfil delas antes de arquivá-lo.',
  SALES_UNIT_REQUIRED: 'Escolha a sala de vendas do casal.',
  STRUCTURE_MISMATCH:
    'A sala de vendas escolhida não pertence à empresa emissora. Escolha um par que combine.',
  SYNC_CONFIG_DOCUMENT_TOO_LARGE:
    'A configuração gerada é grande demais para ser publicada. Estreite o filtro.',
  SYNC_CONFIG_DRAFT_STALE:
    'O rascunho foi alterado por outra pessoa. Recarregue, revise e tente de novo.',
  SYNC_CONFIG_NO_DRAFT: 'Não há rascunho para publicar. Salve as alterações antes de processar.',
  SYNC_CONFIG_SCHEMA_REJECTED:
    'O filtro tem combinações que o TSE não aceita. Revise os campos indicados.',
  SYNC_CONFIG_UNFILTERED_UNCONFIRMED:
    'Este filtro não limita nada e vai sincronizar tudo. Confirme de forma explícita para publicar.',
  TSE_OWNED_RESOURCE_READ_ONLY: 'Este dado vem do TSE e não pode ser editado aqui.',
  TSE_WRITE_REJECTED:
    'O TSE recusou a alteração e nada foi salvo. Confira os dados antes de tentar de novo.',
  TSE_WRITE_UNAVAILABLE: 'O TSE está indisponível e nada foi salvo. Tente de novo em instantes.',
  USER_CONVERSION_SAME_KIND:
    'A conta já é desse tipo, não há o que converter. Para mudar perfil ou estabelecimento, edite a conta.',
  VOUCHER_VALUE_NOT_ALLOWED:
    'Esse valor não está entre os oferecidos por este benefício. Escolha um da lista.',
  VOUCHER_VALUE_REQUIRED: 'Este benefício tem vários valores. Escolha um para emitir.',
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
  /**
   * Fim de sessão decidido pelo cliente (PP-202): o refresh foi recusado ou a
   * sessão sumiu no meio de uma operação.
   */
  SESSION_ENDED: 'Sua sessão expirou. Entre novamente.',
  /**
   * O backend respondeu 401 `SESSION_REVOKED` (PP-295/PP-296): permissões ou
   * dados da conta mudaram e a sessão foi encerrada no servidor.
   */
  SESSION_REVOKED:
    'Suas permissões ou os dados da sua conta mudaram. Entre novamente para continuar.',
  /** A troca de senha foi aceita, mas a sessão não pôde continuar. */
  PASSWORD_CHANGED_SESSION_GONE: 'Senha alterada. Entre com a nova senha.',
  /**
   * A troca de senha teve resultado incerto (rede, timeout, 5xx) e a sessão
   * antiga foi recusada depois: a troca provavelmente foi gravada.
   */
  PASSWORD_CHANGE_UNCONFIRMED:
    'Sua senha pode ter sido alterada. Entre com a nova senha; se não funcionar, use a anterior.',
  /**
   * Resultado incerto e a sessão ainda responde — o que não prova nada: o
   * servidor pode gravar a troca logo depois.
   */
  PASSWORD_CHANGE_UNCERTAIN:
    'Não foi possível confirmar se a senha foi alterada. Se a sua sessão cair, entre com a nova senha; se não funcionar, use a anterior.',
  /**
   * Troca obrigatória (token restrito) com resultado incerto: sem sessão para
   * sondar, o usuário volta ao Login sabendo que as duas senhas podem valer.
   */
  PASSWORD_CHANGE_UNCERTAIN_NO_SESSION:
    'Não foi possível confirmar se a senha foi alterada. Entre com a nova senha; se não funcionar, use a anterior.',
  /** Troca obrigatória: o token restrito venceu ou foi revogado (401). */
  PASSWORD_CHANGE_TOKEN_EXPIRED: 'Sua sessão para trocar a senha expirou. Entre novamente.',
  /**
   * Troca obrigatória: o servidor recusou a senha atual, que veio do login —
   * só um login novo resolve.
   */
  LOGIN_PASSWORD_STALE: 'A senha usada no login não confere mais. Entre de novo.',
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
  // O mesmo texto do fim de sessão decidido pelo cliente: uma frase só.
  401: CLIENT_CODE_MESSAGES.SESSION_ENDED,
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
 * Um erro sem tradução mapeada vira mensagem amigável, nunca o texto técnico original.
 * Nenhum caminho de resolução pode terminar em outro lugar que não aqui.
 */
export const GENERIC_MESSAGE =
  'Não foi possível concluir a ação. Tente de novo — se o problema continuar, fale com o suporte.'

export type ApiErrorCode = keyof typeof API_CODE_MESSAGES
export type ClientErrorCode = keyof typeof CLIENT_CODE_MESSAGES
export type KnownErrorCode = ApiErrorCode | ClientErrorCode
