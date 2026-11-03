import type { ExceptionAttachment, ExceptionAttachmentStatus } from './api/exceptions-api'

/**
 * Pelo `status` e, numa API que ainda não o manda, pelo `present` antigo —
 * a mesma regra de `attachmentAvailability` do extrato. `!present` trataria
 * "o storage não respondeu" como "evidência nunca enviada".
 */
export function exceptionAttachmentAvailability(
  attachment: ExceptionAttachment,
): ExceptionAttachmentStatus {
  return attachment.status ?? (attachment.present ? 'PRESENT' : 'ABSENT')
}
