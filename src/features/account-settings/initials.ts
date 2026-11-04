/**
 * Até 2 iniciais das duas primeiras palavras do nome, maiúsculas — o avatar
 * sem foto. Sem nome: "U" de "Usuário", nunca um círculo em branco.
 */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return 'U'
  return words
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('')
}
