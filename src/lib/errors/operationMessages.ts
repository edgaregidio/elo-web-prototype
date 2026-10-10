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

  'user.get': {
    404: 'Não encontramos essa conta.',
  },

  'user.create': {
    400: 'Revise os dados da conta: algum campo não foi aceito.',
    // Decisão 6: três 403 distintos (fora de escopo, bundle GAV-only, ator não
    // pagana). Em todos, a ação do usuário é a mesma — pedir acesso a quem tem.
    403: 'Você não pode criar contas com esse perfil ou nesse estabelecimento.',
    409: 'Este login já está em uso por outra conta.',
  },

  'user.update': {
    400: 'Revise os dados da conta: algum campo não foi aceito.',
    403: 'Você não pode administrar contas com esse perfil ou estabelecimento.',
    404: 'Não encontramos essa conta.',
    409: 'Este login já está em uso por outra conta.',
  },

  'user.deactivate': {
    403: 'Você não pode desativar contas com esse perfil ou estabelecimento.',
    404: 'Não encontramos essa conta.',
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

  'benefit.create': {
    400: 'Estabelecimento informado não existe.',
  },

  'benefit.update': {
    400: 'Estabelecimento informado não existe.',
    404: 'Benefício não encontrado.',
  },

  'beneficiary.create': {
    // Decisão 6: dois 400 distintos (perfil de empresa num beneficiário casal e
    // vice-versa). Uma frase cobre os dois, e a correção é a mesma.
    400: 'Perfil incompatível com o tipo de beneficiário.',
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
