import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { isInteractiveTarget, hasSelectionInside, shouldHandleRowEvent } from './row-interaction'

describe('row-interaction (PP-469, extracted from DataTable for reuse by ListCard)', () => {
  it('isInteractiveTarget: true for a click that lands on a descendant button', () => {
    render(
      <div data-testid="row">
        <button data-testid="btn">x</button>
      </div>,
    )
    const row = screen.getByTestId('row')
    const btn = screen.getByTestId('btn')
    expect(isInteractiveTarget(row, { target: btn })).toBe(true)
  })

  it('isInteractiveTarget: false for a click on the row itself', () => {
    render(<div data-testid="row">text</div>)
    const row = screen.getByTestId('row')
    expect(isInteractiveTarget(row, { target: row })).toBe(false)
  })

  it('hasSelectionInside: false when there is no selection', () => {
    render(<div data-testid="row">text</div>)
    expect(hasSelectionInside(screen.getByTestId('row'))).toBe(false)
  })

  it('shouldHandleRowEvent: false when the event target is an interactive descendant', () => {
    const onClick = vi.fn((event: React.MouseEvent<HTMLDivElement>) => {
      expect(shouldHandleRowEvent(event)).toBe(false)
    })
    render(
      <div onClick={onClick} data-testid="row">
        <button type="button">x</button>
      </div>,
    )
    fireEvent.click(screen.getByRole('button'))
    expect(onClick).toHaveBeenCalled()
  })

  it('shouldHandleRowEvent: true for a plain click on the row', () => {
    const onClick = vi.fn((event: React.MouseEvent<HTMLDivElement>) => {
      expect(shouldHandleRowEvent(event)).toBe(true)
    })
    render(
      <div onClick={onClick} data-testid="row">
        plain text
      </div>,
    )
    fireEvent.click(screen.getByTestId('row'))
    expect(onClick).toHaveBeenCalled()
  })
})
