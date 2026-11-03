import { Lock } from 'lucide-react'

/**
 * Acesso restrito na área do parceiro (PP-535): no lugar do redirecionamento,
 * a tela explica por que não abre. É só apresentação — a decisão final
 * continua sendo o 403 da API. `description` é o texto próprio de cada tela.
 */
export function RestrictedCard({ description }: { description?: string }) {
  return (
    <section
      role="status"
      className="rounded-3xl border border-border bg-card p-8 shadow-sm flex flex-col gap-3"
    >
      <Lock size={24} className="text-text-muted" aria-hidden="true" />
      <h2 className="text-lg font-bold text-text-base">
        Disponível para o administrador do estabelecimento
      </h2>
      <p className="text-sm text-text-muted">
        {description ?? 'Esta tela não está liberada para a sua conta.'} Fale com o administrador do
        seu estabelecimento para pedir acesso.
      </p>
    </section>
  )
}
