import type { AssetStatus } from '../types/asset.types'

/**
 * Which lifecycle operations the backend accepts for an asset in each status
 * (server/src/services/assetService.ts). Actions the backend would reject are
 * not offered; the backend still checks again when the request arrives.
 *
 * - Update: rejected for retired and disposed assets.
 * - Retire: only an available asset. An assigned asset must be returned
 *   first; one under maintenance cannot be retired.
 * - Dispose: an available or retired asset. An assigned asset must be
 *   returned first; one under maintenance cannot be disposed.
 */
export function canEditAssetInStatus(status: AssetStatus): boolean {
  return status !== 'RETIRED' && status !== 'DISPOSED'
}

export function canRetireAssetInStatus(status: AssetStatus): boolean {
  return status === 'AVAILABLE'
}

export function canDisposeAssetInStatus(status: AssetStatus): boolean {
  return status === 'AVAILABLE' || status === 'RETIRED'
}

/** Why retire/dispose is not offered, for statuses where the user could act after another step. */
export function getLifecycleBlockReason(status: AssetStatus): string | null {
  if (status === 'ASSIGNED') return 'Assigned assets must be returned before they can be retired or disposed.'
  if (status === 'UNDER_MAINTENANCE') return 'Assets under maintenance cannot be retired or disposed.'
  return null
}

/**
 * While an asset is assigned, its department and location are those recorded
 * by the open assignment (set on assignment, cleared on return). They are not
 * edited directly then, so they stay consistent with the assignment record.
 */
export function isPlacementControlledByAssignment(status: AssetStatus): boolean {
  return status === 'ASSIGNED'
}
