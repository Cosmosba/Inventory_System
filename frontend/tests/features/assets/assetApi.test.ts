import { afterEach, describe, expect, it, vi } from 'vitest'
import { disposeAsset, getAsset, listAssets, registerAsset, retireAsset, updateAsset } from '@/features/assets/api/assetApi'
import { searchAssetCategoryOptions } from '@/features/assets/api/assetCategoryLookupApi'
import { paginated, stubApi, success } from '../../support/apiFetchStub'
import { LEGACY_LAPTOP, withHistory } from '../../support/assetFixtures'

/** Request paths and payloads, checked against a MOCKED fetch. */

afterEach(() => vi.unstubAllGlobals())

describe('asset API calls', () => {
  it('lists assets with search, filters, sorting and paging as query parameters, leaving out empty ones', async () => {
    const requests = stubApi(() => paginated([LEGACY_LAPTOP]))
    const result = await listAssets({
      search: 'elitebook',
      status: 'AVAILABLE',
      categoryId: 'cat-laptops',
      departmentId: '',
      locationId: 'loc-1',
      sortBy: 'assetTag',
      sortOrder: 'asc',
      page: 2,
      pageSize: 20,
    })
    expect(result.items).toHaveLength(1)
    expect(requests[0]?.method).toBe('GET')
    expect(requests[0]?.path).toBe('/assets')
    expect(Object.fromEntries(requests[0]!.query)).toEqual({
      search: 'elitebook',
      status: 'AVAILABLE',
      categoryId: 'cat-laptops',
      locationId: 'loc-1',
      sortBy: 'assetTag',
      sortOrder: 'asc',
      page: '2',
      pageSize: '20',
    })
  })

  it('reads one asset by its internal id', async () => {
    const requests = stubApi(() => success({ asset: withHistory(LEGACY_LAPTOP) }))
    const asset = await getAsset('asset-internal-1')
    expect(requests[0]?.path).toBe('/assets/asset-internal-1')
    expect(asset.assetTag).toBe('LAP-2024-0001')
  })

  it('registers with POST and returns the backend-generated tag', async () => {
    const requests = stubApi(() => success({ asset: LEGACY_LAPTOP }, 201))
    const asset = await registerAsset({ name: 'emP-LAP001', categoryId: 'cat-laptops' })
    expect(requests[0]).toMatchObject({ method: 'POST', path: '/assets', body: { name: 'emP-LAP001', categoryId: 'cat-laptops' } })
    expect(asset.assetTag).toBe('LAP-2024-0001')
  })

  it('updates with PATCH and only the given fields', async () => {
    const requests = stubApi(() => success({ asset: LEGACY_LAPTOP }))
    await updateAsset('asset-internal-1', { serialNumber: null })
    expect(requests[0]).toMatchObject({ method: 'PATCH', path: '/assets/asset-internal-1', body: { serialNumber: null } })
  })

  it('retires and disposes with PATCH and no body', async () => {
    const requests = stubApi(() => success({ asset: LEGACY_LAPTOP }))
    await retireAsset('asset-internal-1')
    await disposeAsset('asset-internal-1')
    expect(requests.map((request) => [request.method, request.path, request.body])).toEqual([
      ['PATCH', '/assets/asset-internal-1/retire', undefined],
      ['PATCH', '/assets/asset-internal-1/dispose', undefined],
    ])
  })

  it('looks up serialized categories only, labelled with their tag prefix', async () => {
    const requests = stubApi(() =>
      paginated([{ id: 'cat-laptops', name: 'Laptops', tagPrefix: 'LAP', isSerialized: true }]),
    )
    const result = await searchAssetCategoryOptions(' lap ')
    expect(requests[0]?.path).toBe('/asset-categories')
    expect(requests[0]?.query.get('isSerialized')).toBe('true')
    expect(requests[0]?.query.get('search')).toBe('lap')
    expect(result.options).toEqual([{ value: 'cat-laptops', label: 'Laptops', description: 'Tag prefix LAP' }])
  })
})
