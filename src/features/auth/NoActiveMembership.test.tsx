import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { MainRoutes } from '../../routes'
import { AuthProvider } from './context/AuthContext'
import { clearTokens } from './storage/token-store'

// sub user-123, tenant gav, establishmentId null, permissions [], exp 9999999999
const MOCK_ACCESS_TOKEN =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyIsInRlbmFudCI6ImdhdiIsImVzdGFibGlzaG1lbnRJZCI6bnVsbCwicGVybWlzc2lvbnMiOltdLCJ0b2tlblZlcnNpb24iOjAsImlhdCI6MTc4NTQ0MzY5MSwiZXhwIjo5OTk5OTk5OTk5fQ.signature'

const ME_BASE = {
  id: 'user-123',
  login: 'gav.central@example.com',
  name: 'Central Sem Vínculo',
  email: 'gav.central@example.com',
  role: { id: 'r1', name: 'GAV_CENTRAL', label: 'Central GAV' },
  // `GET /vouchers` (e a rota /vouchers) pedem canReadQrCodeAndCode.
  permissions: ['canReadQrCodeAndCode', 'canIssueVouchers'],
  establishment: null,
  active: true,
  pagana: false,
}

vi.mock('../../components/@core/CustomToast', () => ({
  notify: { success: vi.fn(), error: vi.fn(), warning: vi.fn() },
}))

vi.mock('./hooks/use-permission', () => ({
  usePermission: () => ({
    user: null,
    isPagana: false,
    hasPermission: (flag: string) => flag === 'canIssueVouchers' || flag === 'canReadQrCodeAndCode',
    hasAnyPermission: () => false,
    hasAllPermissions: () => false,
    hasCapability: () => false,
    canViewMonetaryTotals: false,
    can: (requirement: unknown) =>
      requirement === 'canReadQrCodeAndCode' ||
      (typeof requirement === 'object' &&
        requirement !== null &&
        'any' in requirement &&
        Array.isArray(requirement.any) &&
        requirement.any.includes('canIssueVouchers')),
    isPermissionsCatalogLoading: false,
    hasPermissionsCatalogError: false,
  }),
}))

const server = setupServer(
  http.post('*/auth/login', () =>
    HttpResponse.json({ accessToken: MOCK_ACCESS_TOKEN, refreshToken: 'refresh-1' }),
  ),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'bypass' }))
afterEach(() => {
  server.resetHandlers()
  clearTokens()
})
afterAll(() => server.close())

function renderApp() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always' },
      mutations: { retry: false },
    },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <MainRoutes />
        </AuthProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

async function entrar() {
  const user = userEvent.setup()
  await user.type(screen.getByLabelText('E-mail ou login'), 'gav.central@example.com')
  await user.type(screen.getByLabelText('Senha'), '12345678')
  await user.click(screen.getByRole('button', { name: /entrar no sistema/i }))
  return user
}

describe('Conta sem vínculo (NO_ACTIVE_MEMBERSHIP)', () => {
  it('após o login, o primeiro 403 NO_ACTIVE_MEMBERSHIP troca o app pela tela explicativa', async () => {
    // /auth/me SEM o campo `memberships` (API antiga): só o 403 pode disparar a tela.
    server.use(
      http.get('*/auth/me', () => HttpResponse.json(ME_BASE)),
      http.get('*/vouchers', () =>
        HttpResponse.json(
          { code: 'NO_ACTIVE_MEMBERSHIP', message: 'No active membership' },
          { status: 403 },
        ),
      ),
    )
    renderApp()

    const user = await entrar()

    expect(
      await screen.findByText(/Sua conta ainda não está vinculada a nenhuma empresa/),
    ).toBeInTheDocument()
    expect(screen.getByText(/Peça a um administrador da GAV para vinculá-la/)).toBeInTheDocument()
    // A tela substitui o layout inteiro: nada de lista quebrada por trás.
    expect(screen.queryByRole('heading', { name: 'Vouchers' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sair' }))

    expect(await screen.findByLabelText('E-mail ou login')).toBeInTheDocument()
  })

  it('conta sem vínculo ainda troca a própria senha pelo painel (PP-258)', async () => {
    server.use(
      http.get('*/auth/me', () => HttpResponse.json({ ...ME_BASE, memberships: [], cities: [] })),
    )
    renderApp()
    const user = await entrar()
    await screen.findByText(/Sua conta ainda não está vinculada a nenhuma empresa/)
    await user.click(screen.getByRole('link', { name: /Trocar minha senha/ }))
    expect(await screen.findByRole('heading', { name: 'Meu painel' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Alterar senha' }))
    expect(screen.getByLabelText('Senha atual')).toBeInTheDocument()
  })

  it('com `memberships: []` no /auth/me, a tela aparece sem esperar um 403', async () => {
    const vouchersHandler = vi.fn(() =>
      HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
    )
    server.use(
      http.get('*/auth/me', () => HttpResponse.json({ ...ME_BASE, memberships: [], cities: [] })),
      http.get('*/vouchers', vouchersHandler),
    )
    renderApp()

    await entrar()

    expect(
      await screen.findByText(/Sua conta ainda não está vinculada a nenhuma empresa/),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Vouchers' })).not.toBeInTheDocument()
  })

  it('conta com vínculo entra no app normalmente', async () => {
    server.use(
      http.get('*/auth/me', () =>
        HttpResponse.json({
          ...ME_BASE,
          memberships: [
            {
              company: { id: 'c1', name: 'PORTO ALTO RESORT' },
              allUnits: false,
              units: [{ id: 'u1', name: 'GRAMADO - DIA' }],
            },
          ],
          cities: [],
        }),
      ),
      http.get('*/vouchers', () =>
        HttpResponse.json({ items: [], total: 0, limit: 50, offset: 0 }),
      ),
    )
    renderApp()

    await entrar()

    expect(await screen.findByRole('heading', { name: 'Vouchers' })).toBeInTheDocument()
    await waitFor(() => {
      expect(screen.queryByText(/não está vinculada/)).not.toBeInTheDocument()
    })
  })
})
