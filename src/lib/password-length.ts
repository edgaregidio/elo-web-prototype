/**
 * Tamanho de senha exatamente como o `isLength` do validator.js 13.15 (o que
 * o class-validator do voucher-api usa em `MinLength`/`MaxLength`), sobre a
 * string UTF-16: desconta cada par substituto (emoji vale 1) e cada seletor
 * de variação U+FE0E/U+FE0F logo depois de outro caractere ("\u2764\uFE0F" vale 1).
 * Um seletor no início ou repetido conta.
 */
export function passwordLength(password: string): number {
  const presentationSequences = password.match(/[^\uFE0F\uFE0E][\uFE0F\uFE0E]/g) || []
  const surrogatePairs = password.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g) || []
  return password.length - presentationSequences.length - surrogatePairs.length
}
