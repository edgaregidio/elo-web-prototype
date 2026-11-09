import { expect, test } from '@playwright/test'
import { login, USERS } from './helpers'

// Único spec que loga pela UI de verdade (os outros usam `storageState` via
// `auth.setup.ts`): sem trace aqui, a senha de staging nunca é gravada no
// artefato de `playwright-report` (ver o comentário de `trace` em
// playwright.config.ts).
test.use({ trace: 'off' })

// Seletores lidos de:
// - src/components/@core/Navbar.tsx: o cabeçalho é o <nav> que contém o botão
//   "Menu da conta" (a sidebar é o outro <nav>, "Menu principal").
// - src/features/context/ContextBar.tsx (CompanySelector): com um vínculo só
//   (modo 'fixed') a empresa aparece como texto com `title={nome}`, sem o
//   Listbox "Empresa".
// - src/components/@core/AccountMenu.tsx + src/features/auth/components/ScopeSummary.tsx:
//   o menu da conta mostra "EMPRESA · N salas" e o popover "Escopo da conta"
//   lista as salas.
// Escopo esperado em staging (conferido no banco em 09/11/2026, depois que a
// PAR foi apagada em 01–02/10): teste.gramado = PRE, 7 salas — as 5 de
// Gramado, CANELA - NASA e TREINAMENTO. O nome da empresa é lido do próprio
// app, não fixado aqui.
const ROOMS = 7
test('login e escopo no cabeçalho (teste.gramado)', async ({ page }) => {
  await test.step('login', async () => {
    await login(page, USERS.gramado)
  })

  const header = page
    .getByRole('navigation')
    .filter({ has: page.getByRole('button', { name: 'Menu da conta' }) })

  let companyName = ''

  await test.step('menu da conta mostra o escopo com as salas de Gramado', async () => {
    await header.getByRole('button', { name: 'Menu da conta' }).click()
    const menu = page.getByRole('menu', { name: 'Menu da conta' })
    await expect(menu).toBeVisible()

    // ScopeSummary: um vínculo só → "EMPRESA · N salas" (ou a sala, se for uma).
    const scopeButton = menu.getByRole('button', { name: / · / })
    await expect(scopeButton, 'o menu da conta deveria mostrar o escopo do usuário').toBeVisible()
    const scopeLabel = (await scopeButton.innerText()).trim()
    companyName = scopeLabel.split(' · ')[0]?.trim() ?? ''
    expect(companyName, `rótulo de escopo inesperado: "${scopeLabel}"`).not.toBe('')
    // Confere a contagem de salas de verdade, não só que o rótulo tem um
    // " · " — um escopo com 1 ou 3 salas também bateria no `scopeButton` acima.
    expect(scopeLabel, `rótulo de escopo inesperado: "${scopeLabel}"`).toMatch(
      new RegExp(` · ${ROOMS} salas$`),
    )

    await scopeButton.click()
    const scopeDialog = page.getByRole('dialog', { name: 'Escopo da conta' })
    await expect(scopeDialog).toBeVisible()
    await expect(scopeDialog.getByText(companyName, { exact: true })).toBeVisible()
    await expect(scopeDialog.getByText('GRAMADO - DIA', { exact: true })).toBeVisible()
    // ScopeSummary.tsx: cada sala é um `<li>` dentro do `<ul>` aninhado no
    // `<li>` da empresa — `li ul li` pega as salas, não o `<li>` da empresa.
    await expect(scopeDialog.locator('li ul li')).toHaveCount(ROOMS)
    await page.keyboard.press('Escape')
  })

  await test.step('ContextBar mostra a empresa fixa do vínculo', async () => {
    // Modo 'fixed': nome da empresa como texto (title = nome), sem seletor.
    await expect(header.getByTitle(companyName, { exact: true })).toBeVisible()
    await expect(header.getByTitle(companyName, { exact: true })).toHaveText(companyName)
    await expect(header.getByRole('button', { name: 'Empresa', exact: true })).toHaveCount(0)
  })
})
