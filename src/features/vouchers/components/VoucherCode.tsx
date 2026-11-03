import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Copy } from 'lucide-react'
import { notify } from '../../../components/@core/CustomToast'

interface VoucherCodeProps {
  /** Ausente quando o chamador não tem `canConsumeByCode`: a API omite o campo (PP-593). */
  code?: string
  /** Faz do código um link (a coluna da lista); sem código o texto do link é "Ver voucher". */
  to?: string
  /** Classes do texto do código; o monoespaçado já vem aplicado. */
  className?: string
  /** Tamanho do ícone de copiar. */
  iconSize?: number
  /** Elemento do texto: `h1` na página de detalhe. */
  as?: 'span' | 'h1'
  /** `false` no ticket impresso, que nunca teve botão de copiar. */
  copyable?: boolean
}

/**
 * Único ponto da Web que mostra o código do voucher. Com código, mostra-o em
 * monoespaçado com o botão de copiar; sem, mostra "—" e nenhum botão — o voucher
 * passa a ser identificado por casal, benefício e datas, que a tela já exibe. Com
 * `to` e sem código, o "—" vira um link "Ver voucher", para a lista não perder a
 * navegação.
 */
export function VoucherCode({
  code,
  to,
  className = '',
  iconSize = 14,
  as: Tag = 'span',
  copyable = true,
}: VoucherCodeProps) {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const text = `font-mono ${className}`.trim()

  if (!code) {
    return (
      <Tag className={text} data-slot="voucher-code-empty">
        {to ? (
          <Link to={to} onClick={(e) => e.stopPropagation()} className="hover:text-primary">
            Ver voucher
          </Link>
        ) : (
          '—'
        )}
      </Tag>
    )
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      notify.success('Código copiado!', `O voucher ${code} foi copiado.`)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 2000)
    } catch {
      notify.error('Erro ao copiar', 'Não foi possível copiar o código do voucher.')
    }
  }

  return (
    <span className="inline-flex items-center gap-2">
      <Tag className={text}>
        {to ? (
          <Link to={to} onClick={(e) => e.stopPropagation()} className="hover:text-primary">
            {code}
          </Link>
        ) : (
          code
        )}
      </Tag>
      {copyable && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            void handleCopy()
          }}
          className="p-1 hover:bg-input rounded-lg transition-colors text-text-muted hover:text-text-base cursor-pointer"
          title="Copiar código"
          aria-label="Copiar código"
        >
          {copied ? <Check size={iconSize} className="text-green-500" /> : <Copy size={iconSize} />}
        </button>
      )}
    </span>
  )
}
