import type { BadgeTone } from '../../../components/list/StatusBadge'
import type { Beneficiary } from './beneficiary.types'

/**
 * Módulo vizinho de `beneficiary.types.ts`, e não dentro dele: esta função
 * decide um detalhe de APRESENTAÇÃO (o `BadgeTone` do componente de lista),
 * e o arquivo de tipos existe para ser o contrato puro do domínio, sem
 * depender de nada em `components/`. Colocar aqui mantém a decisão perto do
 * tipo que ela lê, sem inverter essa dependência.
 */
export interface SyncBadge {
  tone: BadgeTone
  label: string
}

/**
 * Decide o selo de sincronização de uma linha da lista a partir de
 * `sync.status`. `null` significa "não mostra selo novo" — tanto para
 * status que não pedem selo (SYNCED, STALE, ORPHANED) quanto para o
 * beneficiário INTERNAL (`sync.status === null`), que nunca passou pelo
 * ingest e não deve ser tratado como erro.
 */
export function syncBadgeOf(beneficiary: Beneficiary): SyncBadge | null {
  const { status, error } = beneficiary.sync

  if (status === 'PENDING') {
    return { tone: 'amber', label: 'Sincronizando com o TSE' }
  }

  if (status === 'CONFLICT') {
    // `error` vem verbatim do gav-tse e pode ser `null` ou vazio — a tela
    // nunca pode mostrar a palavra "null", então degrada para só "Falhou".
    const mensagem = error?.trim()
    return { tone: 'red', label: mensagem ? `Falhou: ${mensagem}` : 'Falhou' }
  }

  return null
}

/**
 * A página tem alguma linha com write-through em voo? É o predicado do
 * `refetchInterval` da lista: só vale reagendar o poll de 30s enquanto
 * existir um PENDING para virar SYNCED/CONFLICT. Vive aqui, e não inline na
 * tela, para ser testável direto — inline ele só era verificável por
 * inspeção, ou com fake timers em cima do react-query.
 */
export function hasPendingSync(items: Beneficiary[]): boolean {
  return items.some((b) => b.sync.status === 'PENDING')
}
