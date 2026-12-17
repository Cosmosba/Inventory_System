import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getMaintenanceRecord, listAssetMaintenance, listMaintenance } from '../api/maintenanceApi'
import { maintenanceQueryKeys } from '../api/maintenanceQueryKeys'
import { searchUserOptions } from '../api/maintenanceUserLookupApi'
import type { MaintenanceListParams } from '../types/maintenance.types'

/** One page of maintenance records. The previous page stays visible while the next one loads. */
export function useMaintenanceList(params: MaintenanceListParams) {
  return useQuery({
    queryKey: maintenanceQueryKeys.list(params),
    queryFn: ({ signal }) => listMaintenance(params, signal),
    placeholderData: keepPreviousData,
  })
}

export function useMaintenanceRecord(maintenanceId: string) {
  return useQuery({
    queryKey: maintenanceQueryKeys.details(maintenanceId),
    queryFn: ({ signal }) => getMaintenanceRecord(maintenanceId, signal),
  })
}

/** Every maintenance record of an asset. Disabled while `enabled` is false (e.g. without permission). */
export function useAssetMaintenanceHistory(assetId: string, enabled = true) {
  return useQuery({
    queryKey: maintenanceQueryKeys.assetHistory(assetId),
    queryFn: ({ signal }) => listAssetMaintenance(assetId, signal),
    enabled,
  })
}

/** Active user accounts for the "assigned to" picker, loaded only while it is open. */
export function useMaintenanceUserLookup(search: string, enabled: boolean) {
  const normalizedSearch = search.trim()
  return useQuery({
    queryKey: maintenanceQueryKeys.userSearch(normalizedSearch),
    queryFn: ({ signal }) => searchUserOptions(normalizedSearch, signal),
    enabled,
    placeholderData: keepPreviousData,
  })
}
