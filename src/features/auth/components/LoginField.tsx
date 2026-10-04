import { Mail } from 'lucide-react'

interface LoginFieldProps {
  id: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

/**
 * Campo "E-mail ou login" com o ícone, comum ao login e ao pedido de
 * redefinição. O login NÃO é necessariamente um e-mail: campo de texto, sem a
 * validação de e-mail do navegador — só o teclado de e-mail no celular. O
 * valor vai cru para a API, que é a dona do trim e da caixa.
 */
export function LoginField({ id, value, onChange, placeholder }: LoginFieldProps) {
  return (
    <div className="flex flex-col gap-4 group">
      <label
        htmlFor={id}
        className="text-[11px] font-bold uppercase tracking-[3px] text-primary ml-1"
      >
        E-mail ou login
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
          // O limite do login na API: além dele a recusa seria só um 400.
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
