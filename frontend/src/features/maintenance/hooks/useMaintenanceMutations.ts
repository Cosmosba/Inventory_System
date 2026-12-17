import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { MAINTENANCE_QUERY_ROOT, ORGANISATION_DEPENDENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import {
  cancelMaintenance,
  getMaintenanceRecord,
  openMaintenance,
  resolveMaintenance,
  updateMaintenance,
} from '../api/maintenanceApi'
import type {
  CancelMaintenanceRequest,
  OpenMaintenanceRequest,
  ResolveMaintenanceRequest,
  UpdateMaintenanceRequest,
} from '../types/maintenance.types'

/**
 * Opening, resolving and cancelling maintenance change the asset's status
 * (and, on resolving, possibly its condition); the asset pickers offer only
 * Available assets; the dashboard reports on maintenance. The maintenance,
 * asset and report data are therefore all refetched after every change, and
 * after a rejected request too, which usually means the data on screen is
 * out of date (e.g. someone else resolved the record meanwhile).
 */
export function refreshAfterMaintenanceChange(queryClient: QueryClient): Promise<void> {
  return Promise.all(
    [MAINTENANCE_QUERY_ROOT, ORGANISATION_DEPENDENT_QUERY_ROOTS.assets, ORGANISATION_DEPENDENT_QUERY_ROOTS.reports].map(
      (queryKey) => queryClient.invalidateQueries({ queryKey }),
    ),
  ).then(() => undefined)
}

export function useOpenMaintenance() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: OpenMaintenanceRequest) => openMaintenance(body),
    onSettled: () => refreshAfterMaintenanceChange(queryClient),
  })
}

/** Edits an open record, or starts work on it (`status: 'IN_PROGRESS'`). */
export function useUpdateMaintenance(maintenanceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdateMaintenanceRequest) => updateMaintenance(maintenanceId, body),
    onSettled: () => refreshAfterMaintenanceChange(queryClient),
  })
}

/**
 * The resolve and cancel responses describe the asset as it was before the
 * change (the backend reads the record before updating the asset), so the
 * record is read again to report the asset's actual resulting state.
 */
export function useResolveMaintenance(maintenanceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (body: ResolveMaintenanceRequest) => {
      await resolveMaintenance(maintenanceId, body)
      return getMaintenanceRecord(maintenanceId)
    },
    onSettled: () => refreshAfterMaintenanceChange(queryClient),
  })
}

export function useCancelMaintenance(maintenanceId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (body: CancelMaintenanceRequest) => {
      await cancelMaintenance(maintenanceId, body)
      return getMaintenanceRecord(maintenanceId)
    },
    onSettled: () => refreshAfterMaintenanceChange(queryClient),
  })
}
