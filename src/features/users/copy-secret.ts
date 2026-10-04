import { notify } from '../../components/@core/CustomToast'

/**
 * Copia uma senha para a área de transferência e avisa o resultado. Uma
 * senha mostrada uma vez só não pode "parecer copiada" sem ter sido: a falha
 * (permissão negada, contexto inseguro, documento sem foco) vira toast de erro.
 */
export async function copySecret(secret: string, successDetail: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(secret)
    notify.success('Senha copiada', successDetail)
  } catch {
    notify.error(
      'Erro ao copiar',
      'Não foi possível copiar a senha. Copie manualmente antes de fechar.',
    )
  }
}
