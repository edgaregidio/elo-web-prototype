import { beforeEach, describe, expect, it, vi } from 'vitest'
import { notify } from '../../components/@core/CustomToast'
import { webErrorPresenter } from './errorPresenter'
import { AppError } from './AppError'

vi.mock('../../components/@core/CustomToast', () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}))

describe('webErrorPresenter', () => {
  beforeEach(() => {
    vi.mocked(notify.error).mockClear()
  })

  it('mostra o título explícito quando fornecido', () => {
    const error = new AppError({ kind: 'VALIDATION', message: 'Dados inválidos aqui.' })
    webErrorPresenter.present(error, { title: 'Erro ao validar' })

    expect(notify.error).toHaveBeenCalledWith('Erro ao validar', 'Dados inválidos aqui.')
  })

  it('usa um título default por kind quando nenhum é fornecido', () => {
    const error = new AppError({ kind: 'NETWORK', message: 'Sem conexão.' })
    webErrorPresenter.present(error)

    expect(notify.error).toHaveBeenCalledWith('Falha de conexão', 'Sem conexão.')
  })

  it('usa getErrorMessage para resolver o texto, priorizando o código conhecido', () => {
    const error = new AppError({
      kind: 'CONFLICT',
      message: 'texto que não deveria aparecer',
      code: 'STATEMENT_ILLEGAL_TRANSITION',
    })
    webErrorPresenter.present(error, { title: 'Falha' })

    const [[, message]] = vi.mocked(notify.error).mock.calls
    expect(message).toBe(
      'Esta ação não é permitida na situação atual do extrato. Atualize para ver a situação mais recente.',
    )
  })
})
