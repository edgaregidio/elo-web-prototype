import { describe, expect, it } from 'vitest'
import { SessionGoneError } from '../../lib/api/api-client'
import {
  httpError,
  networkError,
  timeoutError,
  unreadableResponseError,
} from '../../lib/errors/factory'
import {
  isUnconfirmedReplay,
  replayErrorMessage,
  UNCONFIRMED_REPLAY_MESSAGE,
  unconfirmedReplayRequestId,
} from './sync-ops-errors'

const coded = (status: number, code?: string) =>
  httpError('syncOps.replay', status, { technicalMessage: 'x', code })

/**
 * PP-344 — depois de um POST de reenvio que falhou, a tela só pode dizer
 * "nada foi reenviado" quando o servidor DISSE isso com um código. Tudo o mais
 * (timeout, rede, 2xx ilegível, 5xx sem código de um proxy, o próprio 504) é
 * "pode ter sido aceito": não repita.
 */
describe('isUnconfirmedReplay', () => {
  it.each([
    ['504 TSE_REPLAY_UNCONFIRMED', coded(504, 'TSE_REPLAY_UNCONFIRMED')],
    ['502 sem código (proxy)', coded(502)],
    ['503 sem código (proxy)', coded(503)],
    ['timeout do cliente', timeoutError('syncOps.replay', 15_000)],
    ['rede', networkError('syncOps.replay', new TypeError('Failed to fetch'))],
    [
      '2xx ilegível',
      unreadableResponseError('syncOps.replay', { technicalMessage: 'sem jobId', status: 200 }),
    ],
    ['exceção desconhecida', new Error('bug')],
  ])('%s → incerto', (_name, err) => {
    expect(isUnconfirmedReplay(err)).toBe(true)
    expect(replayErrorMessage(err)).toBe(UNCONFIRMED_REPLAY_MESSAGE)
  })

  it.each([
    ['400', coded(400)],
    ['403 SUPERADMIN_REQUIRED', coded(403, 'SUPERADMIN_REQUIRED')],
    ['502 TSE_REPLAY_REJECTED', coded(502, 'TSE_REPLAY_REJECTED')],
    ['503 TSE_REPLAY_UNAVAILABLE', coded(503, 'TSE_REPLAY_UNAVAILABLE')],
    ['sessão acabou antes de sair', new SessionGoneError()],
  ])('%s → certamente não aceito', (_name, err) => {
    expect(isUnconfirmedReplay(err)).toBe(false)
    expect(replayErrorMessage(err)).not.toBe(UNCONFIRMED_REPLAY_MESSAGE)
  })

  it('o 504 mostra o código do pedido (o id que foi ao gav-tse), e só ele', () => {
    const id = '3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b'
    const err = httpError('syncOps.replay', 504, {
      technicalMessage: 'x',
      code: 'TSE_REPLAY_UNCONFIRMED',
      responseBody: {
        code: 'TSE_REPLAY_UNCONFIRMED',
        message: `O gav-tse não confirmou o reenvio (detalhe técnico: socket hang up). Não repita sem conferir (pedido ${id}).`,
      },
    })

    expect(unconfirmedReplayRequestId(err)).toBe(id)
    expect(replayErrorMessage(err)).toBe(`${UNCONFIRMED_REPLAY_MESSAGE} Código do pedido: ${id}.`)
    expect(replayErrorMessage(err)).not.toMatch(/socket/)
  })

  it('sem o código do servidor não há id: um 502 de proxy não vira pedido', () => {
    const proxy = httpError('syncOps.replay', 502, {
      technicalMessage: 'x',
      responseBody: { message: 'pedido 3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b' },
    })

    expect(unconfirmedReplayRequestId(proxy)).toBeNull()
    expect(replayErrorMessage(proxy)).toBe(UNCONFIRMED_REPLAY_MESSAGE)
  })

  it('a mensagem incerta pede para não repetir', () => {
    expect(UNCONFIRMED_REPLAY_MESSAGE).toMatch(/pode ter sido aceito/)
    expect(UNCONFIRMED_REPLAY_MESSAGE).toMatch(/Não repita/)
  })
})
