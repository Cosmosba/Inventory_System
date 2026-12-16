import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  assignAsset,
  getAssignment,
  listAssetAssignmentHistory,
  listAssignments,
  returnAsset,
} from '@/features/assignments/api/assignmentApi'
import { paginated, stubApi, success } from '../../support/apiFetchStub'
import { OPEN_ASSIGNMENT, RETURNED_ASSIGNMENT } from '../../support/assignmentFixtures'

/** API-layer tests against a MOCKED fetch, checking paths and bodies against the documented contract. */

afterEach(() => vi.unstubAllGlobals())

const BASE_PARAMS = {
  state: '' as const,
  assetId: '',
  employeeId: '',
  dateFrom: '',
  dateTo: '',
  sortOrder: 'desc' as const,
  page: 1,
  pageSize: 20,
}

describe('assignment API (mocked fetch)', () => {
  it('lists with only the filters that are set', async () => {
    const requests = stubApi(() => paginated([OPEN_ASSIGNMENT]))
    const result = await listAssignments(BASE_PARAMS)
    expect(result.items).toHaveLength(1)
    expect(requests[0]!.path).toBe('/assignments')
    expect(Object.fromEntries(requests[0]!.query)).toEqual({ sortOrder: 'desc', page: '1', pageSize: '20' })
  })

  it('maps the state filter to the backend’s open parameter and passes the other filters', async () => {
    const requests = stubApi(() => paginated([]))
    await listAssignments({
      ...BASE_PARAMS,
      state: 'returned',
      assetId: 'asset-1',
      employeeId: 'emp-1',
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
      sortOrder: 'asc',
      page: 2,
    })
    await listAssignments({ ...BASE_PARAMS, state: 'open' })
    expect(Object.fromEntries(requests[0]!.query)).toEqual({
      open: 'false',
      assetId: 'asset-1',
      employeeId: 'emp-1',
      dateFrom: '2026-01-01',
      dateTo: '2026-01-31',
      sortOrder: 'asc',
      page: '2',
      pageSize: '20',
    })
    expect(requests[1]!.query.get('open')).toBe('true')
  })

  it('reads one assignment and an asset’s complete history', async () => {
    const requests = stubApi((request) =>
      request.path.startsWith('/assignments/asset/')
        ? success({ assignments: [OPEN_ASSIGNMENT, RETURNED_ASSIGNMENT] })
        : success({ assignment: OPEN_ASSIGNMENT }),
    )
    expect((await getAssignment('asg-open-1')).id).toBe('asg-open-1')
    expect(await listAssetAssignmentHistory('asset-internal-2')).toHaveLength(2)
    expect(requests.map((request) => request.path)).toEqual([
      '/assignments/asg-open-1',
      '/assignments/asset/asset-internal-2',
    ])
  })

  it('posts assignments and returns to the documented paths', async () => {
    const requests = stubApi(() => success({ assignment: OPEN_ASSIGNMENT }, 201))
    await assignAsset({ assetId: 'asset-1', employeeId: 'emp-1' })
    await returnAsset('asg-open-1', { returnCondition: 'GOOD' })
    expect(requests[0]!).toMatchObject({ method: 'POST', path: '/assignments', body: { assetId: 'asset-1', employeeId: 'emp-1' } })
    expect(requests[1]!).toMatchObject({ method: 'POST', path: '/assignments/asg-open-1/return', body: { returnCondition: 'GOOD' } })
  })
})
