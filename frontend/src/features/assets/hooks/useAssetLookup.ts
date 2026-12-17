import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { fetchAssetOption, searchAssetOptions } from '../api/assetLookupApi'
import { assetQueryKeys } from '../api/assetQueryKeys'
import type { AssetStatus } from '../types/asset.types'

/** Asset options for a (debounced) search, loaded only while the picker is open. */
export function useAssetLookup(search: string, status: AssetStatus | null, enabled: boolean) {
  const normalizedSearch = search.trim()
  return useQuery({
    queryKey: assetQueryKeys.lookupSearch(normalizedSearch, status),
    queryFn: ({ signal }) => searchAssetOptions(normalizedSearch, status, signal),
    enabled,
    placeholderData: keepPreviousData,
  })
}

/** The label of an asset known only by id (e.g. from a URL filter). Disabled for ''. */
export function useAssetOption(assetId: string) {
  return useQuery({
    queryKey: assetQueryKeys.lookupOption(assetId),
    queryFn: ({ signal }) => fetchAssetOption(assetId, signal),
    enabled: assetId !== '',
    staleTime: 5 * 60_000,
  })
}
