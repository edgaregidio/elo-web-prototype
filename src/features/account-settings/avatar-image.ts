/** Tipos que a API aceita em `USER_AVATAR` (`upload-kinds.ts`). */
export const AVATAR_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

/** Lado maior da foto enviada, em px. */
export const AVATAR_MAX_SIDE = 512
export const AVATAR_JPEG_QUALITY = 0.82
/** O limite do `USER_AVATAR` na API (2 MiB), conferido DEPOIS de redimensionar. */
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024

export const AVATAR_MESSAGES = {
  invalidType: 'Envie uma imagem JPG, PNG ou WEBP.',
  tooLarge: 'Arquivo maior que 2 MB não é permitido.',
  unreadable: 'Não foi possível ler essa imagem. Escolha outro arquivo.',
} as const

export class AvatarImageError extends Error {
  readonly userMessage: string
  constructor(userMessage: string) {
    super(userMessage)
    this.name = 'AvatarImageError'
    this.userMessage = userMessage
  }
}

export function isAcceptedAvatarType(type: string): boolean {
  return (AVATAR_ACCEPTED_TYPES as readonly string[]).includes(type)
}

/**
 * Redimensiona no navegador: o lado maior vai a 512 px (nunca amplia) e a
 * imagem sai em JPEG 0,82. Recusa o tipo fora da lista ANTES de ler o arquivo
 * e o resultado acima de 2 MiB.
 */
export async function resizeAvatar(file: File): Promise<File> {
  if (!isAcceptedAvatarType(file.type)) throw new AvatarImageError(AVATAR_MESSAGES.invalidType)

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new AvatarImageError(AVATAR_MESSAGES.unreadable)
  }

  try {
    const scale = Math.min(1, AVATAR_MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new AvatarImageError(AVATAR_MESSAGES.unreadable)
    // JPEG não tem alfa: sem fundo, a transparência de PNG/WEBP sairia preta.
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', AVATAR_JPEG_QUALITY),
    )
    if (!blob) throw new AvatarImageError(AVATAR_MESSAGES.unreadable)
    if (blob.size > AVATAR_MAX_BYTES) throw new AvatarImageError(AVATAR_MESSAGES.tooLarge)
    return new File([blob], 'avatar.jpg', { type: 'image/jpeg' })
  } finally {
    bitmap.close()
  }
}
