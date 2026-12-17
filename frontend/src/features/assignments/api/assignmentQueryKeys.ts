import { ORGANISATION_DEPENDENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { AssignmentListParams } from '../types/assignment.types'

const ASSIGNMENTS = ORGANISATION_DEPENDENT_QUERY_ROOTS.assignments

/**
 * Query keys of the assignment data, under a root shared with the
 * organisation features (assignments show employee and department names).
 * The asset picker is the assets feature's, whose options live under the
 * assets root, so any asset change refreshes which assets can be assigned.
 */
export const assignmentQueryKeys = {
  all: ASSIGNMENTS,
  list: (params: AssignmentListParams) => [...ASSIGNMENTS, 'list', params] as const,
  details: (assignmentId: string) => [...ASSIGNMENTS, 'details', assignmentId] as const,
  assetHistory: (assetId: string) => [...ASSIGNMENTS, 'asset-history', assetId] as const,
}
