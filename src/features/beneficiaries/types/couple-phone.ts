/**
 * O gav-tse guarda DDD e número em colunas separadas, então o backend só
 * aceita `phone` de casal em E.164 de celular brasileiro — a MESMA regex
 * aplicada lá (400 `COUPLE_PHONE_NOT_BRAZILIAN` se falhar): `+55` + DDD de 2
 * dígitos + 8 ou 9 dígitos de assinante. O operador não digita nesse
 * formato, então esta função aceita o que ele digita naturalmente e
 * normaliza antes do PATCH — sem biblioteca nova, é só extrair dígitos.
 */
const E164_BRAZILIAN_MOBILE = /^\+55(\d{2})(\d{8,9})$/

/**
 * Normaliza um telefone digitado livremente para o E.164 que o gav-tse
 * exige. Retorna `null` quando não dá pra normalizar (formato não-brasileiro,
 * dígitos insuficientes etc.) — a tela usa isso para bloquear o submit com
 * um erro de formulário, nunca para adivinhar um número.
 */
export function normalizeCouplePhoneToE164(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null

  const temMaisNoInicio = trimmed.startsWith('+')
  const digitos = trimmed.replace(/\D/g, '')

  // Sem "+": só assume DDI (55) embutido quando o tamanho bate com
  // DDI+DDD+assinante (12 ou 13 dígitos) — um número nacional puro nunca
  // passa de 11 dígitos, então não há ambiguidade com um DDD que comece
  // em "55" (ex.: Santa Maria/RS).
  //
  // Limite conhecido e aceito: um estrangeiro digitado cru, sem "+" e com
  // 10 ou 11 dígitos, é INDISTINGUÍVEL de um número brasileiro válido por
  // aqui. Ex.: "12025550123" (um número dos EUA com o "1" do país colado)
  // vira DDD "12" + assinante "025550123" — e "12" é um DDD real (São José
  // dos Campos), então não tem regra de formato que separe os dois casos.
  // O backend aplica a MESMA regex e tem o MESMO ponto cego (não existe
  // tabela de DDD nem lá nem aqui); inventar uma tabela só no client
  // deixaria a web mais estrita que a API que ela fala com, e os dois
  // validadores divergiriam. Ver o teste "documenta o limite conhecido"
  // em couple-phone.test.ts, que fixa isso como aceito, não como bug.
  const trouxeDDI = temMaisNoInicio || digitos.length === 12 || digitos.length === 13
  if (trouxeDDI && !digitos.startsWith('55')) return null

  const nacional = trouxeDDI ? digitos.slice(2) : digitos
  const match = /^(\d{2})(\d{8,9})$/.exec(nacional)
  if (!match) return null

  const e164 = `+55${match[1]}${match[2]}`
  // Revalida contra a MESMA regex do backend — nunca divergir é mais
  // importante que a clareza de já saber que bate.
  return E164_BRAZILIAN_MOBILE.test(e164) ? e164 : null
}
