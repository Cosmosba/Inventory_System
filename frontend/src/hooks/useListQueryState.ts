import { useCallback, useLayoutEffect, useMemo, useRef } from 'react'
import { useSearchParams } from 'react-router'

/**
 * List state (search text, filters and page) kept in the URL query string, so
 * that back/forward navigation, reloads and shared links restore the same
 * view. Changing the search or a filter returns to page 1.
 *
 * Values are raw strings from the URL; each feature validates them before
 * sending them to the API (see `readListPage`).
 */
export interface ListQueryState<TFilterKey extends string> {
  page: number
  search: string
  filters: Record<TFilterKey, string>
  setPage: (page: number) => void
  setSearch: (search: string) => void
  setFilter: (key: TFilterKey, value: string) => void
  clearFilters: () => void
  hasActiveFilters: boolean
  /**
   * Sets (or, for '', removes) other query parameters of the list, such as
   * its sort order, and returns to page 1. They are not filters: clearing the
   * filters keeps them.
   */
  setListParams: (changes: Record<string, string>) => void
}

const PAGE_PARAM = 'page'
const SEARCH_PARAM = 'search'

/** A positive whole page number from the URL, or 1. */
export function readListPage(value: string | null): number {
  if (!value || !/^\d+$/.test(value)) return 1
  const page = Number(value)
  return Number.isSafeInteger(page) && page >= 1 ? page : 1
}

const NO_FILTER_KEYS: readonly never[] = []

/**
 * @param filterKeys Query parameters used as filters. Pass a module-level
 * constant: the list must keep the same identity between renders.
 */
export function useListQueryState<TFilterKey extends string = never>(
  filterKeys: readonly TFilterKey[] = NO_FILTER_KEYS,
): ListQueryState<TFilterKey> {
  const [searchParams, setSearchParams] = useSearchParams()

  // The router renders navigations in a transition, so the `searchParams` of
  // the current render can lag behind a change made a moment earlier (e.g. a
  // filter chosen right after another one). Each change therefore starts from
  // the latest parameters written here, so it never drops the previous one.
  const latestParams = useRef(searchParams)
  useLayoutEffect(() => {
    latestParams.current = searchParams
  }, [searchParams])

  const page = readListPage(searchParams.get(PAGE_PARAM))
  const search = searchParams.get(SEARCH_PARAM) ?? ''

  const filters = useMemo(
    () => Object.fromEntries(filterKeys.map((key) => [key, searchParams.get(key) ?? ''])) as Record<TFilterKey, string>,
    [filterKeys, searchParams],
  )

  const writeParams = useCallback(
    (change: (next: URLSearchParams) => void, options?: { replace?: boolean }) => {
      const next = new URLSearchParams(latestParams.current)
      change(next)
      latestParams.current = next
      setSearchParams(next, options)
    },
    [setSearchParams],
  )

  /** Applies changes to search/filters and resets to page 1. Empty values are removed from the URL. */
  const updateCriteria = useCallback(
    (changes: Record<string, string>) => {
      writeParams(
        (next) => {
          for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value)
            else next.delete(key)
          }
          next.delete(PAGE_PARAM)
        },
        { replace: true },
      )
    },
    [writeParams],
  )

  const setPage = useCallback(
    (nextPage: number) => {
      writeParams((next) => {
        if (nextPage <= 1) next.delete(PAGE_PARAM)
        else next.set(PAGE_PARAM, String(nextPage))
      })
    },
    [writeParams],
  )

  const setSearch = useCallback((value: string) => updateCriteria({ [SEARCH_PARAM]: value.trim() }), [updateCriteria])
  const setFilter = useCallback((key: TFilterKey, value: string) => updateCriteria({ [key]: value }), [updateCriteria])
  const clearFilters = useCallback(
    () => updateCriteria(Object.fromEntries([SEARCH_PARAM, ...filterKeys].map((key) => [key, '']))),
    [updateCriteria, filterKeys],
  )

  const hasActiveFilters = search !== '' || filterKeys.some((key) => filters[key] !== '')

  return {
    page,
    search,
    filters,
    setPage,
    setSearch,
    setFilter,
    clearFilters,
    hasActiveFilters,
    setListParams: updateCriteria,
  }
}
