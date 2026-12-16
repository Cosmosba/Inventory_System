import { usePermissions } from '@/features/auth'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import {
  canDisposeAssetInStatus,
  canEditAssetInStatus,
  canRetireAssetInStatus,
} from '../rules/assetLifecycleRules'
import type { AssetStatus } from '../types/asset.types'

export type AssetActionKind = 'edit' | 'retire' | 'dispose'

/** The asset actions the current user holds the permission for, before the asset's status is considered. */
export function useAssetActionPermissions(): Record<AssetActionKind, boolean> {
  const { can } = usePermissions()
  return {
    edit: can(PERMISSIONS.assetsUpdate),
    retire: can(PERMISSIONS.assetsRetire),
    dispose: can(PERMISSIONS.assetsDispose),
  }
}

/** The actions available for an asset: permitted for the user and accepted by the backend in its status. */
export function getAvailableAssetActions(
  permitted: Record<AssetActionKind, boolean>,
  status: AssetStatus,
): Record<AssetActionKind, boolean> {
  return {
    edit: permitted.edit && canEditAssetInStatus(status),
    retire: permitted.retire && canRetireAssetInStatus(status),
    dispose: permitted.dispose && canDisposeAssetInStatus(status),
  }
}
