import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AccountMenu } from './AccountMenu'
import type { InstallPrompt } from '../../pwa/useInstallPrompt'

let mockPartnerArea = true
let mockInstall: InstallPrompt
const mockPrompt = vi.fn()

vi.mock('../../features/auth/context/use-auth', () => ({
  useAuth: () => ({ user: { name: 'Maria Souza', role: 'Operador' }, logout: vi.fn() }),
}))
vi.mock('../../features/auth/permissions/use-partner-area', () => ({
  usePartnerArea: () => mockPartnerArea,
}))
vi.mock('../../features/auth/components/ScopeSummary', () => ({ ScopeSummary: () => null }))
vi.mock('../../pwa/useInstallPrompt', () => ({ useInstallPrompt: () => mockInstall }))

async function openMenu() {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <AccountMenu theme="light" toggleTheme={vi.fn()} />
    </MemoryRouter>,
  )
  await user.click(screen.getByRole('button', { name: 'Menu da conta' }))
  return user
}

describe('AccountMenu: "Instalar o app" (PP-687)', () => {
  beforeEach(() => {
    mockPartnerArea = true
    mockPrompt.mockReset().mockResolvedValue(true)
    mockInstall = { canPrompt: false, isIos: false, isInstalled: false, prompt: mockPrompt }
  })

  it('com o prompt nativo disponível, mostra o item e o abre ao clicar', async () => {
    mockInstall = { ...mockInstall, canPrompt: true }
    const user = await openMenu()

    await user.click(screen.getByRole('menuitem', { name: 'Instalar o app' }))

    expect(mockPrompt).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('no Safari do iPhone, abre o diálogo com a instrução em vez do prompt', async () => {
    mockInstall = { ...mockInstall, isIos: true }
    const user = await openMenu()

    await user.click(screen.getByRole('menuitem', { name: 'Instalar o app' }))

    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(
      /Toque em\s*Compartilhar e depois em\s*Adicionar à Tela de Início/,
    )
    expect(mockPrompt).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Entendi' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('com o app já instalado (standalone), o item não aparece', async () => {
    mockInstall = { ...mockInstall, canPrompt: true, isIos: true, isInstalled: true }
    await openMenu()
    expect(screen.queryByRole('menuitem', { name: 'Instalar o app' })).not.toBeInTheDocument()
  })

  it('em navegador sem suporte e fora do iOS, o item não aparece', async () => {
    await openMenu()
    expect(screen.getByRole('menuitem', { name: 'Minha conta' })).toBeInTheDocument()
    expect(screen.queryByRole('menuitem', { name: 'Instalar o app' })).not.toBeInTheDocument()
  })

  it('fora da área do parceiro (painel da GAV), o item não aparece', async () => {
    mockPartnerArea = false
    mockInstall = { ...mockInstall, canPrompt: true }
    await openMenu()
    expect(screen.queryByRole('menuitem', { name: 'Instalar o app' })).not.toBeInTheDocument()
  })
})
