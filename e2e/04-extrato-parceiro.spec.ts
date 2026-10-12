import { expect, test } from '@playwright/test'
import { authFile, trackWrites } from './helpers'

// Sessão de teste.central já aberta por `auth.setup.ts` — sem login pela UI
// aqui (ver o comentário de `trace` em playwright.config.ts).
test.use({ storageState: authFile('central') })

// Seletores lidos de:
// - src/pages/Partners.tsx + src/components/list/DataTable.tsx: título
//   "Parceiros"; cada linha leva um <Link> para /parceiros/:id na 1ª coluna.
// - src/pages/partner/PartnerPage.tsx: <nav aria-label="Abas do parceiro"> com
//   NavLinks; "Financeiro" leva a /parceiros/:id/financeiro.
// - src/features/partners/financial/PartnerFinancialTab.tsx: filtros com label
//   "Ano"/"Status" e, na célula Período de cada linha, um botão
//   "Abrir extrato MM/AAAA" que abre o popover.
// - src/features/partners/statement-flow/StatementPopover.tsx: heading
//   "Extrato de <mês>", "Progresso da Fatura", "Brindes Consumidos",
//   "Valor a Repassar", botão "Fechar".
// SÓ LEITURA: nenhum clique em Aprovar/Rejeitar/Pagar/Anexar. O teste também
// falha se o app mandar qualquer escrita (POST/PUT/PATCH/DELETE) à API.
const MAX_PARTNERS_TO_TRY = 10
/** Espera por "Abrir extrato" em cada parceiro antes de passar ao próximo. */
const STATEMENTS_WAIT_MS = 10_000
/** Cada espera de navegação por parceiro (aba visível; URL do Financeiro). */
const NAVIGATION_BUDGET_MS = 10_000
/** Login, lista de parceiros, detalhe do extrato e folga. */
const FIXED_BUDGET_MS = 60_000

test('extrato do parceiro, só leitura (teste.central)', async ({ page }) => {
  // Pior caso: todos os MAX_PARTNERS_TO_TRY parceiros sem extrato, cada um
  // custando goto (10 s) + aba visível (10 s) + URL do Financeiro (10 s) +
  // espera por "Abrir extrato" (10 s): 10 × 40 s = 400 s, mais o fixo (60 s)
  // = 460 s. O timeout global de 60 s (playwright.config.ts) trocaria a
  // mensagem clara "nenhum dos primeiros..." por um timeout genérico.
  test.setTimeout(
    FIXED_BUDGET_MS + MAX_PARTNERS_TO_TRY * (3 * NAVIGATION_BUDGET_MS + STATEMENTS_WAIT_MS),
  )

  const writes = trackWrites(page)
  let partnerHrefs: string[] = []

  await test.step('abrir Parceiros', async () => {
    await page.goto('/parceiros')
    await expect(page.getByRole('heading', { level: 1, name: 'Parceiros' })).toBeVisible()
    const links = page.getByRole('table').getByRole('link')
    await expect(links.first(), 'a lista de parceiros veio vazia').toBeVisible({ timeout: 20_000 })
    partnerHrefs = (
      await links.evaluateAll((els) => els.map((el) => el.getAttribute('href') ?? ''))
    ).filter((href) => /\/parceiros\/[^/?]+/.test(href))
    expect(partnerHrefs.length).toBeGreaterThan(0)
  })

  const openStatement = page.getByRole('button', { name: /^Abrir extrato / })

  await test.step('abrir um parceiro com extratos', async () => {
    // Não dá para decidir pelo texto "Nenhum extrato encontrado.": a tabela
    // pode mostrar carregamento antes da resposta. Espera-se o botão
    // "Abrir extrato" por um tempo curto; sem ele, próximo parceiro.
    let found = false
    for (const href of partnerHrefs.slice(0, MAX_PARTNERS_TO_TRY)) {
      try {
        // Dentro do `try`: um `goto` que falhe (net::ERR_*), um parceiro
        // lento, desativado (404) ou com tela de erro também passa ao
        // próximo, em vez de derrubar a busca inteira. `goto` com o próprio
        // timeout: sem ele, `navigationTimeout` é 0 (só o timeout do teste
        // limita), e um parceiro que trava no `load` consome o orçamento dos
        // outros 9.
        await page.goto(href, { timeout: NAVIGATION_BUDGET_MS })
        const financeTab = page
          .getByRole('navigation', { name: 'Abas do parceiro' })
          .getByRole('link', { name: 'Financeiro' })
        await financeTab.waitFor({ state: 'visible', timeout: NAVIGATION_BUDGET_MS })
        await financeTab.click()
        await page.waitForURL(/\/parceiros\/[^/?]+\/financeiro/, {
          timeout: NAVIGATION_BUDGET_MS,
        })
        await openStatement.first().waitFor({ state: 'visible', timeout: STATEMENTS_WAIT_MS })
        found = true
        break
      } catch {
        // Sem a aba, sem extrato neste parceiro, ou não carregou a tempo:
        // tenta o próximo.
      }
    }
    expect(
      found,
      `nenhum dos primeiros ${MAX_PARTNERS_TO_TRY} parceiros tem extrato mensal no ambiente`,
    ).toBe(true)
  })

  await test.step('abrir o extrato, conferir o conteúdo e fechar', async () => {
    await openStatement.first().click()
    const detailTitle = page.getByRole('heading', { name: /^Extrato de / })
    await expect(detailTitle).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText('Progresso da Fatura')).toBeVisible()
    await expect(page.getByText('Brindes Consumidos')).toBeVisible()
    await expect(page.getByText('Valor a Repassar')).toBeVisible()
    await page.getByRole('button', { name: 'Fechar', exact: true }).click()
    await expect(detailTitle).toHaveCount(0)
  })

  await test.step('nenhuma transição foi acionada', async () => {
    // A aprovação unitária abre o `BatchConfirmDialog` do fechamento em lote
    // (PP-73), não mais um modal "Aprovar Fatura?" próprio.
    await expect(page.getByRole('dialog', { name: /extratos$/ })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Rejeitar Fatura?' })).toHaveCount(0)
    expect(
      writes.map((request) => `${request.method()} ${request.url()}`),
      'o fluxo é só leitura: nenhuma escrita deveria ter sido enviada à API',
    ).toEqual([])
  })
})
