import { Mail } from 'lucide-react'

interface EmailFieldProps {
  id: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
}

/** Campo "E-mail" com o ícone, comum ao login e ao pedido de redefinição. */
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
          name="email"
          type="email"
          autoComplete="email"
          placeholder={placeholder}
          className="w-full text-lg outline-none bg-transparent text-text-base font-semibold placeholder:text-text-muted/20"
        />
      </div>
    </div>
  )
}
