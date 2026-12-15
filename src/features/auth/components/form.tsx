import type { ReactNode } from 'react'

/** Mensagem de erro de formulário das telas de senha. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null
  return (
    <p role="alert" className="text-sm font-semibold text-red-500">
      {message}
    </p>
  )
}

/** Botão principal das telas de senha (por padrão, o de envio; desabilitado em voo). */
export function AuthSubmitButton({
  pending = false,
  type = 'submit',
  onClick,
  children,
}: {
  pending?: boolean
  type?: 'submit' | 'button'
  onClick?: () => void
  children: ReactNode
}) {
  return (
    <button
      type={type}
      disabled={pending}
      onClick={onClick}
      className="w-full cursor-pointer bg-primary hover:bg-primary-hover disabled:opacity-45 text-white h-16 rounded-xl font-bold text-lg"
    >
      {children}
    </button>
  )
}
