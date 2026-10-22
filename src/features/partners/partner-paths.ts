/** Base da página do parceiro, com o id sempre codificado na URL. */
export function partnerBasePath(partnerId: string): string {
  return `/parceiros/${encodeURIComponent(partnerId)}`
}
