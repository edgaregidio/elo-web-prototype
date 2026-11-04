import { notify } from '../../components/@core/CustomToast'

/**
 * Copia uma senha para a área de transferência e avisa o resultado. Uma
 * senha mostrada uma vez só não pode "parecer copiada" sem ter sido: a falha
 * (permissão negada, contexto inseguro, documento sem foco) vira toast de erro,
 * com a orientação de cada tela (antes de fechar o modal, antes de salvar…).
 * Devolve se a cópia deu certo (quem não precisa dela ignora o valor).
 */
export async function copySecret(
  secret: string,
  messages: { success: string; failure: string },
): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(secret)
    notify.success('Senha copiada', messages.success)
    return true
  } catch {
    notify.error('Erro ao copiar', messages.failure)
    return false
  }
}
