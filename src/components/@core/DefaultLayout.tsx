import { useState, useEffect } from 'react'
import { SidebarLeft } from './SidebarLeft'
import { Navbar } from './Navbar'
import { Link, Outlet } from 'react-router-dom'

/**
 * `bare`: só a moldura interna, sem menu nem barra (ex.: `/conta` de uma conta
 * sem vínculo, onde o menu levaria a listas que respondem 403). A árvore é a
 * MESMA nos dois modos — o `<Outlet />` fica no mesmo lugar —, então alternar
 * não remonta a página. `backLink`: um "Voltar" para `/` abaixo da página
 * (só onde há para onde voltar, como a `/conta`).
 */
export function DefaultLayout({
  bare = false,
  backLink = false,
}: {
  bare?: boolean
  backLink?: boolean
}) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [isRetracted, setIsRetracted] = useState(false)

  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('theme') || 'light'
  })

  useEffect(() => {
    const root = window.document.documentElement
    if (theme === 'dark') {
      root.classList.add('dark')
    } else {
      root.classList.remove('dark')
    }
    localStorage.setItem('theme', theme)
  }, [theme])

  const toggleTheme = () => {
    setTheme((prevTheme) => (prevTheme === 'light' ? 'dark' : 'light'))
  }

  const handleToggleRetract = () => {
    setIsRetracted(!isRetracted)
  }

  return (
    <div className="flex h-screen overflow-hidden bg-page transition-colors duration-300">
      {!bare && (
        <SidebarLeft
          isOpen={isSidebarOpen}
          isRetracted={isRetracted}
          toggleMobile={() => setIsSidebarOpen(!isSidebarOpen)}
          toggleRetract={handleToggleRetract}
        />
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {!bare && (
          <Navbar
            toggleMobile={() => setIsSidebarOpen(!isSidebarOpen)}
            theme={theme}
            toggleTheme={toggleTheme}
          />
        )}

        <main className="flex-1 overflow-y-auto p-6 md:p-10">
          <div className="max-w-7xl mx-auto">
            <Outlet />
            {backLink && (
              <Link
                to="/"
                className="mt-6 block text-center text-sm font-bold text-text-muted hover:text-primary"
              >
                Voltar
              </Link>
            )}
          </div>
        </main>
      </div>
    </div>
  )
}
