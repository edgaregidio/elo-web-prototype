import {
  AlertCircle,
  Ban,
  CalendarX,
  CheckCircle2,
  Clock,
  CircleDot,
  Eye,
  RefreshCw,
  Replace,
  Ticket,
  Undo2,
  type LucideIcon,
} from 'lucide-react'
import { formatDateTime } from '../../../lib/format'
import {
  describeActor,
  describeConsumptionMethod,
  describeTimelineItem,
  isSuperseded,
} from '../timeline-labels'
import type { TimelineKind, VoucherTimeline as VoucherTimelineData } from '../types/voucher.types'

const ICONS: Record<TimelineKind, LucideIcon> = {
  ISSUED: Ticket,
  READ: Eye,
  RESERVED: Clock,
  CONSUMED: CheckCircle2,
  CONSUMPTION_REATTRIBUTED: RefreshCw,
  REVERTED: Undo2,
  EXPIRED: CalendarX,
  CANCELLED: Ban,
  REJECTED: AlertCircle,
}

export function VoucherTimeline({ timeline }: { timeline: VoucherTimelineData }) {
  return (
    <div>
      {timeline.items.length === 0 && (
        <p className="text-sm font-medium text-text-muted">Nenhum evento registrado.</p>
      )}
      <ol className="space-y-3">
        {timeline.items.map((item, i) => {
          // O CONSUMED deslocado por reatribuição: rótulo próprio ("Consumo
          // substituído", que é o que diferencia para leitor de tela), ícone
          // próprio e tom apagado — a cor só reforça o texto.
          const superseded = isSuperseded(item)
          const Icon = superseded ? Replace : (ICONS[item.kind] ?? CircleDot)
          const who = item.actor ? describeActor(item.actor) : null
          return (
            <li
              key={`${item.occurredAt}-${i}`}
              data-kind={item.kind}
              data-superseded={superseded || undefined}
              className={`flex gap-3 rounded-2xl border p-3 ${
                superseded
                  ? 'border-dashed border-border bg-surface/20'
                  : 'border-border bg-surface'
              }`}
            >
              <div
                className={`w-9 h-9 shrink-0 rounded-xl flex items-center justify-center ${
                  superseded ? 'bg-text-muted/10 text-text-muted' : 'bg-primary/10 text-primary'
                }`}
              >
                <Icon size={16} aria-hidden="true" />
              </div>
              <div className="min-w-0 text-sm">
                <p className={`font-bold ${superseded ? 'text-text-muted' : 'text-text-base'}`}>
                  {describeTimelineItem(item)}
                </p>
                {superseded && (
                  <p className="text-xs font-medium text-text-muted">
                    Não é o consumo vigente: um consumo registrado antes (e sincronizado depois)
                    ficou com ele.
                  </p>
                )}
                <p className="text-xs text-text-muted font-medium">
                  {formatDateTime(item.occurredAt)}
                  {who && (
                    <>
                      {' · '}
                      <span title={who.title}>{who.text}</span>
                    </>
                  )}
                  {item.method ? ` · ${describeConsumptionMethod(item)}` : ''}
                  {item.offline ? ' · offline' : ''}
                </p>
                {item.details && (
                  <details className="mt-1 text-xs text-text-muted">
                    <summary className="cursor-pointer">Detalhes</summary>
                    <pre className="whitespace-pre-wrap break-all">
                      {JSON.stringify(item.details)}
                    </pre>
                  </details>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      {/* `truncated`: a API devolve uma janela dos eventos mais recentes MAIS os
          marcos (emissão, expiração, cancelamento) e o consumo vigente, onde
          caírem — no máximo 500 itens, muitas vezes bem menos. O aviso não
          promete número nem diz que tudo o que falta é mais antigo que tudo o
          que veio. A ordem é a da API; esta lista não reordena. */}
      {timeline.truncated && (
        <p className="mt-3 text-xs font-bold text-amber-600">
          Lista parcial: mostrando os eventos mais recentes, os marcos do voucher (emissão,
          expiração, cancelamento) e o consumo vigente; há registros anteriores omitidos.
        </p>
      )}
    </div>
  )
}
