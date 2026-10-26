const MAX_NAMED = 5

/**
 * Os primeiros nomes de uma lista e "e mais N": a mesma regra em toda recusa
 * que nomeia permissões ou usuários (concessões, perfis).
 */
export function named(labels: string[]): string {
  const shown = labels.slice(0, MAX_NAMED).join(', ')
  const rest = labels.length - MAX_NAMED
  return rest > 0 ? `${shown} e mais ${rest}` : shown
}
