import { expect, test } from '@playwright/test'
import { login } from './helpers'

// Ciclo de caixa em /parceiro/validar só com teclado (PP-670): a pistola é um
// teclado que digita o QR e termina com Enter, então `keyboard.type` + Enter a
// simula.
//
// PRÉ-REQUISITOS (ver e2e/README.md): este spec CONSOME um voucher de verdade.
// - E2E_PARTNER_EMAIL: usuário de estabelecimento com permissão de validar, no
//   staging com VITE_PARTNER_WEB ligada (a senha é a mesma E2E_PASSWORD).
// - E2E_PARTNER_QR: payload do QR de um voucher ATIVO emitido para esse
//   estabelecimento e ainda não utilizado. Cada voucher serve para UMA execução.
// Sem as duas variáveis o spec é pulado, não falha.
//
// Seletores lidos de:
// - src/features/validation/components/QrInput.tsx: campo "Leitura do QR".
// - ConfirmDelivery.tsx: seção "Conferência da entrega", botão "Confirmar entrega".
// - ValidationResult.tsx: título "Brinde validado!" / "Já utilizado", botão
//   "Concluir entrega" / "Tentar novamente".
const EMAIL = process.env.E2E_PARTNER_EMAIL
const QR = process.env.E2E_PARTNER_QR

// Sessão própria (sem o storageState do teste.central).
test.use({ storageState: { cookies: [], origins: [] } })

test.skip(!EMAIL || !QR, 'E2E_PARTNER_EMAIL e E2E_PARTNER_QR não definidas')

test('ciclo de caixa com a pistola, só teclado (parceiro)', async ({ page }) => {
  await login(page, EMAIL!)
  await page.goto('/parceiro/validar')

  const field = page.getByLabel('Leitura do QR')
  await expect(field).toBeFocused({ timeout: 20_000 })

  await test.step('ler o QR com a pistola simulada', async () => {
    await page.keyboard.type(QR!)
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Conferência da entrega')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('button', { name: 'Confirmar entrega' })).toBeFocused()
  })

  await test.step('Enter confirma a entrega', async () => {
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Brinde validado!' })).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByRole('button', { name: 'Concluir entrega' })).toBeFocused()
  })

  await test.step('Enter conclui e o campo volta limpo e em foco', async () => {
    await page.keyboard.press('Enter')
    await expect(field).toBeFocused()
    await expect(field).toHaveValue('')
  })

  await test.step('a segunda leitura do mesmo QR mostra "Já utilizado"', async () => {
    await page.keyboard.type(QR!)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: /já utilizado/i })).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByRole('button', { name: 'Tentar novamente' })).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(field).toBeFocused()
  })
})
