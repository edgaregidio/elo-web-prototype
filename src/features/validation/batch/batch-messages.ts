import { BATCH_LIMIT } from './batch-queue-store'

/** Quanto tempo a recusa/aviso de uma leitura fica na tela. */
export const NOTICE_MS = 5_000
export const DUPLICATE_MESSAGE = 'Já está na fila'
export const CODE_REFUSED_MESSAGE =
  'O lote aceita só QR. Para dar baixa por código, use Validar voucher.'
export const LARGE_BATCH_WARNING =
  'Lotes grandes demoram mais para confirmar; considere confirmar agora'
export const restoredMessage = (count: number) =>
  `Restauramos ${count} ${count === 1 ? 'voucher lido' : 'vouchers lidos'} antes de recarregar a página; confira antes de confirmar`
export const DISCARDED_MESSAGE =
  'A fila salva neste navegador era antiga ou de outra conta e foi descartada.'
export const UNCERTAIN_MESSAGE =
  'Pode ter sido registrado. Reenvie para conferir — não é consumido duas vezes'
export const UNCERTAIN_REMOVE_WARNING =
  'Este voucher pode já ter sido baixado. Se você o remover da fila, não conseguirá conferir o resultado aqui e a entrega pode ficar registrada sem você saber.'
export const QUEUE_FULL_MESSAGE = `A fila está cheia (${BATCH_LIMIT}). Confirme para continuar`
