export interface TruncatedTextProps {
  value: string
  maxWidthClass?: string
}

/** Cuts long free-text table-cell content with an ellipsis; the full value stays reachable via the native `title` tooltip on hover (PP-468 — reorder/cards can put any column at any width). */
export function TruncatedText({ value, maxWidthClass = 'max-w-[220px]' }: TruncatedTextProps) {
  return (
    <span title={value} className={`block truncate ${maxWidthClass}`}>
      {value}
    </span>
  )
}
