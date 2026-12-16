import { QueryClient } from '@tanstack/react-query'
import { describe, expect, it } from 'vitest'
import {
  ASSET_CONDITION_PRESENTATION,
  ASSET_STATUS_PRESENTATION,
  getAssetConditionLabel,
  getAssetStatusLabel,
} from '@/features/assets/formatting/assetStatusPresentation'
import {
  formatPurchaseCost,
  getWarrantyState,
  toDateInputValue,
} from '@/features/assets/formatting/assetValueFormatting'
import { getAvailableAssetActions } from '@/features/assets/hooks/useAssetActionPermissions'
import { refreshAfterAssetChange } from '@/features/assets/hooks/useAssetMutations'
import { ASSET_CONDITIONS, ASSET_STATUSES } from '@/features/assets/types/asset.types'
import { invalidateOrganisationData } from '@/features/organisation-lookups'

describe('asset status and condition labels', () => {
  it('has a readable label for every backend value', () => {
    expect(ASSET_STATUSES.map(getAssetStatusLabel)).toEqual([
      'Available',
      'Assigned',
      'Under maintenance',
      'Retired',
      'Disposed',
    ])
    expect(ASSET_CONDITIONS.map(getAssetConditionLabel)).toEqual(['New', 'Good', 'Fair', 'Poor', 'Damaged'])
    expect(Object.keys(ASSET_STATUS_PRESENTATION)).toEqual([...ASSET_STATUSES])
    expect(Object.keys(ASSET_CONDITION_PRESENTATION)).toEqual([...ASSET_CONDITIONS])
  })
})

describe('asset actions by status', () => {
  const all = { edit: true, retire: true, dispose: true }

  it('follows the backend rules for each status', () => {
    expect(getAvailableAssetActions(all, 'AVAILABLE')).toEqual({ edit: true, retire: true, dispose: true })
    expect(getAvailableAssetActions(all, 'ASSIGNED')).toEqual({ edit: true, retire: false, dispose: false })
    expect(getAvailableAssetActions(all, 'UNDER_MAINTENANCE')).toEqual({ edit: true, retire: false, dispose: false })
    expect(getAvailableAssetActions(all, 'RETIRED')).toEqual({ edit: false, retire: false, dispose: true })
    expect(getAvailableAssetActions(all, 'DISPOSED')).toEqual({ edit: false, retire: false, dispose: false })
  })

  it('never offers an action without its permission', () => {
    expect(getAvailableAssetActions({ edit: false, retire: false, dispose: false }, 'AVAILABLE')).toEqual({
      edit: false,
      retire: false,
      dispose: false,
    })
  })
})

describe('asset value formatting', () => {
  it('formats the decimal cost with two places and no currency', () => {
    expect(formatPurchaseCost('1250')).toMatch(/^1[,.\s]?250[.,]00$/)
    expect(formatPurchaseCost(null)).toBeNull()
  })

  it('reads calendar dates without time-zone shifts', () => {
    expect(toDateInputValue('2027-03-15T00:00:00.000Z')).toBe('2027-03-15')
    expect(getWarrantyState('2027-03-15T00:00:00.000Z', '2027-03-15')).toBe('active')
    expect(getWarrantyState('2027-03-15T00:00:00.000Z', '2027-03-16')).toBe('expired')
    expect(getWarrantyState(null, '2027-03-16')).toBeNull()
  })
})

describe('cache invalidation', () => {
  function seededClient() {
    const queryClient = new QueryClient()
    for (const key of [['assets', 'list', {}], ['locations', 'details', 'loc-1'], ['departments', 'list', {}]]) {
      queryClient.setQueryData(key, { seeded: true })
    }
    return queryClient
  }
  const isStale = (queryClient: QueryClient, key: unknown[]) => queryClient.getQueryState(key)?.isInvalidated

  it('refreshes the assets and the locations (which count assets) after an asset change', async () => {
    const queryClient = seededClient()
    await refreshAfterAssetChange(queryClient)
    expect(isStale(queryClient, ['assets', 'list', {}])).toBe(true)
    expect(isStale(queryClient, ['locations', 'details', 'loc-1'])).toBe(true)
    expect(isStale(queryClient, ['departments', 'list', {}])).toBe(false)
  })

  it('refreshes the assets when organisation records change, as assets show their names', async () => {
    const queryClient = seededClient()
    await invalidateOrganisationData(queryClient)
    expect(isStale(queryClient, ['assets', 'list', {}])).toBe(true)
  })
})
