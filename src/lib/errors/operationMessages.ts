import { EXPORT_RATE_LIMITED } from './exportRateLimit'
import type { ApiOperation } from './operations'

/**
 * Camada 2 — mensagens por `(operação, status)`.
 *
 * NÃO é compartilhada com o App: os conjuntos de operação são diferentes (a Web
 * fala com 38 rotas, o app com 14), então cada lado escreve a sua. A metade que
 * precisa ser idêntica está em `sharedMessages.ts`.
 *
 * Só entra aqui o par cuja mensagem de status (camada 3) seria enganosa ou
 * inútil. Onde o texto genérico já está correto, não se escreve nada — uma
 * entrada a mais é uma frase a mais para manter sem ganho nenhum.
 *
 * As três mensagens marcadas com "Decisão 6" agrupam erros distintos que a
 * operação e o status não separam, porque a AÇÃO do usuário é a mesma nos casos
 * agrupados. Ver `design.md`.
 *
 * O `satisfies` no fim é o que faz o compilador recusar uma operação que não
 * existe no union, em vez de deixar a entrada morta em silêncio.
 */
export const OPERATION_MESSAGES = {
  'auth.login': {
    // Sobrepõe o 401 da camada 3 ("sua sessão expirou"), que aqui seria
    // absurdo: não há sessão para expirar antes do primeiro login.
    401: 'E-mail ou senha incorretos.',
  },

  // PP-747. O 400 do `PATCH /auth/me` é o `@IsPhoneNumber('BR')` recusando o
  // telefone (o corpo só leva avatarKey e phone): a tela já valida antes, então
  // chegar aqui é um número que a API não aceita como celular.
  'auth.updateMe': {
    400: 'A API não aceitou esse telefone. Confira o DDD e o número do celular.',
  },
  // O mesmo `PATCH /auth/me`, só com `avatarKey`: o 400 é da foto, não do telefone.
  'auth.updateMeAvatar': {
    400: 'Não foi possível salvar a foto. Escolha outra imagem e tente de novo.',
  },

  // PP-248. O 429 do pedido de link de validação não traz `code` (é o limite
  // por hora da conta): o texto genérico de "muitas tentativas" não diz que o
  // que se esgotou foram os LINKS. A tela soma o `Retry-After` quando vem.
  'auth.emailVerificationRequest': {
    429: 'Você já pediu muitos links de validação na última hora. Aguarde um pouco e tente de novo.',
  },

  // PP-248. O 400 SEM `code` da confirmação é a validação do corpo (token
  // vazio ou fora do formato): para quem abriu o link, é um link inválido —
  // "alguns dados enviados não foram aceitos" não diria nada.
  'auth.emailVerificationConfirm': {
    400: 'Este link de validação não é válido. Confira se ele foi aberto inteiro, como veio no e-mail.',
  },

  'user.get': {
    404: 'Não encontramos essa conta.',
  },

  'user.create': {
    400: 'Revise os dados da conta: algum campo não foi aceito.',
    // Decisão 6: três 403 distintos (fora de escopo, bundle GAV-only, ator não
    // pagana). Em todos, a ação do usuário é a mesma — pedir acesso a quem tem.
    403: 'Você não pode criar contas com esse perfil ou nesse estabelecimento.',
    // PP-250: o login é o e-mail; o conflito com `code` (`EMAIL_TAKEN`) já vem
    // do catálogo compartilhado — este é o de um 409 sem código.
    409: 'Este e-mail já está em uso por outra conta.',
  },

  'user.update': {
    400: 'Revise os dados da conta: algum campo não foi aceito.',
    403: 'Você não pode administrar contas com esse perfil ou estabelecimento.',
    404: 'Não encontramos essa conta.',
    // PP-250: o login é o e-mail; o conflito com `code` (`EMAIL_TAKEN`) já vem
    // do catálogo compartilhado — este é o de um 409 sem código.
    409: 'Este e-mail já está em uso por outra conta.',
  },

  'user.deactivate': {
    403: 'Você não pode desativar contas com esse perfil ou estabelecimento.',
    404: 'Não encontramos essa conta.',
  },

  // PP-385. A revogação é lógica (PP-384): revogar de novo uma concessão já
  // revogada — ou que outro administrador acabou de revogar — é 404. Para quem
  // clicou, o que importa é que ela já não vale; a tela relê a lista.
  'user.revokeGrant': {
    404: 'Esta concessão já tinha sido revogada. A lista foi atualizada.',
  },

  'voucher.get': {
    404: 'Não encontramos nenhum voucher com esse código.',
  },

  'voucher.issue': {
    404: 'Benefício ou beneficiário não encontrado.',
  },

  'voucher.pdf': {
    404: 'Voucher não encontrado.',
  },

  'voucher.sendEmail': {
    404: 'Voucher não encontrado.',
  },

  // O 429 genérico fala em "tentativas"; aqui o limite é de downloads, e a
  // tela ainda acrescenta o tempo de espera (`describeExportRateLimit`).
  'voucher.export': {
    429: EXPORT_RATE_LIMITED,
  },

  'account.export': {
    429: EXPORT_RATE_LIMITED,
  },

  // A conta do parceiro (PP-577; portado do App, PP-143). O 403 SEM código é o
  // operador de balcão — ou qualquer perfil sem `canViewPartnerStatementPage`.
  // Com `FORBIDDEN_ESTABLISHMENT` o código vence e a frase é a de
  // `sharedMessages.ts`.
  'account.summary': {
    403: 'A conta do parceiro não está disponível para o seu perfil.',
    404: 'Não encontramos a conta deste estabelecimento.',
  },

  'account.entries': {
    403: 'A conta do parceiro não está disponível para o seu perfil.',
    404: 'Não encontramos a conta deste estabelecimento.',
  },

  // PP-555. Textos de `POST /validations` (a leitura desde o PP-611, a baixa desde o PP-618).
  // Os 403 sem `code` não dizem qual permissão falta, e o genérico não
  // diz O QUE falta nem a quem pedir. O 403 com `CODE_CONSUME_FORBIDDEN` (código
  // digitado) é da camada 1 e não passa por aqui.
  'validation.read': {
    // Corpo malformado: o usuário não tem como agir além de repetir ou acionar o suporte.
    400: 'Não foi possível ler este voucher. Tente de novo; se continuar, fale com o suporte.',
    403: 'Seu usuário não tem permissão para ler vouchers. Peça ao administrador para revisar suas permissões.',
    429: 'Muitas leituras em sequência. Aguarde alguns segundos e tente de novo.',
  },

  'validation.consume': {
    400: 'Não foi possível confirmar a baixa. Revise os vouchers e tente de novo; se continuar, fale com o suporte.',
    403: 'Seu usuário não tem permissão para dar baixa em vouchers. Peça ao administrador para revisar suas permissões.',
    // Baixa unitária e em lote dividem a operação: o texto vale para as duas e
    // explica o limite de 100 vouchers do lote.
    413: 'O pedido de baixa é grande demais. Em lote são até 100 vouchers por vez: confirme em partes menores.',
    429: 'Muitas baixas em sequência. Aguarde alguns segundos e tente de novo.',
  },

  // O mesmo orçamento de export de `voucher.export` (429 com `Retry-After`).
  'statement.export': {
    404: 'Extrato não encontrado.',
    429: EXPORT_RATE_LIMITED,
  },

  'statement.list': {
    403: 'Você não tem acesso aos extratos desse estabelecimento.',
  },

  'statement.get': {
    404: 'Extrato não encontrado.',
  },

  'statement.attach': {
    400: 'O arquivo anexado não foi aceito. Tente enviar de novo.',
    404: 'Extrato não encontrado.',
    // O 409 de `PATCH /statements/:id` significa outra coisa — transição
    // ilegal — e chega com `STATEMENT_ILLEGAL_TRANSITION`. É a operação que
    // separa os dois; ver design.md, Decisão 1.
    409: 'Este extrato não aceita mais anexos na situação atual.',
  },

  'statement.transition': {
    403: 'Você não tem permissão para essa ação no extrato.',
    // O outro 422 desta rota chega com STATEMENT_ATTACHMENT_REQUIRED e é
    // resolvido pela camada 1. A AUSÊNCIA do código é o que discrimina este.
    422: 'Informe o motivo para concluir esta ação.',
  },

  // O 404 das rotas por parceiro junta inexistente, desativado e fora do
  // recorte de quem chama — de propósito, na API (PP-138).
  'statementWindow.update': {
    400: 'Dia de fechamento inválido.',
    404: 'Parceiro não encontrado.',
  },

  'statementWindow.history': {
    404: 'Parceiro não encontrado.',
  },

  'benefit.update': {
    400: 'Estabelecimento informado não existe.',
    404: 'Benefício não encontrado.',
  },

  'beneficiary.update': {
    400: 'Perfil incompatível com o tipo de beneficiário.',
    404: 'Beneficiário não encontrado.',
  },

  'establishment.get': {
    404: 'Estabelecimento não encontrado.',
  },

  'establishment.update': {
    404: 'Estabelecimento não encontrado.',
  },

  'upload.presign': {
    400: 'Tipo de anexo não suportado.',
    403: 'Você não tem permissão para anexar esse tipo de arquivo.',
    413: 'O arquivo é grande demais. Envie um arquivo menor.',
    422: 'Formato de arquivo não aceito.',
  },

  // Equipe do estabelecimento (PP-734): portado do App. 409
  // `TEMPORARY_PASSWORD_PENDING` (sem texto próprio em `sharedMessages.ts` nesta
  // base): a API recusa exigir troca quando a senha atual é temporária, vigente
  // OU vencida; o texto cobre os dois casos.
  'team.resetPassword': {
    409: 'A senha atual deste operador é temporária e ainda precisa ser trocada por ele. Se ela já venceu, gere uma nova senha temporária.',
  },

  // Equipe do estabelecimento (PP-734): 409 `USER_INACTIVE` (sem texto próprio em
  // `sharedMessages.ts` nesta base), o único 409 desta rota; uma conta
  // desativada não entra, então a senha não serviria.
  'team.temporaryPassword': {
    409: 'Reative a conta do operador antes de gerar uma senha temporária.',
    429: 'Muitas senhas geradas em sequência. Aguarde um pouco e tente de novo.',
  },

  // Equipe do estabelecimento (PP-729): o operador aberto por id não existe (ou
  // não é deste estabelecimento). O 403 `TARGET_NOT_OPERATOR` tem texto próprio
  // no catálogo por `code`.
  'team.get': {
    404: 'Operador não encontrado.',
  },

  // Equipe do estabelecimento (PP-647): portado de `team.create` do App. Com
  // `temporaryPassword: true` a API recusa uma senha menor que o mínimo da
  // temporária (`TEMPORARY_PASSWORD_TOO_SHORT`, sem texto próprio em
  // `sharedMessages.ts` nesta base); a tela valida o mínimo antes, então isto
  // só aparece se o servidor mudar o mínimo no meio.
  'team.create': {
    400: 'Revise os dados do operador: algum campo não foi aceito.',
    // O e-mail repetido (`EMAIL_TAKEN`) chega com código e o código vence; este
    // cobre o resto (ex.: perfil de operador com permissões incompletas).
    409: 'Não foi possível criar o operador por um conflito com os dados informados ou com a configuração do perfil de operador deste estabelecimento. Confira os dados e, se continuar, fale com o suporte.',
  },

  // Foto de perfil (PP-736): o mesmo texto do `upload.presign` nos limites de
  // tamanho e formato; o tipo e o tamanho já são conferidos no navegador antes.
  'upload.avatarPresign': {
    413: 'O arquivo é grande demais. Envie um arquivo menor.',
    422: 'Formato de arquivo não aceito.',
  },

  // Reenvio do TSE por chave (PP-344). Os códigos `TSE_REPLAY_*` do voucher-api
  // são desta tela só e NÃO moram em `sharedMessages.ts` (compartilhado com o
  // App, que nunca chama estas rotas): cada um tem um status próprio por
  // operação, então o par (operação, status) já os separa. O 403 cobre os dois
  // casos — sem a flag (sem código) e `SUPERADMIN_REQUIRED` —, e a ação é a
  // mesma. "Central": o servidor também recusa um `pagana` preso a um
  // estabelecimento.
  'syncOps.replayContext': {
    403: 'Só um superadmin Pagana central com a permissão “Reenviar registros do TSE” pode usar esta tela.',
  },

  'syncOps.replay': {
    400: 'Revise o recurso, as chaves e o motivo: o servidor não aceitou o pedido. Nada foi reenviado.',
    403: 'Só um superadmin Pagana central com a permissão “Reenviar registros do TSE” pode reenviar.',
    // TSE_REPLAY_REJECTED
    502: 'O gav-tse recusou o reenvio. Nada foi reenviado. Confira o recurso e as chaves.',
    // TSE_REPLAY_UNAVAILABLE — o gav-tse certamente não aceitou.
    503: 'O gav-tse está indisponível agora. Nada foi reenviado; tente de novo em instantes.',
    // TSE_REPLAY_UNCONFIRMED — timeout, 502/504 de intermediário ou 202
    // ilegível: o gav-tse PODE ter aceito. Repetir abriria um segundo job.
    504: 'O gav-tse não confirmou o reenvio: ele pode ter sido aceito e estar rodando. Não repita agora — peça a um responsável para conferir o log do gav-tse antes.',
  },

  'syncOps.replayJob': {
    403: 'Só um superadmin Pagana central com a permissão “Reenviar registros do TSE” pode acompanhar reenvios.',
    // TSE_REPLAY_JOB_NOT_FOUND
    404: 'Não encontramos esse reenvio no gav-tse (o histórico guarda só os 100 mais recentes). Isso não quer dizer que ele não rodou.',
    // TSE_REPLAY_REJECTED
    502: 'O gav-tse recusou a consulta do andamento. O reenvio, se aceito, continua rodando.',
    // TSE_REPLAY_UNAVAILABLE
    503: 'Não foi possível atualizar o andamento agora — o reenvio continua.',
  },

  // PP-91 — caixa de notificações. O 404 de marcar lida é "não é sua" ou já
  // sumiu; para quem clicou, a lista só precisa ser relida.
  'notification.markRead': {
    404: 'Esta notificação não está mais na sua caixa. A lista foi atualizada.',
  },

  // O 400 da escrita de preferências sem `code`: um tipo ou canal fora do
  // catálogo (o canal bloqueado tem código próprio, `NOTIFICATION_PREFERENCE_LOCKED`,
  // em `sharedMessages`). A ação é reler a matriz, e a tela já faz isso no erro.
  'notification.updatePreferences': {
    400: 'Não foi possível salvar as preferências: a lista de tipos pode ter mudado. Recarregamos a tela, confira e tente de novo.',
  },

  // PP-345 — escrita da política de sincronização. Os 422 desta rota são
  // várias recusas de ESTADO (empresa sem data de início, unidade ativada sob
  // empresa que não sincroniza, pausa que AMPLIARIA o escopo, documento que o
  // gav-tse não aceitaria); a tela barra antes as que consegue ver, e esta
  // frase cobre as demais sem repetir o texto técnico do servidor.
  'syncPolicy.writeCompany': {
    404: 'Não encontramos essa empresa entre as que você administra.',
    422: 'Essa política não pode ser gravada assim: confira a data de início e se a mudança não deixaria alguma unidade sincronizando sem querer.',
  },

  'syncPolicy.writeUnit': {
    404: 'Não encontramos essa unidade entre as que você administra.',
    // `UNIT_NOT_ACTIVATABLE`: a unidade não está ativa no TSE. Por (op,
    // status) e não em `sharedMessages.ts` (que tem paridade com o App).
    409: 'Esta unidade não está ativa no TSE e não pode sincronizar. Ative-a lá primeiro.',
    422: 'Essa política não pode ser gravada assim: a empresa precisa sincronizar antes da unidade, e pausar uma unidade não pode deixar a empresa sincronizando inteira.',
  },
} satisfies Partial<Record<ApiOperation, Record<number, string>>>
