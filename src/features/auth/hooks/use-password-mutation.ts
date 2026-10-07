import { useRef } from 'react'
import { useMutation } from '@tanstack/react-query'

/**
 * O envio de toda tela de senha (/conta, troca obrigatória, redefinir,
 * esqueci), num lugar só:
 * - trava síncrona contra envio duplo (o `isPending` só chega no render
 *   seguinte — dois submits no mesmo tick passariam por ele);
 * - `networkMode: 'always'`: offline, o envio não fica pausado em silêncio;
 * - a senha vai em `variables`: `reset()` ao terminar e `gcTime` curto para a
 *   mutation cache não guardá-la;
 * - desfechos nos callbacks do `mutate`, que não rodam depois que a tela
 *   desmonta (a resposta de uma tela que já saiu não navega nem avisa).
 */
export function usePasswordMutation<TVariables, TData = unknown>(
  mutationFn: (variables: TVariables) => Promise<TData>,
  callbacks: { onSuccess?: (data: TData) => void; onError?: (error: unknown) => void },
) {
  const locked = useRef(false)
  const mutation = useMutation({ mutationFn, gcTime: 1000, networkMode: 'always' })
  const submit = (variables: TVariables) => {
    if (locked.current) return
    locked.current = true
    mutation.mutate(variables, {
      onSuccess: (data) => callbacks.onSuccess?.(data),
      onError: (error) => callbacks.onError?.(error),
      onSettled: () => {
        locked.current = false
        mutation.reset()
      },
    })
  }
  return { submit, isPending: mutation.isPending }
}
