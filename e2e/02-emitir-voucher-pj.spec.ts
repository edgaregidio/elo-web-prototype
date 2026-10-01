import { expect, test } from '@playwright/test'
import { login, USERS } from './helpers'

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

// Sem retry neste arquivo: cada execução emite um voucher real e envia um
// e-mail de verdade; repetir na CI (retries: 1 na config) emitiria outro.
test.describe.configure({ retries: 0 })

test('emitir voucher PJ e reenviar e-mail (teste.central)', async ({ page }) => {
  await test.step('login', async () => {
    await login(page, USERS.central)
  })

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

    // Vínculo em mais de uma empresa (teste.central tem 7): o modal pede a
    // empresa que carimba o voucher. Qualquer uma serve para o fluxo.
    const company = page.getByRole('combobox', { name: 'Empresa emissora' })
    const needsCompany = await company
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true)
      .catch(() => false)
    if (needsCompany) {
      await company.click()
      await page.getByRole('option').first().click()
      await expect(company).not.toHaveValue('')
    }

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
    const description = page.getByText(new RegExp(`^Voucher #\\S+ gerado para ${BENEFICIARY}\\.$`))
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
