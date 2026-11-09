import { expect, test } from '@playwright/test'
import { authFile } from './helpers'

// Sessão de teste.central já aberta por `auth.setup.ts` — sem login pela UI
// aqui (ver o comentário de `trace` em playwright.config.ts).
test.use({ storageState: authFile('central') })

// Seletores lidos de src/pages/Verification.tsx (rota /consultar em
// src/routes.tsx): título "Consultar voucher", campo com placeholder
// "CÓDIGO BRINDE", botão "ESCANEAR", recibo com "Código Voucher" e, no erro,
// "Código não encontrado no sistema GAV.".
// YSTBJR: voucher de casal da PRE, CONSUMIDO no LUGANO em 12/10/2026 — um
// voucher consumido não muda mais de estado, então serve de fixture estável
// (o anterior, 8583G2, era da PAR e sumiu quando ela foi apagada de staging).
// Consultar por código exige `canConsumeByCode` no teste.central (PP-593).
const CODE = 'YSTBJR'

test('consultar código (teste.central)', async ({ page }) => {
  await test.step('abrir Consultar', async () => {
    await page.goto('/consultar')
    await expect(page.getByRole('heading', { level: 1, name: 'Consultar voucher' })).toBeVisible()
  })

  await test.step(`consultar ${CODE}`, async () => {
    await page.getByPlaceholder('CÓDIGO BRINDE').fill(CODE)
    await page.getByRole('button', { name: 'ESCANEAR' }).click()
  })

  await test.step('o recibo mostra o código, sem erro', async () => {
    await expect(page.getByText('Código Voucher')).toBeVisible({ timeout: 20_000 })
    // O input guarda o código como `value`, não como texto. No recibo o código
    // aparece duas vezes (sob "Código Voucher" e no rodapé do código de
    // barras): a primeira ocorrência é a de "Código Voucher".
    await expect(page.getByText(CODE, { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Código não encontrado no sistema GAV.')).toHaveCount(0)
  })
})
