/**
 * Page-number layout for TablePagination: the first and last page, the
 * current page with one neighbour each side, and ellipses for the gaps.
 *   getPaginationRange(1, 3)   → [1, 2, 3]
 *   getPaginationRange(6, 12)  → [1, 'ellipsis', 5, 6, 7, 'ellipsis', 12]
 */
export type PaginationRangeItem = number | 'ellipsis'

export function getPaginationRange(currentPage: number, totalPages: number, siblings = 1): PaginationRangeItem[] {
  if (totalPages <= 0) return []
  const page = Math.min(Math.max(1, currentPage), totalPages)
  // first + last + current + 2 siblings + 2 ellipses
  const maxSlots = 2 * siblings + 5
  if (totalPages <= maxSlots) {
    return Array.from({ length: totalPages }, (_, index) => index + 1)
  }

  const start = Math.max(2, page - siblings)
  const end = Math.min(totalPages - 1, page + siblings)
  const range: PaginationRangeItem[] = [1]
  if (start > 2) range.push('ellipsis')
  for (let pageNumber = start; pageNumber <= end; pageNumber += 1) range.push(pageNumber)
  if (end < totalPages - 1) range.push('ellipsis')
  range.push(totalPages)
  return range
}

/** "Showing 21–40 of 132" bounds for the current page (1-based, inclusive). */
export function getVisibleRowBounds(page: number, pageSize: number, total: number): { first: number; last: number } {
  if (total <= 0) return { first: 0, last: 0 }
  const first = (page - 1) * pageSize + 1
  return { first: Math.min(first, total), last: Math.min(page * pageSize, total) }
}
