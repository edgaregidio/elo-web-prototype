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
// - E2E_PARTNER_CODE (opcional, PP-881): código de 6 caracteres de OUTRO voucher
//   ativo do estabelecimento. O usuário precisa de "Dar baixa por código"
//   (`canConsumeByCode`). Sem a variável, só o teste do código é pulado.
//
// Seletores lidos de:
// - src/features/validation/components/QrInput.tsx: campo "Leitura do QR".
// - ConfirmDelivery.tsx: seção "Conferência da entrega", botão "Confirmar entrega".
// - ValidationResult.tsx: título "Brinde validado!" / "Já utilizado", botão
//   "Concluir entrega" / "Tentar novamente".
const EMAIL = process.env.E2E_PARTNER_EMAIL
const QR = process.env.E2E_PARTNER_QR
const CODE = process.env.E2E_PARTNER_CODE

// Sessão própria (sem o storageState do teste.central).
test.use({ storageState: { cookies: [], origins: [] } })

test.skip(!EMAIL, 'E2E_PARTNER_EMAIL não definida')

test('ciclo de caixa com a pistola, só teclado (parceiro)', async ({ page }) => {
  test.skip(!QR, 'E2E_PARTNER_QR não definida')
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

test('baixa por código digitado (PP-881)', async ({ page }) => {
  test.skip(!CODE, 'E2E_PARTNER_CODE não definida')
  await login(page, EMAIL!)
  await page.goto('/parceiro/validar')

  const field = page.getByLabel('Leitura do QR')
  await expect(field).toBeFocused({ timeout: 20_000 })
  await expect(field).toHaveAttribute('placeholder', /Digite o código/)

  await test.step('digitar o código e teclar Enter abre a conferência', async () => {
    await page.keyboard.type(CODE!)
    await page.keyboard.press('Enter')
    await expect(page.getByLabel('Conferência da entrega')).toBeVisible({ timeout: 20_000 })
  })

  await test.step('confirmar a entrega dá baixa', async () => {
    await page.keyboard.press('Enter')
    await expect(page.getByRole('heading', { name: 'Brinde validado!' })).toBeVisible({
      timeout: 20_000,
    })
  })
})
