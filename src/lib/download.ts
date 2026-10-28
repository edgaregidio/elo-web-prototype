/**
 * Dispara o download de um `Blob` já em memória, criando e descartando o
 * `<a>` temporário que o navegador exige.
 *
 * `appendChild`/`remove` ao redor do `click()`, e não um `<a>` nunca anexado
 * ao DOM: Safari e alguns bloqueadores de pop-up ignoram o clique num
 * elemento fora da árvore. Extraído de `vouchers-api.ts`, que já fazia isto
 * duas vezes (PDF e export), para `StatementInvoicePanel` reaproveitar em vez
 * de reimplementar uma terceira cópia sem o `appendChild`.
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  // Revoga no próximo tick: revogar no mesmo tick do click() corre risco de
  // invalidar a blob URL antes do navegador terminar de iniciar o download
  // (principalmente no Firefox).
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

/**
 * O nome do arquivo que o servidor mandou em `Content-Disposition`
 * (`filename*=UTF-8''...` tem prioridade sobre `filename=`), ou `undefined`
 * quando o header falta, é lixo ou o nome fica vazio. Barras são removidas: o
 * nome vai para `<a download>` e não pode carregar caminho.
 */
export function parseContentDispositionFilename(header: string | null): string | undefined {
  if (!header) return undefined

  const clean = (raw: string): string | undefined => {
    const name = raw.replace(/[/\\]/g, '').trim()
    return name || undefined
  }

  // `decodeURIComponent` só sabe UTF-8: outro charset (RFC 5987 permite
  // ISO-8859-1) cai no `filename=` simples em vez de virar mojibake.
  const extended = /filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i.exec(header)
  if (extended && extended[1].trim().toLowerCase() === 'utf-8') {
    try {
      const decoded = clean(decodeURIComponent(extended[2].trim()))
      if (decoded) return decoded
    } catch {
      // percent-encoding inválido: cai no `filename=` simples.
    }
  }

  // Entre aspas, `\"` é aspa escapada (RFC 6266), não o fim do nome.
  const plain = /filename\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^;]+))/i.exec(header)
  if (!plain) return undefined
  return clean(plain[1] !== undefined ? plain[1].replace(/\\(.)/g, '$1') : plain[2])
}

/**
 * O mesmo `slugify` com que a API monta o nome do extrato
 * (`extrato-<slug>-<AAAA-MM>.<fmt>`): NFD sem diacríticos, tudo fora de
 * `[a-z0-9]` vira `-`, sem hífens nas pontas, vazio vira `estabelecimento`.
 */
export function slugifyFilename(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return slug || 'estabelecimento'
}
