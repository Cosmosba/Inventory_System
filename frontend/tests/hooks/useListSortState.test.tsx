// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter, useLocation } from 'react-router'
import { describe, expect, it } from 'vitest'
import { useListQueryState } from '@/hooks/useListQueryState'
import { useListSortState, type ListSort } from '@/hooks/useListSortState'

const FIELDS = ['name', 'createdAt'] as const
const FILTER_KEYS = ['status'] as const
const DEFAULT_SORT: ListSort<(typeof FIELDS)[number]> = { sortBy: 'createdAt', sortOrder: 'desc' }

function renderSortState(url: string) {
  const wrapper = ({ children }: { children: ReactNode }) => <MemoryRouter initialEntries={[url]}>{children}</MemoryRouter>
  return renderHook(
    () => {
      const list = useListQueryState(FILTER_KEYS)
      return { list, sort: useListSortState(list.setListParams, FIELDS, DEFAULT_SORT), location: useLocation() }
    },
    { wrapper },
  )
}

describe('useListSortState', () => {
  it('uses the default when the URL has no sort or an unknown one', () => {
    expect(renderSortState('/assets').result.current.sort).toMatchObject({ ...DEFAULT_SORT, isDefault: true })
    expect(renderSortState('/assets?sortBy=price&sortOrder=up').result.current.sort).toMatchObject(DEFAULT_SORT)
  })

  it('reads a valid sort from the URL', () => {
    expect(renderSortState('/assets?sortBy=name&sortOrder=asc').result.current.sort).toMatchObject({
      sortBy: 'name',
      sortOrder: 'asc',
      isDefault: false,
    })
  })

  it('writes the sort to the URL, returns to page 1 and keeps the filters', () => {
    const { result } = renderSortState('/assets?status=AVAILABLE&page=4')
    act(() => result.current.sort.setSort({ sortBy: 'name', sortOrder: 'asc' }))
    expect(result.current.location.search).toBe('?status=AVAILABLE&sortBy=name&sortOrder=asc')
    act(() => result.current.sort.setSort(DEFAULT_SORT))
    expect(result.current.location.search).toBe('?status=AVAILABLE')
  })

  it('keeps a filter and a sort chosen in quick succession, before the list re-renders', () => {
    const { result } = renderSortState('/assets')
    act(() => {
      result.current.list.setFilter('status', 'AVAILABLE')
      result.current.sort.setSort({ sortBy: 'name', sortOrder: 'asc' })
    })
    expect(result.current.location.search).toBe('?status=AVAILABLE&sortBy=name&sortOrder=asc')
  })

  it('keeps the sort when the filters are cleared', () => {
    const { result } = renderSortState('/assets?status=AVAILABLE&sortBy=name&sortOrder=asc')
    act(() => result.current.list.clearFilters())
    expect(result.current.location.search).toBe('?sortBy=name&sortOrder=asc')
  })
})
