/**
 * Tamanho de senha como o class-validator conta (`MinLength`/`MaxLength`, via
 * `isLength` do validator.js): em code points, não em unidades UTF-16 — um
 * emoji vale 1, não 2 —, e sem contar os seletores de variação U+FE0E/U+FE0F
 * ("❤️" é U+2764 + U+FE0F e vale 1). O voucher-api conta igual.
 */
export function passwordLength(password: string): number {
  return [...password].filter((char) => char !== '\uFE0E' && char !== '\uFE0F').length
}
