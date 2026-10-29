import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { HOME_STATEMENTS_PARAMS, useHomeFinance } from './use-home-finance'
import { currentMonth } from '../../account/account'
import { getAccountSummary } from '../../account/api/account-api'
import { listStatements } from '../../statements/api/statements-api'

const perm = vi.hoisted(() => ({ statement: true, monthly: true }))
vi.mock('../../auth/hooks/use-permission', () => ({
  usePermission: () => ({
    can: (p: string) =>
      (p === 'canViewPartnerStatementPage' && perm.statement) ||
      (p === 'canViewMonthlyHistory' && perm.monthly),
  }),
}))
const session = vi.hoisted(() => ({ establishmentId: 'est-1' as string | null }))
vi.mock('../../auth/context/use-auth', () => ({
  useAuth: () => ({ user: { establishmentId: session.establishmentId } }),
}))
vi.mock('../../statements/api/statements-api', () => ({ listStatements: vi.fn() }))
vi.mock('../../account/api/account-api', () => ({ getAccountSummary: vi.fn() }))

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return renderHook(() => useHomeFinance(), { wrapper })
}

beforeEach(() => {
  vi.resetAllMocks()
  perm.statement = true
  perm.monthly = true
  session.establishmentId = 'est-1'
  vi.mocked(listStatements).mockResolvedValue({ items: [], total: 0, limit: 5, offset: 0 })
  vi.mocked(getAccountSummary).mockResolvedValue({} as never)
})

describe('useHomeFinance', () => {
  it('com as duas flags pede os 5 extratos mais recentes e o saldo do mês corrente', async () => {
    const { result } = setup()
    await waitFor(() => expect(result.current.statements.isSuccess).toBe(true))
    await waitFor(() => expect(result.current.balance.isSuccess).toBe(true))
    expect(result.current.enabled).toBe(true)
    expect(HOME_STATEMENTS_PARAMS).toEqual({ limit: 5, sort: '-period' })
    expect(listStatements).toHaveBeenCalledWith({ limit: 5, sort: '-period' })
    expect(getAccountSummary).toHaveBeenCalledWith('est-1', { period: currentMonth() })
  })

  it.each([
    ['sem canViewPartnerStatementPage', { statement: false, monthly: true }],
    ['sem canViewMonthlyHistory', { statement: true, monthly: false }],
    ['sem nenhuma das duas', { statement: false, monthly: false }],
  ])('%s nenhuma chamada sai', async (_name, flags) => {
    Object.assign(perm, flags)
    const { result } = setup()
    expect(result.current.enabled).toBe(false)
    // Dá tempo de uma consulta indevida disparar.
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(listStatements).not.toHaveBeenCalled()
    expect(getAccountSummary).not.toHaveBeenCalled()
  })

  it('sem establishmentId na sessão o saldo não é pedido, mas os extratos sim', async () => {
    session.establishmentId = null
    const { result } = setup()
    await waitFor(() => expect(result.current.statements.isSuccess).toBe(true))
    expect(getAccountSummary).not.toHaveBeenCalled()
  })
})
