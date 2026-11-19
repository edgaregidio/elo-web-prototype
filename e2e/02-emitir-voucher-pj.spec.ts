import { expect, test } from '@playwright/test'
import { authFile } from './helpers'

// Sessão de teste.central já aberta por `auth.setup.ts` — sem login pela UI
// aqui (ver o comentário de `trace` em playwright.config.ts).
test.use({ storageState: authFile('central') })

// Seletores lidos de:
// - src/pages/Vouchers.tsx: botão "Novo Voucher", abas de status ("Todos"),
//   busca "Pesquisar por código, código do brinde, benefício, beneficiário ou parceiro..." e o
//   toast "Voucher emitido com sucesso!" (descrição "Voucher #CÓDIGO gerado
//   para NOME.").
// - src/features/vouchers/components/IssueVoucherModal.tsx: combobox
//   "Beneficiário", "Empresa emissora" (vínculo em mais de uma empresa) e
//   "Selecione o Benefício"; botão "Emitir Voucher".
// - src/components/common/Combobox.tsx: Headless UI (role combobox/option).
// Emite um voucher REAL em staging, sempre para o PJ "E2E Pagana" — que é
// pré-requisito do ambiente e nunca é criado por este teste. É um PJ
// inventado, só do Elo de staging, SEM e-mail de propósito: staging manda
// e-mail de verdade, e o teste não reenvia o ticket (decisão de 09/11/2026).
// O código no toast e a busca por código exigem `canConsumeByCode` no
// teste.central (PP-593); sem ele o toast traz o prefixo do id e a busca não
// acha a linha.
const BENEFICIARY = 'E2E Pagana'

/**
 * Escapa metacaracteres de regex (PP-109 review): `BENEFICIARY` vira parte
 * literal do padrão abaixo, e hoje não quebra só porque "E2E Pagana" não tem
 * nenhum. Um pré-requisito renomeado para algo como "E2E Pagana Ltda." ou
 * "E2E (Pagana)" faria o `.`/`()` virarem metacaractere de verdade.
 */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Sem retry neste arquivo: cada execução emite um voucher real; repetir na CI
// (retries: 1 na config) emitiria outro.
test.describe.configure({ retries: 0 })

test('emitir voucher PJ (teste.central)', async ({ page }) => {
  await test.step('abrir Vouchers e o modal Novo Voucher', async () => {
    await page.goto('/vouchers')
    await expect(page.getByRole('heading', { level: 1, name: 'Vouchers' })).toBeVisible()
    await page.getByRole('button', { name: /Novo Voucher/ }).click()
    await expect(page.getByRole('heading', { name: 'Novo Voucher' })).toBeVisible()
  })

  await test.step(`escolher o beneficiário PJ "${BENEFICIARY}"`, async () => {
    const field = page.getByRole('combobox', { name: 'Beneficiário', exact: true })
    await field.click()
    await field.fill(BENEFICIARY)
    // Nome EXATO, e sem `.first()`: um "E2E Pagana Ltda" listado antes
    // receberia um voucher de verdade. O nome acessível da opção junta o rótulo
    // com a dica do tipo (PF/PJ), então a igualdade vai no texto do rótulo.
    // Duas opções com o mesmo nome fazem o clique falhar (strict mode), e o
    // teste se recusa a emitir.
    const option = page
      .getByRole('option')
      .filter({ has: page.getByText(BENEFICIARY, { exact: true }) })
    await expect(
      option,
      `Beneficiário PJ "${BENEFICIARY}" não encontrado no ambiente. Ele é pré-requisito do e2e ` +
        '(ver e2e/README.md); este teste não o cria.',
    ).toBeVisible({ timeout: 15_000 })
    await option.click()
    await expect(field).toHaveValue(BENEFICIARY)
  })

  await test.step('escolher empresa emissora (se pedida) e um benefício', async () => {
    const benefit = page.getByRole('combobox', { name: 'Selecione o Benefício' })
    await expect(benefit).toBeEnabled()

    // teste.central tem vínculo em mais de uma empresa (6): o modal sempre
    // pede a empresa que carimba o voucher, para este usuário. Decidido pelo
    // usuário fixo do teste, não por uma corrida contra o carregamento das
    // empresas (que mostra "Carregando empresas..." antes do combobox) — uma
    // lentidão momentânea de staging não pode decidir "não precisa de
    // empresa" e travar o fluxo em `canSubmit`. Qualquer empresa serve.
    const company = page.getByRole('combobox', { name: 'Empresa emissora' })
    await expect(company).toBeVisible({ timeout: 15_000 })
    await company.click()
    await page.getByRole('option').first().click()
    await expect(company).not.toHaveValue('')

    await benefit.click()
    const firstBenefit = page.getByRole('option').first()
    await expect(firstBenefit, 'nenhum benefício emitível listado no modal').toBeVisible({
      timeout: 15_000,
    })
    await firstBenefit.click()
    await expect(benefit).not.toHaveValue('')
  })

  let code = ''

  await test.step('emitir e ler o código no toast', async () => {
    const issue = page.getByRole('button', { name: 'Emitir Voucher', exact: true })
    await expect(issue).toBeEnabled()
    await issue.click()

    await expect(page.getByText('Voucher emitido com sucesso!')).toBeVisible({ timeout: 20_000 })
    const description = page.getByText(
      new RegExp(`^Voucher #\\S+ gerado para ${escapeRegExp(BENEFICIARY)}\\.$`),
    )
    await expect(description).toBeVisible()
    const match = (await description.innerText()).match(/#(\S+) gerado/)
    code = match?.[1] ?? ''
    // O código de voucher tem 6 caracteres; sem `canConsumeByCode` o toast
    // mostra os 8 primeiros do id no lugar, e a busca abaixo não acharia nada.
    expect(
      code,
      'o toast deveria trazer o código de 6 caracteres (teste.central precisa de canConsumeByCode)',
    ).toMatch(/^[A-Z0-9]{6}$/)
  })

  await test.step('o voucher aparece na lista', async () => {
    const voucherRow = page.getByRole('row').filter({ hasText: code })
    await page.getByRole('button', { name: 'Todos', exact: true }).click()
    await page
      .getByPlaceholder(
        'Pesquisar por código, código do brinde, benefício, beneficiário ou parceiro...',
      )
      .fill(code)
    await expect(voucherRow).toBeVisible({ timeout: 20_000 })
    await expect(voucherRow).toContainText(BENEFICIARY)
  })
})
