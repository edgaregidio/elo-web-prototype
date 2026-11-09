import { expect, test } from '@playwright/test'
import { authFile, trackWrites } from './helpers'

// Sessão de teste.central já aberta por `auth.setup.ts` — sem login pela UI
// aqui (ver o comentário de `trace` em playwright.config.ts).
test.use({ storageState: authFile('central') })

// Seletores lidos de:
// - src/pages/Partners.tsx + src/components/list/DataTable.tsx: título
//   "Parceiros", busca "Nome, documento, cidade ou segmento..."; cada linha
//   leva um <Link> para /parceiros/:id.
// - src/pages/partner/PartnerPage.tsx: <nav aria-label="Abas do parceiro"> com
//   NavLinks; "Financeiro" leva a /parceiros/:id/financeiro.
// - src/features/partners/financial/PartnerFinancialTab.tsx: cada linha da
//   tabela de extratos leva um <Link> (`getRowHref`) para
//   /financeiro/extratos/:parceiro/:AAAA-MM (exige `canReviewStatements`).
// - src/pages/StatementDetailPage.tsx: título "Extrato — <parceiro>",
//   "Progresso do extrato", "Brindes consumidos", "Valor a repassar".
// SÓ LEITURA: nenhum clique em Aprovar/Rejeitar/Pagar/Anexar. O teste também
// falha se o app mandar qualquer escrita (POST/PUT/PATCH/DELETE) à API.
//
// LUGANO: o parceiro do filtro de sincronização de staging (1026), o que tem
// extratos mensais (09, 10 e 11/2026 em 09/11/2026). Staging tem ~1.600
// parceiros e só 3 com extrato, então varrer os primeiros da lista em ordem
// alfabética não acha nenhum: o teste busca este pelo nome.
const PARTNER = 'LUGANO'

test('extrato do parceiro, só leitura (teste.central)', async ({ page }) => {
  const writes = trackWrites(page)

  await test.step(`abrir o parceiro ${PARTNER}`, async () => {
    await page.goto('/parceiros')
    await expect(page.getByRole('heading', { level: 1, name: 'Parceiros' })).toBeVisible()
    await page.getByPlaceholder('Nome, documento, cidade ou segmento...').fill(PARTNER)
    // Nome EXATO: "LUGANO SÃO LUIS" e "CAFETERIA ... LUGANO ..." também casam
    // com a busca.
    const row = page
      .getByRole('table')
      .getByRole('row')
      .filter({ has: page.getByText(PARTNER, { exact: true }) })
    await expect(row, `parceiro "${PARTNER}" não encontrado na lista`).toHaveCount(1, {
      timeout: 20_000,
    })
    await row.getByRole('link').first().click()
    await expect(page).toHaveURL(/\/parceiros\/[^/?]+/)
  })

  await test.step('abrir a aba Financeiro', async () => {
    await page
      .getByRole('navigation', { name: 'Abas do parceiro' })
      .getByRole('link', { name: 'Financeiro' })
      .click()
    await expect(page).toHaveURL(/\/parceiros\/[^/?]+\/financeiro/)
  })

  await test.step('abrir um extrato e conferir o conteúdo', async () => {
    const statementLink = page.getByRole('table').locator('a[href*="/financeiro/extratos/"]')
    await expect(
      statementLink.first(),
      `"${PARTNER}" não tem extrato mensal no ambiente`,
    ).toBeVisible({ timeout: 20_000 })
    await statementLink.first().click()
    await expect(page).toHaveURL(/\/financeiro\/extratos\/[^/]+\/\d{4}-\d{2}/)
    await expect(page.getByRole('heading', { level: 1, name: /^Extrato/ })).toBeVisible({
      timeout: 20_000,
    })
    await expect(page.getByText('Progresso do extrato', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Brindes consumidos', { exact: true }).first()).toBeVisible()
    await expect(page.getByText('Valor a repassar', { exact: true }).first()).toBeVisible()
  })

  await test.step('nenhuma transição foi acionada', async () => {
    // A aprovação unitária abre o `BatchConfirmDialog` do fechamento em lote
    // (PP-73), não um modal próprio.
    await expect(page.getByRole('dialog', { name: /extratos$/ })).toHaveCount(0)
    expect(
      writes.map((request) => `${request.method()} ${request.url()}`),
      'o fluxo é só leitura: nenhuma escrita deveria ter sido enviada à API',
    ).toEqual([])
  })
})
