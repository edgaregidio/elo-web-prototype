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
        technicalMessage: 'Benefit not eligible for beneficiary kind',
        code: 'BENEFIT_NOT_ELIGIBLE_FOR_KIND',
      }),
    )

    expect(notify.error).toHaveBeenCalledWith(
      'Erro ao emitir voucher',
      'Este benefício não pode ser emitido para esse tipo de beneficiário. Escolha outro benefício ou ajuste os tipos elegíveis.',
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
