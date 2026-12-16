// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { TableSearchInput } from '@/components/data-table/TableSearchInput'
import { SEARCH_DEBOUNCE_MS } from '@/hooks/useDebouncedValue'

// Typing is simulated with synchronous events so the fake clock fully controls the debounce.
function setup(value = '') {
  vi.useFakeTimers()
  const onSearchChange = vi.fn()
  const view = render(<TableSearchInput value={value} onSearchChange={onSearchChange} label="Search employees" />)
  const input = screen.getByRole('searchbox', { name: 'Search employees' }) as HTMLInputElement
  const typeProgressively = (text: string) => {
    for (let length = 1; length <= text.length; length += 1) {
      fireEvent.change(input, { target: { value: text.slice(0, length) } })
      act(() => vi.advanceTimersByTime(50))
    }
  }
  return { onSearchChange, view, input, typeProgressively }
}

describe('TableSearchInput', () => {
  it('reports the search once typing pauses, not on every keystroke', () => {
    const { onSearchChange, typeProgressively } = setup()
    typeProgressively('mensah')
    expect(onSearchChange).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS))
    expect(onSearchChange).toHaveBeenCalledTimes(1)
    expect(onSearchChange).toHaveBeenCalledWith('mensah')
  })

  it('applies immediately on Enter, trimmed, without a second report later', () => {
    const { onSearchChange, input } = setup()
    fireEvent.change(input, { target: { value: '  GH-01 ' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onSearchChange).toHaveBeenCalledWith('GH-01')
    act(() => vi.advanceTimersByTime(SEARCH_DEBOUNCE_MS * 2))
    expect(onSearchChange).toHaveBeenCalledTimes(1)
  })

  it('clears the search', () => {
    const { onSearchChange, input } = setup('finance')
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(onSearchChange).toHaveBeenLastCalledWith('')
    expect(input.value).toBe('')
  })

  it('shows a search changed from outside, e.g. by "Clear filters"', () => {
    const { view, onSearchChange, input } = setup('finance')
    view.rerender(<TableSearchInput value="" onSearchChange={onSearchChange} label="Search employees" />)
    expect(input.value).toBe('')
  })
})
