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
