import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getAssignment, listAssetAssignmentHistory, listAssignments } from '../api/assignmentApi'
import { assignmentQueryKeys } from '../api/assignmentQueryKeys'
import type { AssignmentListParams } from '../types/assignment.types'

/** One page of assignments. The previous page stays visible while the next one loads. */
export function useAssignmentList(params: AssignmentListParams) {
  return useQuery({
    queryKey: assignmentQueryKeys.list(params),
    queryFn: ({ signal }) => listAssignments(params, signal),
    placeholderData: keepPreviousData,
  })
}

export function useAssignmentDetails(assignmentId: string) {
  return useQuery({
    queryKey: assignmentQueryKeys.details(assignmentId),
    queryFn: ({ signal }) => getAssignment(assignmentId, signal),
  })
}

/** Every assignment of an asset, newest first. Disabled while `enabled` is false (e.g. without permission). */
export function useAssetAssignmentHistory(assetId: string, enabled = true) {
  return useQuery({
    queryKey: assignmentQueryKeys.assetHistory(assetId),
    queryFn: ({ signal }) => listAssetAssignmentHistory(assetId, signal),
    enabled,
  })
}
