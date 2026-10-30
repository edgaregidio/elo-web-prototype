import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CodeLookup } from './CodeLookup'

function renderLookup(search: (code: string) => Promise<string>) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <CodeLookup search={search} renderResult={(data) => <p>resultado {data}</p>} />
    </QueryClientProvider>,
  )
}

describe('CodeLookup', () => {
  beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }))
  afterEach(() => vi.useRealTimers())

  it('Esc antes do zoom cancela o timer: nenhuma sobreposição aparece depois', async () => {
    const search = vi.fn().mockResolvedValue('ABC234')
    const { container } = renderLookup(search)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'ABC234' } })
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() => expect(screen.getByText('resultado ABC234')).toBeInTheDocument())
    fireEvent.keyDown(window, { key: 'Escape' })
    await act(async () => {
      vi.advanceTimersByTime(2000)
    })
    expect(container.ownerDocument.querySelector('.bg-black\\/80')).toBeNull()
  })

  it('Esc durante a busca: a resposta tardia não reabre o ticket', async () => {
    let resolve!: (value: string) => void
    const search = vi.fn().mockReturnValue(new Promise<string>((r) => (resolve = r)))
    const { container } = renderLookup(search)
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'ABC234' } })
    fireEvent.submit(container.querySelector('form')!)
    await waitFor(() => expect(search).toHaveBeenCalled())
    fireEvent.keyDown(window, { key: 'Escape' })
    await act(async () => {
      resolve('ABC234')
    })
    expect(screen.queryByText('resultado ABC234')).toBeNull()
  })
})
