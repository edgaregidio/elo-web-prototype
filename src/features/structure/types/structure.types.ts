/** Os dois motivos de pendência que `GET /structure/pending` hoje devolve. */
export type StructurePendingReason = 'UNIT_WITHOUT_CITY' | 'UNIT_ACTIVE_UNKNOWN'

/**
 * A sala (ou, no futuro, outro assunto) por trás de uma pendência — nunca a
 * linha completa, só o que explica o item na fila.
 */
export interface StructurePendingSubject {
  id: string
  name: string
  companyId: string
  /** Texto cru do TSE, nunca o id — `GET /structure/pending` não resolve município. */
  cityText: string | null
}

/**
 * Um PAR (motivo, sala) — a mesma sala pode aparecer duas vezes, uma por
 * motivo. `total` conta pares, não salas.
 */
export interface StructurePendingItem {
  reason: StructurePendingReason
  subject: StructurePendingSubject
}
