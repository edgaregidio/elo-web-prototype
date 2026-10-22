import type { Membership } from '../../auth/types/auth.types'

/**
 * As salas efetivas de uma empresa vêm da API (`GET /companies/{id}/units`),
 * e não do vínculo, quando:
 * - não há vínculo (Pagana escolhendo do catálogo inteiro);
 * - o vínculo é a empresa inteira (`allUnits`);
 * - o vínculo nomeia salas mas `units` chega vazio — todas foram
 *   desativadas; buscar as ativas evita um beco sem sala nenhuma.
 *
 * Regra única para o contexto de trabalho (PP-98) e para a emissão de
 * voucher (`useIssueScope`), que antes a repetiam cada um a seu modo.
 */
export function unitsComeFromApi(fromCatalog: boolean, membership: Membership | null): boolean {
  return (
    fromCatalog ||
    membership?.allUnits === true ||
    (membership !== null && membership.units.length === 0)
  )
}
