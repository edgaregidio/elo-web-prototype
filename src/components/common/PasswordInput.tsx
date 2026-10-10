import { useState, type InputHTMLAttributes } from 'react'
import { Eye, EyeOff } from 'lucide-react'

interface PasswordInputProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  'type' | 'autoComplete' | 'spellCheck' | 'autoCapitalize' | 'autoCorrect'
> {
  /**
   * Obrigatório: `current-password` no login; `new-password` onde se define a
   * senha de alguém — sem isso o gerenciador de senhas preenche a senha do
   * próprio operador no campo.
   */
  autoComplete: 'current-password' | 'new-password'
  iconSize?: number
}

/**
 * Visibilidade controlada (os dois juntos) ou não controlada (nenhum): um
 * `visible` sem `onVisibleChange` travaria o botão.
 */
type VisibilityProps =
  | { visible: boolean; onVisibleChange: (visible: boolean) => void }
  | { visible?: undefined; onVisibleChange?: undefined }

/**
 * Campo de senha com o botão de mostrar/ocultar. Renderiza só o `<input>` e
 * o botão — a moldura (borda, ícone à esquerda) fica com quem usa, porque o
 * login e o cadastro de usuário têm visuais diferentes.
 *
 * Revelada, a senha vira `type="text"`: corretor ortográfico, capitalização e
 * autocorreção ficam desligados para ela não ir a um serviço de correção nem
 * ser alterada.
 */
export function PasswordInput({
  autoComplete,
  visible,
  onVisibleChange,
  iconSize = 18,
  ...inputProps
}: PasswordInputProps & VisibilityProps) {
  const [ownVisible, setOwnVisible] = useState(false)
  const isVisible = visible ?? ownVisible
  const toggle = () => {
    const next = !isVisible
    if (visible === undefined) setOwnVisible(next)
    onVisibleChange?.(next)
  }

  return (
    <>
      <input
        {...inputProps}
        type={isVisible ? 'text' : 'password'}
        autoComplete={autoComplete}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
      />
      <button
        type="button"
        onClick={toggle}
        // Botão de alternância: rótulo fixo e o estado em `aria-pressed` (um
        // rótulo que muda junto com o estado faria o leitor de tela anunciar
        // "Ocultar senha, pressionado" — o contrário do que acontece).
        aria-label="Mostrar senha"
        aria-pressed={isVisible}
        className="ml-3 text-text-muted hover:text-primary transition-colors cursor-pointer"
      >
        {isVisible ? <EyeOff size={iconSize} /> : <Eye size={iconSize} />}
      </button>
    </>
  )
}
