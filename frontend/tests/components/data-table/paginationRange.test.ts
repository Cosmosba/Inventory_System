import { describe, expect, it } from 'vitest'
import { getPaginationRange, getVisibleRowBounds } from '@/components/data-table/paginationRange'

describe('getPaginationRange', () => {
  it('lists every page when there are few', () => {
    expect(getPaginationRange(1, 1)).toEqual([1])
    expect(getPaginationRange(2, 7)).toEqual([1, 2, 3, 4, 5, 6, 7])
  })

  it('collapses gaps with ellipses around the current page', () => {
    expect(getPaginationRange(6, 12)).toEqual([1, 'ellipsis', 5, 6, 7, 'ellipsis', 12])
    expect(getPaginationRange(1, 12)).toEqual([1, 2, 'ellipsis', 12])
    expect(getPaginationRange(12, 12)).toEqual([1, 'ellipsis', 11, 12])
  })

  it('clamps out-of-range pages and handles empty results', () => {
    expect(getPaginationRange(99, 12)).toEqual([1, 'ellipsis', 11, 12])
    expect(getPaginationRange(1, 0)).toEqual([])
  })
})

describe('getVisibleRowBounds', () => {
  it('computes "Showing first–last of total"', () => {
    expect(getVisibleRowBounds(1, 20, 132)).toEqual({ first: 1, last: 20 })
    expect(getVisibleRowBounds(7, 20, 132)).toEqual({ first: 121, last: 132 })
    expect(getVisibleRowBounds(1, 20, 0)).toEqual({ first: 0, last: 0 })
  })
})
