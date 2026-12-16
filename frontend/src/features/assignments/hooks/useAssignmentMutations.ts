import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ORGANISATION_DEPENDENT_QUERY_ROOTS, ORGANISATION_QUERY_ROOTS } from '@/features/organisation-lookups'
import { assignAsset, returnAsset } from '../api/assignmentApi'
import type { AssignAssetRequest, ReturnAssetRequest } from '../types/assignment.types'

/**
 * Assigning and returning change the assignment records and the asset
 * itself (status, holder, department, location and, on return, condition),
 * locations count their assets, and the dashboard reports on all of them.
 * All of these are refetched afterwards.
 * Also used after a rejected request, which usually means the data on screen
 * is out of date (e.g. the asset was assigned by someone else meanwhile).
 */
export function refreshAfterAssignmentChange(queryClient: QueryClient): Promise<void> {
  return Promise.all(
    [
      ORGANISATION_DEPENDENT_QUERY_ROOTS.assignments,
      ORGANISATION_DEPENDENT_QUERY_ROOTS.assets,
      ORGANISATION_DEPENDENT_QUERY_ROOTS.reports,
      ORGANISATION_QUERY_ROOTS.locations,
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  ).then(() => undefined)
}

export function useAssignAsset() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: AssignAssetRequest) => assignAsset(body),
    onSettled: () => refreshAfterAssignmentChange(queryClient),
  })
}

export function useReturnAsset(assignmentId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: ReturnAssetRequest) => returnAsset(assignmentId, body),
    onSettled: () => refreshAfterAssignmentChange(queryClient),
  })
}
