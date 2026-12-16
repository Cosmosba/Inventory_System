import { ORGANISATION_DEPENDENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { AssetListParams } from '../types/asset.types'

/**
 * Query keys of the asset data. The root is shared with the organisation
 * features, which refresh it when departments, locations or employees change
 * (assets show their names).
 */
export const assetQueryKeys = {
  all: ORGANISATION_DEPENDENT_QUERY_ROOTS.assets,
  lists: () => [...ORGANISATION_DEPENDENT_QUERY_ROOTS.assets, 'list'] as const,
  list: (params: AssetListParams) => [...ORGANISATION_DEPENDENT_QUERY_ROOTS.assets, 'list', params] as const,
  details: (assetId: string) => [...ORGANISATION_DEPENDENT_QUERY_ROOTS.assets, 'details', assetId] as const,
  categorySearch: (search: string) =>
    [...ORGANISATION_DEPENDENT_QUERY_ROOTS.assets, 'category-lookup', 'search', search] as const,
  categoryOption: (categoryId: string) =>
    [...ORGANISATION_DEPENDENT_QUERY_ROOTS.assets, 'category-lookup', 'option', categoryId] as const,
}
