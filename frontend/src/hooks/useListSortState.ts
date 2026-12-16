import { useCallback } from 'react'
import { useSearchParams } from 'react-router'

export type ListSortOrder = 'asc' | 'desc'

export interface ListSort<TField extends string> {
  sortBy: TField
  sortOrder: ListSortOrder
}

export interface ListSortState<TField extends string> extends ListSort<TField> {
  /** True when the URL holds no sort, i.e. the default order applies. */
  isDefault: boolean
  /** Changes the order and returns to page 1. Setting the default removes the sort from the URL. */
  setSort: (sort: ListSort<TField>) => void
}

const SORT_BY_PARAM = 'sortBy'
const SORT_ORDER_PARAM = 'sortOrder'

/**
 * The sort order of a server-sorted list, kept in the URL (`sortBy`,
 * `sortOrder`, as the backend names them) alongside the list's search and
 * filters. Values the backend does not accept fall back to the default.
 *
 * @param setListParams The list's `setListParams` (see useListQueryState),
 * so sort, search and filter changes are written to the URL in one place.
 * @param fields Accepted sort fields. Pass a module-level constant.
 * @param defaultSort Pass a module-level constant.
 */
export function useListSortState<TField extends string>(
  setListParams: (changes: Record<string, string>) => void,
  fields: readonly TField[],
  defaultSort: ListSort<TField>,
): ListSortState<TField> {
  const [searchParams] = useSearchParams()
  const rawSortBy = searchParams.get(SORT_BY_PARAM)
  const rawSortOrder = searchParams.get(SORT_ORDER_PARAM)

  const sortBy = rawSortBy && (fields as readonly string[]).includes(rawSortBy) ? (rawSortBy as TField) : defaultSort.sortBy
  const sortOrder: ListSortOrder =
    rawSortOrder === 'asc' || rawSortOrder === 'desc' ? rawSortOrder : defaultSort.sortOrder

  const setSort = useCallback(
    (sort: ListSort<TField>) => {
      const isDefaultSort = sort.sortBy === defaultSort.sortBy && sort.sortOrder === defaultSort.sortOrder
      // The default order is left out of the URL.
      setListParams({
        [SORT_BY_PARAM]: isDefaultSort ? '' : sort.sortBy,
        [SORT_ORDER_PARAM]: isDefaultSort ? '' : sort.sortOrder,
      })
    },
    [setListParams, defaultSort],
  )

  const isDefault = sortBy === defaultSort.sortBy && sortOrder === defaultSort.sortOrder
  return { sortBy, sortOrder, isDefault, setSort }
}
