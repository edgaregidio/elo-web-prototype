import { useNavigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../features/auth/context/use-auth'

/**
 * Abrir/confirmar/cancelar o modal de logout (PP-258) — cada chamador
 * (rodapé do menu lateral, dropdown do avatar) tem a própria instância, sem
 * estado compartilhado.
 */
export function useLogoutConfirm() {
  const navigate = useNavigate()
  const { logout } = useAuth()
  const [open, setOpen] = useState(false)

  return {
    open,
    show: () => setOpen(true),
    cancel: () => setOpen(false),
    confirm: () => {
      setOpen(false)
      logout()
      navigate('/login', { replace: true })
    },
  }
}
