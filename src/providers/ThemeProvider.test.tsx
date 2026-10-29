import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ThemeProvider } from './ThemeProvider'
import { useTheme } from './use-theme'
import { mockSystemColorScheme } from '../test/match-media'

function Probe() {
  const { preference, resolvedTheme, setPreference, toggleTheme } = useTheme()
  return (
    <div>
      <p data-testid="state">{`${preference}/${resolvedTheme}`}</p>
      <button onClick={toggleTheme}>alternar</button>
      <button onClick={() => setPreference('system')}>sistema</button>
      <button onClick={() => setPreference('light')}>claro</button>
    </div>
  )
}

const renderProbe = () =>
  render(
    <ThemeProvider>
      <Probe />
    </ThemeProvider>,
  )
const state = () => screen.getByTestId('state').textContent
const isDarkClass = () => document.documentElement.classList.contains('dark')

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  localStorage.clear()
  document.documentElement.classList.remove('dark')
})

describe('ThemeProvider (PP-749)', () => {
  it('sem preferência salva, abre no tema do sistema (escuro)', () => {
    mockSystemColorScheme(true)
    renderProbe()
    expect(state()).toBe('system/dark')
    expect(isDarkClass()).toBe(true)
  })

  it('sem preferência salva e sistema claro, abre claro', () => {
    mockSystemColorScheme(false)
    renderProbe()
    expect(state()).toBe('system/light')
    expect(isDarkClass()).toBe(false)
  })

  it('escolha explícita salva vence o sistema', () => {
    mockSystemColorScheme(true)
    localStorage.setItem('theme', 'light')
    renderProbe()
    expect(state()).toBe('light/light')
    expect(isDarkClass()).toBe(false)
  })

  it('a mudança do sistema só vale com "system"', () => {
    const media = mockSystemColorScheme(false)
    renderProbe()
    act(() => media.set(true))
    expect(state()).toBe('system/dark')
    expect(isDarkClass()).toBe(true)

    // Escolha explícita: o ouvinte sai e o sistema deixa de mandar.
    return userEvent.click(screen.getByRole('button', { name: 'claro' })).then(() => {
      expect(media.listenerCount()).toBe(0)
      act(() => media.set(false))
      act(() => media.set(true))
      expect(state()).toBe('light/light')
      expect(isDarkClass()).toBe(false)
    })
  })

  it('alternar grava a escolha oposta ao tema aplicado e persiste', async () => {
    mockSystemColorScheme(true)
    renderProbe()
    await userEvent.click(screen.getByRole('button', { name: 'alternar' }))
    expect(state()).toBe('light/light')
    expect(localStorage.getItem('theme')).toBe('light')
    expect(isDarkClass()).toBe(false)
    await userEvent.click(screen.getByRole('button', { name: 'alternar' }))
    expect(state()).toBe('dark/dark')
    expect(localStorage.getItem('theme')).toBe('dark')
    expect(isDarkClass()).toBe(true)
  })

  it('voltar para "sistema" volta a seguir o sistema', async () => {
    const media = mockSystemColorScheme(true)
    localStorage.setItem('theme', 'light')
    renderProbe()
    await userEvent.click(screen.getByRole('button', { name: 'sistema' }))
    expect(state()).toBe('system/dark')
    act(() => media.set(false))
    expect(state()).toBe('system/light')
  })

  it('localStorage indisponível não quebra a troca na sessão atual', async () => {
    mockSystemColorScheme(false)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('indisponível')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('indisponível')
    })
    renderProbe()
    expect(state()).toBe('system/light')
    await userEvent.click(screen.getByRole('button', { name: 'alternar' }))
    expect(state()).toBe('dark/dark')
    expect(isDarkClass()).toBe(true)
  })
})
