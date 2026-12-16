import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { fetchAssetCategoryOption, searchAssetCategoryOptions } from '../api/assetCategoryLookupApi'
import { assetQueryKeys } from '../api/assetQueryKeys'

/** Category options for a (debounced) search. Loads only while `enabled`, i.e. while the picker is open. */
export function useAssetCategoryLookup(search: string, enabled: boolean) {
  const normalizedSearch = search.trim()
  return useQuery({
    queryKey: assetQueryKeys.categorySearch(normalizedSearch),
    queryFn: ({ signal }) => searchAssetCategoryOptions(normalizedSearch, signal),
    enabled,
    placeholderData: keepPreviousData,
  })
}

/** The label of a category known only by id (e.g. from a URL filter). Disabled for ''. */
export function useAssetCategoryOption(categoryId: string) {
  return useQuery({
    queryKey: assetQueryKeys.categoryOption(categoryId),
    queryFn: ({ signal }) => fetchAssetCategoryOption(categoryId, signal),
    enabled: categoryId !== '',
    staleTime: 5 * 60_000,
  })
}
