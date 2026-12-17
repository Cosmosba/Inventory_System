import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import {
  MAINTENANCE_QUERY_ROOT,
  ORGANISATION_DEPENDENT_QUERY_ROOTS,
  ORGANISATION_QUERY_ROOTS,
} from '@/features/organisation-lookups'
import { disposeAsset, registerAsset, retireAsset, updateAsset } from '../api/assetApi'
import { assetQueryKeys } from '../api/assetQueryKeys'
import type { RegisterAssetRequest, UpdateAssetRequest } from '../types/asset.types'

/**
 * Asset mutations. Afterwards the asset data is refetched (the mutation
 * responses lack the details page's assignment history, so they are not
 * stored directly), and so are the locations, whose pages count their assets,
 * the dashboard's reports, and the maintenance records, which show the
 * asset's tag, name and condition.
 */
export function refreshAfterAssetChange(queryClient: QueryClient): Promise<void> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: assetQueryKeys.all }),
    queryClient.invalidateQueries({ queryKey: ORGANISATION_DEPENDENT_QUERY_ROOTS.reports }),
    queryClient.invalidateQueries({ queryKey: ORGANISATION_QUERY_ROOTS.locations }),
    queryClient.invalidateQueries({ queryKey: MAINTENANCE_QUERY_ROOT }),
  ]).then(() => undefined)
}

export function useRegisterAsset() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: RegisterAssetRequest) => registerAsset(body),
    onSuccess: () => refreshAfterAssetChange(queryClient),
  })
}

/** Updates an asset with only the changed fields. */
export function useUpdateAsset(assetId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateAssetRequest) => updateAsset(assetId, body),
    onSuccess: () => refreshAfterAssetChange(queryClient),
  })
}

export function useRetireAsset(assetId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => retireAsset(assetId),
    onSuccess: () => refreshAfterAssetChange(queryClient),
  })
}

export function useDisposeAsset(assetId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => disposeAsset(assetId),
    onSuccess: () => refreshAfterAssetChange(queryClient),
  })
}
