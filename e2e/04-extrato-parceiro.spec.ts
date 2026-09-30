import { expect, test, type Page, type Request } from '@playwright/test'
import { login, USERS } from './helpers'

// Seletores lidos de:
// - src/pages/Partners.tsx + src/components/list/DataTable.tsx: título
//   "Parceiros"; cada linha leva um <Link> para /parceiros/:id na 1ª coluna.
// - src/pages/PartnerDetails.tsx: seção "Extrato mensal" (vazia: "Nenhum
//   extrato encontrado para este estabelecimento."), botão "Mais opções" por
//   extrato → "Ver Detalhes" → modal com título "Extrato de <mês>" e botão
//   "Fechar".
// SÓ LEITURA: nenhum clique em Aprovar/Rejeitar/Pagar/Anexar. O teste também
// falha se o app mandar qualquer escrita (POST/PUT/PATCH/DELETE) à API.
const MAX_PARTNERS_TO_TRY = 10

/** Escritas feitas pelo app (fetch/xhr), fora da renovação de sessão. */
function trackWrites(page: Page): Request[] {
  const writes: Request[] = []
  page.on('request', (request) => {
    const isApiCall = ['fetch', 'xhr'].includes(request.resourceType())
    if (isApiCall && request.method() !== 'GET' && !/\/auth\//.test(request.url())) {
      writes.push(request)
    }
  })
  return writes
}

test('extrato do parceiro, só leitura (teste.central)', async ({ page }) => {
  await test.step('login', async () => {
    await login(page, USERS.central)
  })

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
    const emptyStatements = page.getByText('Nenhum extrato encontrado para este estabelecimento.')
    let found = false
    for (const href of partnerHrefs.slice(0, MAX_PARTNERS_TO_TRY)) {
      await page.goto(href)
      await expect(page.getByRole('heading', { name: 'Extrato mensal' })).toBeVisible({
        timeout: 20_000,
      })
      await expect(moreOptions.first().or(emptyStatements)).toBeVisible({ timeout: 20_000 })
      if (await moreOptions.first().isVisible()) {
        found = true
        break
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
