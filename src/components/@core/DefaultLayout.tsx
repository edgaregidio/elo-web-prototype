import { useState, useEffect } from 'react'
import { SidebarLeft } from './SidebarLeft'
import { Navbar } from './Navbar'
import { Outlet } from 'react-router-dom'
import { WorkContextProvider } from '../../features/context/WorkContextProvider'

export function DefaultLayout() {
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

  // Empresa, sala e período valem para o shell inteiro (cabeçalho e telas).
  return (
    <WorkContextProvider>
      <div className="flex h-screen overflow-hidden bg-page transition-colors duration-300">
        <SidebarLeft
          isOpen={isSidebarOpen}
          isRetracted={isRetracted}
          toggleMobile={() => setIsSidebarOpen(!isSidebarOpen)}
          toggleRetract={handleToggleRetract}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <Navbar
            toggleMobile={() => setIsSidebarOpen(!isSidebarOpen)}
            theme={theme}
            toggleTheme={toggleTheme}
          />

          <main className="flex-1 overflow-y-auto p-6 md:p-10">
            <div className="max-w-7xl mx-auto">
              <Outlet />
            </div>
          </main>
        </div>
      </div>
    </WorkContextProvider>
  )
}
