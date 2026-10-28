import { afterEach, describe, expect, it, vi } from 'vitest'
import { SESSION_END_NOTICES } from '../session-end-notices'
import {
  clearTokens,
  pushSessionEndNotice,
  readEndReason,
  saveTokens,
  takeSessionEndNotices,
} from './token-store'

describe('token-store', () => {
  afterEach(() => {
    vi.restoreAllMocks()
    localStorage.clear()
  })

  it('a limpeza grava o motivo ANTES de remover o par (quem ouve a remoção já o lê)', () => {
    saveTokens({ accessToken: 'a', refreshToken: 'r' })
    const reasonsAtRemoval: (string | null)[] = []
    const removeItem = Storage.prototype.removeItem
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(function (this: Storage, key) {
      reasonsAtRemoval.push(readEndReason())
      removeItem.call(this, key)
    })
    clearTokens('expired')
    expect(reasonsAtRemoval).toEqual(['expired', 'expired'])
  })
})

describe('token-store: fila de avisos de fim de sessão (PP-556)', () => {
  afterEach(() => {
    localStorage.clear()
  })

  it('a limpeza com motivo enfileira o aviso com título, texto e instante', () => {
    clearTokens('expired')
    expect(takeSessionEndNotices()).toEqual([
      {
        title: 'Sessão encerrada',
        message: 'Sua sessão expirou. Entre novamente.',
        at: expect.any(Number),
      },
    ])
  })

  it('logout voluntário não enfileira nada', () => {
    clearTokens('logout')
    clearTokens()
    expect(takeSessionEndNotices()).toEqual([])
  })

  it('o aviso fica na fila da aba (sessionStorage) até ser tirado; tirar esvazia', () => {
    clearTokens('session_revoked')
    // Um reload antes de o login mostrar: a fila continua lá.
    expect(sessionStorage.getItem('pagana_session_end_notices')).not.toBeNull()
    expect(takeSessionEndNotices()).toHaveLength(1)
    expect(takeSessionEndNotices()).toEqual([])
  })

  it('o motivo continua indo para as outras abas pelo localStorage, como antes', () => {
    clearTokens('password_changed')
    expect(readEndReason()).toBe('password_changed')
  })

  it('dois fins seguidos: dois avisos, do mais antigo ao mais novo', () => {
    clearTokens('password_changed')
    clearTokens('deactivated')
    expect(takeSessionEndNotices().map((n) => `${n.title} | ${n.message}`)).toEqual([
      `Senha alterada | ${SESSION_END_NOTICES.password_changed.message}`,
      `Sessão encerrada | ${SESSION_END_NOTICES.deactivated.message}`,
    ])
  })

  it('o mesmo motivo não entra duas vezes', () => {
    clearTokens('expired')
    clearTokens('expired')
    pushSessionEndNotice(SESSION_END_NOTICES.expired)
    expect(takeSessionEndNotices()).toHaveLength(1)
  })

  it('limite de 3: o mais antigo sai', () => {
    pushSessionEndNotice(SESSION_END_NOTICES.expired, 1)
    pushSessionEndNotice(SESSION_END_NOTICES.password_changed, 2)
    pushSessionEndNotice(SESSION_END_NOTICES.session_revoked, 3)
    pushSessionEndNotice(SESSION_END_NOTICES.password_change_required, 4)
    expect(takeSessionEndNotices().map((n) => n.at)).toEqual([2, 3, 4])
  })

  it('fila ilegível no storage: tratada como vazia', () => {
    sessionStorage.setItem('pagana_session_end_notices', '{quebrado')
    expect(takeSessionEndNotices()).toEqual([])
    sessionStorage.setItem('pagana_session_end_notices', JSON.stringify([{ title: 1 }, 'x']))
    expect(takeSessionEndNotices()).toEqual([])
  })
})
