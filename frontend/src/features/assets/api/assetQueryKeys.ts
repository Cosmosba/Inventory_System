import { ORGANISATION_DEPENDENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { AssetListParams, AssetStatus } from '../types/asset.types'

/**
 * Query keys of the asset data. The root is shared with the organisation
 * features, which refresh it when departments, locations or employees change
 * (assets show their names).
 *
 * The asset pickers of other screens (assignments, maintenance) keep their
 * options here too, so any asset change (e.g. retiring one, or sending it for
 * maintenance) refreshes which assets they offer.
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
  lookupSearch: (search: string, status: AssetStatus | null) =>
    [...ORGANISATION_DEPENDENT_QUERY_ROOTS.assets, 'asset-lookup', status ?? 'all', search] as const,
  lookupOption: (assetId: string) =>
    [...ORGANISATION_DEPENDENT_QUERY_ROOTS.assets, 'asset-lookup', 'option', assetId] as const,
}
