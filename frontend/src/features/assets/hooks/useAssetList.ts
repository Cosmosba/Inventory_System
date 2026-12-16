import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { listAssets } from '../api/assetApi'
import { assetQueryKeys } from '../api/assetQueryKeys'
import type { AssetListParams } from '../types/asset.types'

/** One page of the asset register. The previous page stays visible while the next one loads. */
export function useAssetList(params: AssetListParams) {
  return useQuery({
    queryKey: assetQueryKeys.list(params),
    queryFn: ({ signal }) => listAssets(params, signal),
    placeholderData: keepPreviousData,
  })
}
