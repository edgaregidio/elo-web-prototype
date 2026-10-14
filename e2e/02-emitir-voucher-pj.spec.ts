import { expect, test } from '@playwright/test'
import { authFile } from './helpers'

// Sessão de teste.central já aberta por `auth.setup.ts` — sem login pela UI
// aqui (ver o comentário de `trace` em playwright.config.ts).
test.use({ storageState: authFile('central') })

// Seletores lidos de:
// - src/pages/Vouchers.tsx: botão "Novo Voucher", abas de status ("Todos"),
//   busca "Pesquisar por código, benefício, beneficiário ou parceiro...",
//   ação da linha "Enviar ticket do voucher por e-mail", modal "Enviar Voucher
//   por E-mail" com "Confirmar Envio", toasts "Voucher emitido com sucesso!"
//   (descrição "Voucher #CÓDIGO gerado para NOME.") e "E-mail enfileirado!".
// - src/features/vouchers/components/IssueVoucherModal.tsx: combobox
//   "Beneficiário", "Empresa emissora" (vínculo em mais de uma empresa) e
//   "Selecione o Benefício"; botão "Emitir Voucher".
// - src/components/common/Combobox.tsx: Headless UI (role combobox/option).
// Emite um voucher REAL em staging, sempre para o PJ "E2E Pagana" — que é
// pré-requisito do ambiente e nunca é criado por este teste.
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

// Sem retry neste arquivo: cada execução emite um voucher real e envia um
// e-mail de verdade; repetir na CI (retries: 1 na config) emitiria outro.
test.describe.configure({ retries: 0 })

test('emitir voucher PJ e reenviar e-mail (teste.central)', async ({ page }) => {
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
        '(cadastre-o em Brindes › PJ); este teste não o cria.',
    ).toBeVisible({ timeout: 15_000 })
    await option.click()
    await expect(field).toHaveValue(BENEFICIARY)
  })

  await test.step('escolher empresa emissora (se pedida) e um benefício', async () => {
    const benefit = page.getByRole('combobox', { name: 'Selecione o Benefício' })
    await expect(benefit).toBeEnabled()

    // teste.central tem vínculo em mais de uma empresa (7): o modal sempre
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
    expect(code, 'o toast de emissão deveria trazer o código do voucher').not.toBe('')
  })

  // Criado depois do toast: `hasText` captura o valor de `code` na hora.
  const voucherRow = () => page.getByRole('row').filter({ hasText: code })

  await test.step('o voucher aparece na lista', async () => {
    await page.getByRole('button', { name: 'Todos', exact: true }).click()
    await page
      .getByPlaceholder('Pesquisar por código, benefício, beneficiário ou parceiro...')
      .fill(code)
    await expect(voucherRow()).toBeVisible({ timeout: 20_000 })
    await expect(voucherRow()).toContainText(BENEFICIARY)
  })

  await test.step('reenviar o e-mail do voucher', async () => {
    await voucherRow().getByRole('button', { name: 'Enviar ticket do voucher por e-mail' }).click()
    await expect(page.getByText('Enviar Voucher por E-mail')).toBeVisible()
    await page.getByRole('button', { name: 'Confirmar Envio' }).click()
    await expect(
      page.getByText('E-mail enfileirado!'),
      `o envio deveria ser aceito (o "${BENEFICIARY}" precisa ter e-mail cadastrado)`,
    ).toBeVisible({ timeout: 20_000 })
  })
})
