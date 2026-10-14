import { Mail } from 'lucide-react'

interface EmailFieldProps {
  id: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

/**
 * Campo "E-mail" com o ícone, comum ao login e ao pedido de redefinição.
 * PP-250: o e-mail é a credencial — o `login` antigo não entra mais. Teclado
 * de e-mail no celular (`inputMode="email"`) e o autopreenchimento de usuário,
 * mas `type="text"` DE PROPÓSITO: com `type="email"` o Chrome entrega em
 * `.value` o domínio com acento convertido para punycode, e a API compara o
 * valor cru (`lower(email) = lower(trim(valor))`) — um e-mail legado como
 * `joao@construçõesabc.com.br` não entraria. A validação é a da própria tela
 * (`emailFieldError`, com o formulário em `noValidate`), para a mensagem sair
 * em português e no mesmo lugar das outras.
 */
export function EmailField({ id, value, onChange, placeholder }: EmailFieldProps) {
  return (
    <div className="flex flex-col gap-4 group">
      <label
        htmlFor={id}
        className="text-[11px] font-bold uppercase tracking-[3px] text-primary ml-1"
      >
        E-mail
      </label>
      <div className="flex items-center border-b-2 border-border group-focus-within:border-primary transition-all pb-4">
        <Mail
          size={20}
          className="text-text-muted mr-4 group-focus-within:text-primary transition-colors"
        />
        <input
          required
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          name="username"
          type="text"
          inputMode="email"
          autoComplete="username"
          // O limite do e-mail na API: além dele a recusa seria só um 400.
          maxLength={255}
          autoCapitalize="none"
          spellCheck={false}
          placeholder={placeholder}
          className="w-full text-lg outline-none bg-transparent text-text-base font-semibold placeholder:text-text-muted/20"
        />
      </div>
    </div>
  )
}
