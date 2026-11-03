/**
 * A regra única de texto longo em lista (PP-331): corte com reticências e o
 * texto completo no `title` do hover. `max-w` trava a célula mesmo em tabela
 * de layout automático — o `<td>` nunca cresce além do valor, porque é o
 * CONTEÚDO (este `<span>`) que para de crescer, não a coluna.
 *
 * Dentro de um container flex, isto só funciona com `min-w-0` no próprio
 * flex item — sem ele, o item nunca encolhe além do conteúdo (o
 * comportamento padrão de flexbox), e o `truncate` não tem o que cortar.
 */
export function TruncatedText({
  value,
  maxWidthClass = 'max-w-[220px]',
  className = '',
}: {
  value: string
  maxWidthClass?: string
  className?: string
}) {
  if (!value) return null
  return (
    <span title={value} className={`block truncate ${maxWidthClass} ${className}`}>
      {value}
    </span>
  )
}
