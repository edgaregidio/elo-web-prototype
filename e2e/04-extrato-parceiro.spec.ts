import { expect, test } from '@playwright/test'
import { authFile, trackWrites } from './helpers'

// Sessão de teste.central já aberta por `auth.setup.ts` — sem login pela UI
// aqui (ver o comentário de `trace` em playwright.config.ts).
test.use({ storageState: authFile('central') })

// Seletores lidos de:
// - src/pages/Partners.tsx + src/components/list/DataTable.tsx: título
//   "Parceiros"; cada linha leva um <Link> para /parceiros/:id na 1ª coluna.
// - src/pages/PartnerDetails.tsx: seção "Extrato mensal", botão "Mais opções" por
//   extrato → "Ver Detalhes" → modal com título "Extrato de <mês>" e botão
//   "Fechar".
// SÓ LEITURA: nenhum clique em Aprovar/Rejeitar/Pagar/Anexar. O teste também
// falha se o app mandar qualquer escrita (POST/PUT/PATCH/DELETE) à API.
const MAX_PARTNERS_TO_TRY = 10
/** Espera por "Mais opções" em cada parceiro antes de passar ao próximo. */
const STATEMENTS_WAIT_MS = 10_000
/** Orçamento de navegação por parceiro (goto + cabeçalho "Extrato mensal"). */
const NAVIGATION_BUDGET_MS = 10_000
/** Login, lista de parceiros, detalhe do extrato e folga. */
const FIXED_BUDGET_MS = 60_000

test('extrato do parceiro, só leitura (teste.central)', async ({ page }) => {
  // Pior caso: todos os MAX_PARTNERS_TO_TRY parceiros sem extrato, cada um
  // custando as TRÊS esperas do laço abaixo — goto, o cabeçalho "Extrato
  // mensal" (outro NAVIGATION_BUDGET_MS, não o mesmo) e "Mais opções" (10 ×
  // 30 s = 300 s) —, mais o fixo (60 s) = 360 s (PP-109 review: a conta
  // anterior esquecia a segunda espera e reservava só 20 s por parceiro,
  // 260 s no total — com staging lento o teste estourava o timeout no 7º/8º
  // parceiro e caía no timeout genérico em vez da mensagem "nenhum dos
  // primeiros..."). O timeout global de 60 s (playwright.config.ts) trocaria
  // essa mensagem clara por um timeout genérico.
  test.setTimeout(
    FIXED_BUDGET_MS + MAX_PARTNERS_TO_TRY * (2 * NAVIGATION_BUDGET_MS + STATEMENTS_WAIT_MS),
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

  const moreOptions = page.getByRole('button', { name: 'Mais opções' })

  await test.step('abrir um parceiro com extratos', async () => {
    // Não dá para decidir pelo texto "Nenhum extrato encontrado...": ele
    // aparece também enquanto os extratos carregam (a lista é [] até a
    // resposta chegar) e existe duas vezes no DOM (lista mobile e tabela).
    // Espera-se "Mais opções" por um tempo curto; sem ele, próximo parceiro.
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
        await page
          .getByRole('heading', { name: 'Extrato mensal' })
          .waitFor({ state: 'visible', timeout: NAVIGATION_BUDGET_MS })
        await moreOptions.first().waitFor({ state: 'visible', timeout: STATEMENTS_WAIT_MS })
        found = true
        break
      } catch {
        // Sem a seção, sem extrato neste parceiro, ou não carregou a tempo:
        // tenta o próximo.
      }
    }
    expect(
      found,
      `nenhum dos primeiros ${MAX_PARTNERS_TO_TRY} parceiros tem extrato mensal no ambiente`,
    ).toBe(true)
  })

  await test.step('abrir o detalhe de um extrato e fechar', async () => {
    await moreOptions.first().click()
    await page.getByRole('button', { name: 'Ver Detalhes' }).click()
    const detailTitle = page.getByRole('heading', { name: /^Extrato de / })
    await expect(detailTitle).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Fechar', exact: true }).click()
    await expect(detailTitle).toHaveCount(0)
  })

  await test.step('nenhuma transição foi acionada', async () => {
    await expect(page.getByRole('heading', { name: 'Aprovar Fatura?' })).toHaveCount(0)
    await expect(page.getByRole('heading', { name: 'Rejeitar Fatura?' })).toHaveCount(0)
    expect(
      writes.map((request) => `${request.method()} ${request.url()}`),
      'o fluxo é só leitura: nenhuma escrita deveria ter sido enviada à API',
    ).toEqual([])
  })
})
