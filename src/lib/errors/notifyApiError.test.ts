import { beforeEach, describe, expect, it, vi } from 'vitest'
import { notify } from '../../components/@core/CustomToast'
import { isReportedGlobally, notifyApiError } from './notifyApiError'
import { httpError, networkError, timeoutError, uploadError } from './factory'

vi.mock('../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

describe('notifyApiError — não duplica a notificação de indisponibilidade', () => {
  beforeEach(() => {
    vi.mocked(notify.error).mockClear()
  })

  it('cala o toast quando a falha de rede já levantou o aviso global', () => {
    // `api-client.ts` chama `reportApiUnavailable()` nesse caso, e o
    // `SystemUnavailable` toma a tela. Um toast em cima conta a mesma coisa
    // duas vezes, com palavras diferentes.
    notifyApiError('Erro ao carregar', networkError('statement.list', new TypeError('offline')))

    expect(notify.error).not.toHaveBeenCalled()
  })

  it('cala o toast também no timeout e no 5xx', () => {
    notifyApiError('Erro ao carregar', timeoutError('statement.list', 15_000))
    notifyApiError(
      'Erro ao carregar',
      httpError('statement.list', 503, { technicalMessage: 'unavailable' }),
    )

    expect(notify.error).not.toHaveBeenCalled()
  })

  it('mostra o toast para erro de negócio, que o aviso global não cobre', () => {
    notifyApiError(
      'Erro ao emitir voucher',
      httpError('voucher.issue', 422, {
        technicalMessage: 'Benefit covers a segment',
        code: 'SEGMENT_NOT_ISSUABLE',
      }),
    )

    expect(notify.error).toHaveBeenCalledWith(
      'Erro ao emitir voucher',
      'Este benefício vale para um segmento inteiro, não para um estabelecimento específico, e por isso ainda não pode ser emitido.',
    )
  })

  it('falha de upload NÃO é indisponibilidade da API, então mantém o toast', () => {
    // O storage é outro serviço; derrubar o banner global por causa dele
    // seria dizer que a API caiu quando ela não caiu.
    const error = uploadError('upload.put', { technicalMessage: 'PUT respondeu 403', status: 403 })

    expect(isReportedGlobally(error)).toBe(false)

    notifyApiError('Erro no envio', error)

    expect(notify.error).toHaveBeenCalledWith(
      'Erro no envio',
      'Não foi possível enviar o arquivo. Verifique sua conexão e tente de novo.',
    )
  })

  it('erro que não é da hierarquia cai no genérico, sem vazar nada', () => {
    notifyApiError('Erro inesperado', new TypeError('x.foo is not a function'))

    const [[, message]] = vi.mocked(notify.error).mock.calls
    expect(message).not.toContain('is not a function')
    expect(message).toContain('Não foi possível concluir a ação')
  })
})
