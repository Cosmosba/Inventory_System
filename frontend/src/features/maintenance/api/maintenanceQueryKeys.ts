import { MAINTENANCE_QUERY_ROOT } from '@/features/organisation-lookups'
import type { MaintenanceListParams } from '../types/maintenance.types'

/**
 * Query keys of the maintenance data. The root is shared (see
 * organisationQueryRoots.ts) so that asset changes refresh the asset names
 * shown on maintenance records.
 */
export const maintenanceQueryKeys = {
  all: MAINTENANCE_QUERY_ROOT,
  list: (params: MaintenanceListParams) => [...MAINTENANCE_QUERY_ROOT, 'list', params] as const,
  details: (maintenanceId: string) => [...MAINTENANCE_QUERY_ROOT, 'details', maintenanceId] as const,
  assetHistory: (assetId: string) => [...MAINTENANCE_QUERY_ROOT, 'asset-history', assetId] as const,
  userSearch: (search: string) => [...MAINTENANCE_QUERY_ROOT, 'user-lookup', search] as const,
}
