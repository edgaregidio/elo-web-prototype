/**
 * O formato de e-mail que a Web aceita num formulário — o essencial do
 * `@IsEmail` do voucher-api: algo antes e depois do `@`, sem espaço, e o
 * último rótulo (TLD) com 2+ caracteres de letra, dígito ou hífen, começando
 * por letra (inclui o punycode, `xn--...`). Recebe o valor JÁ aparado.
 *
 * Desde a PP-250 o e-mail é a credencial (o que se digita para entrar), então
 * a mesma regra serve ao login, ao "Esqueci minha senha" e aos formulários de
 * usuário. Quem decide de verdade continua sendo o servidor.
 */
export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.\p{L}[\p{L}\d-]+$/u.test(email)
}

/**
 * Dois e-mails nomeiam a mesma conta? Como o voucher-api compara a credencial
 * (`lower(email) = lower(trim(valor))`, `resolve-login.ts`): sem as pontas e
 * sem caixa. Vazio nunca casa.
 */
export function sameEmail(a: string | null | undefined, b: string | null | undefined): boolean {
  const left = a?.trim().toLowerCase()
  const right = b?.trim().toLowerCase()
  return Boolean(left) && left === right
}
