import { STRUCTURE_FILTERED_NOTE } from './report-notes'

/** O aviso de `structureFiltered` (PP-752), igual em Repasse e Pendências. */
export function StructureFilteredNote({ show }: { show: boolean | undefined }) {
  if (!show) return null
  return <p className="text-xs font-bold text-text-muted">{STRUCTURE_FILTERED_NOTE}</p>
}
