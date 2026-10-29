import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppearanceSection } from './AppearanceSection'
import { ThemeToggleButton } from '../../../components/@core/ThemeToggleButton'
import { ThemeProvider } from '../../../providers/ThemeProvider'
import { useTheme } from '../../../providers/use-theme'
import { mockSystemColorScheme } from '../../../test/match-media'

function Header() {
  const { resolvedTheme, toggleTheme } = useTheme()
  return <ThemeToggleButton theme={resolvedTheme} toggleTheme={toggleTheme} />
}

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  document.documentElement.classList.remove('dark')
})

describe('AppearanceSection (PP-749)', () => {
  it('as três opções; sem escolha salva "Sistema" está marcada', () => {
    mockSystemColorScheme(false)
    render(
      <ThemeProvider>
        <AppearanceSection />
      </ThemeProvider>,
    )
    expect(screen.getByRole('radio', { name: /Claro/ })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: /Escuro/ })).not.toBeChecked()
    expect(screen.getByRole('radio', { name: /Sistema/ })).toBeChecked()
  })

  it('o botão do cabeçalho e a seção alteram o mesmo estado', async () => {
    mockSystemColorScheme(false)
    render(
      <ThemeProvider>
        <Header />
        <AppearanceSection />
      </ThemeProvider>,
    )
    await userEvent.click(screen.getByRole('radio', { name: /Escuro/ }))
    expect(document.documentElement.classList.contains('dark')).toBe(true)
    expect(localStorage.getItem('theme')).toBe('dark')

    await userEvent.click(screen.getByRole('button', { name: 'Alternar tema' }))
    expect(document.documentElement.classList.contains('dark')).toBe(false)
    expect(screen.getByRole('radio', { name: /Claro/ })).toBeChecked()
    expect(localStorage.getItem('theme')).toBe('light')
  })
})
