import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { fetchAssetOption, searchAssetOptions } from '../api/assignmentAssetLookupApi'
import { assignmentQueryKeys } from '../api/assignmentQueryKeys'

/** Asset options for a (debounced) search, loaded only while the picker is open. */
export function useAssignmentAssetLookup(search: string, availableOnly: boolean, enabled: boolean) {
  const normalizedSearch = search.trim()
  return useQuery({
    queryKey: assignmentQueryKeys.assetSearch(normalizedSearch, availableOnly),
    queryFn: ({ signal }) => searchAssetOptions(normalizedSearch, availableOnly, signal),
    enabled,
    placeholderData: keepPreviousData,
  })
}

/** The label of an asset known only by id (e.g. from a URL filter). Disabled for ''. */
export function useAssignmentAssetOption(assetId: string) {
  return useQuery({
    queryKey: assignmentQueryKeys.assetOption(assetId),
    queryFn: ({ signal }) => fetchAssetOption(assetId, signal),
    enabled: assetId !== '',
    staleTime: 5 * 60_000,
  })
}
