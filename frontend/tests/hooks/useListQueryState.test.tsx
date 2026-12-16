// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { act, renderHook } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it } from 'vitest'
import { readListPage, useListQueryState } from '@/hooks/useListQueryState'

const FILTER_KEYS = ['status', 'departmentId'] as const

function renderListState(url: string) {
  const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
  return renderHook(() => useListQueryState(FILTER_KEYS), { wrapper })
}

describe('list query state in the URL', () => {
  it('reads page, search and filters from the URL', () => {
    const { result } = renderListState('/employees?page=3&search=ama&status=ACTIVE')
    expect(result.current.page).toBe(3)
    expect(result.current.search).toBe('ama')
    expect(result.current.filters).toEqual({ status: 'ACTIVE', departmentId: '' })
    expect(result.current.hasActiveFilters).toBe(true)
  })

  it('returns to page 1 when the search or a filter changes', () => {
    const { result } = renderListState('/employees?page=4')
    act(() => result.current.setSearch('  kofi '))
    expect(result.current.page).toBe(1)
    expect(result.current.search).toBe('kofi')

    act(() => result.current.setPage(2))
    expect(result.current.page).toBe(2)
    act(() => result.current.setFilter('status', 'TERMINATED'))
    expect(result.current.page).toBe(1)
    expect(result.current.filters.status).toBe('TERMINATED')
  })

  it('keeps both filters when two are changed before the list re-renders', () => {
    const { result } = renderListState('/employees')
    act(() => {
      result.current.setFilter('status', 'ACTIVE')
      result.current.setFilter('departmentId', 'd-1')
    })
    expect(result.current.filters).toEqual({ status: 'ACTIVE', departmentId: 'd-1' })
  })

  it('clears search and filters together', () => {
    const { result } = renderListState('/employees?search=x&status=INACTIVE&departmentId=d-1&page=2')
    act(() => result.current.clearFilters())
    expect(result.current.search).toBe('')
    expect(result.current.filters).toEqual({ status: '', departmentId: '' })
    expect(result.current.hasActiveFilters).toBe(false)
    expect(result.current.page).toBe(1)
  })

  it('treats an invalid page number as page 1', () => {
    expect(readListPage('0')).toBe(1)
    expect(readListPage('-2')).toBe(1)
    expect(readListPage('2.5')).toBe(1)
    expect(readListPage('abc')).toBe(1)
    expect(readListPage(null)).toBe(1)
    expect(readListPage('7')).toBe(7)
  })
})
