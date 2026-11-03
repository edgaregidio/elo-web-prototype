import { useState, useEffect } from 'react'
import { SidebarLeft } from './SidebarLeft'
import { Navbar } from './Navbar'
import { Outlet } from 'react-router-dom'
import { EmailVerificationBanner } from '../../features/auth/components/EmailVerificationBanner'
import {
  PARTNER_CONTENT_CLASS,
  PARTNER_MAIN_CLASS,
  PartnerHeader,
  PartnerShell,
} from '../../features/partner/components/PartnerShell'
import { usePartnerArea } from '../../features/auth/permissions/use-partner-area'
import { WorkContextProvider } from '../../features/context/WorkContextProvider'

/**
 * `bare`: só a moldura interna, sem menu nem barra (ex.: `/conta` de uma conta
 * sem vínculo, onde o menu levaria a listas que respondem 403). A árvore é a
 * MESMA nos dois modos — o `<Outlet />` fica no mesmo lugar —, então alternar
 * não remonta a página.
 */
export function DefaultLayout({ bare = false }: { bare?: boolean }) {
  const partnerArea = usePartnerArea()
  const partnerFrame = partnerArea && !bare
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [isRetracted, setIsRetracted] = useState(false)

  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('theme') || 'light'
    } catch {
      return 'light'
    }
  })

  useEffect(() => {
    const root = window.document.documentElement
    if (theme === 'dark') {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
    try {
      localStorage.setItem('theme', theme)
    } catch {
      // Armazenamento indisponível (modo privado, cota esgotada, etc.): o
      // tema ainda funciona nesta sessão, só não persiste.
    }
  }, [theme])

  const toggleTheme = () => {
    setTheme((prevTheme) => (prevTheme === 'light' ? 'dark' : 'light'))
  }

  const handleToggleRetract = () => {
    setIsRetracted(!isRetracted)
  }

  const menuProps = {
    isOpen: isSidebarOpen,
    isRetracted,
    toggleMobile: () => setIsSidebarOpen(!isSidebarOpen),
    toggleRetract: handleToggleRetract,
  }

  // Empresa, sala e período valem para o shell inteiro (cabeçalho e telas).
  return (
    <WorkContextProvider>
      <div className="flex h-screen overflow-hidden bg-page transition-colors duration-300">
        {!bare && (partnerArea ? <PartnerShell {...menuProps} /> : <SidebarLeft {...menuProps} />)}

        <div className="flex-1 flex flex-col min-w-0">
          {!bare &&
            (partnerArea ? (
              <PartnerHeader
                isOpen={isSidebarOpen}
                toggleMobile={menuProps.toggleMobile}
                theme={theme}
                toggleTheme={toggleTheme}
              />
            ) : (
              <Navbar
                toggleMobile={() => setIsSidebarOpen(!isSidebarOpen)}
                theme={theme}
                toggleTheme={toggleTheme}
              />
            ))}

          {/* PP-248: em toda tela autenticada, inclusive no modo `bare` (`/conta`
              sem vínculo) — o aviso é da conta, não do menu. */}
          <EmailVerificationBanner />

          {/* Contém os elementos absolutos (inclusive sr-only) na área de rolagem. */}
          <main
            className={`relative min-w-0 flex-1 overflow-x-hidden overflow-y-auto ${
              partnerFrame ? PARTNER_MAIN_CLASS : 'p-6 md:p-10'
            }`}
          >
            <div className={partnerFrame ? PARTNER_CONTENT_CLASS : 'max-w-7xl mx-auto'}>
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </WorkContextProvider>
  )
}
