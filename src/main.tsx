import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { createBrowserRouter, RouterProvider } from 'react-router-dom'
import { AppProviders } from './providers/AppProviders.tsx'
import { env } from '../config/env'
import { installMockApi } from './mocks'

if (env.useMocks) {
  installMockApi()
}

/**
 * Rota única (PP-244): `App` já monta `<MainRoutes/>` (`routes.tsx`), que
 * continua sendo uma árvore `<Routes>` declarativa — nada nela muda. O que
 * importa aqui é o DATA router por baixo: é ele que dá `useBlocker` a quem
 * estiver dentro, em qualquer profundidade (`useLeaveGuard`,
 * `use-leave-guard.ts`), sem precisar reescrever `routes.tsx` em rotas-objeto.
 */
const router = createBrowserRouter([{ path: '*', element: <App /> }])

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
)
