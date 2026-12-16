import { useQuery } from '@tanstack/react-query'
import { getAsset } from '../api/assetApi'
import { assetQueryKeys } from '../api/assetQueryKeys'

export function useAssetDetails(assetId: string) {
  return useQuery({
    queryKey: assetQueryKeys.details(assetId),
    queryFn: ({ signal }) => getAsset(assetId, signal),
  })
}
