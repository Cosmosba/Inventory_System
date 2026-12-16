import { usePermissions } from '@/features/auth'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { isPlacementControlledByAssignment } from '../rules/assetLifecycleRules'
import type { Asset } from '../types/asset.types'

export interface AssetPlacementEditability {
  /** The department can be picked in the form. */
  department: boolean
  /** The location can be picked in the form. */
  location: boolean
  /** Both are fixed by the asset's open assignment. */
  controlledByAssignment: boolean
}

/**
 * Whether the asset form may change the department and location: the user
 * needs permission to look them up, and an assigned asset keeps the placement
 * recorded by its assignment. Fields that cannot be changed are left out of
 * the update entirely, so they are never cleared by accident.
 */
export function useAssetPlacementEditability(asset?: Asset): AssetPlacementEditability {
  const { can } = usePermissions()
  const controlledByAssignment = asset ? isPlacementControlledByAssignment(asset.status) : false
  return {
    department: !controlledByAssignment && can(PERMISSIONS.departmentsView),
    location: !controlledByAssignment && can(PERMISSIONS.locationsView),
    controlledByAssignment,
  }
}
