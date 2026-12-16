import { ORGANISATION_DEPENDENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { AssignmentListParams } from '../types/assignment.types'

const ASSIGNMENTS = ORGANISATION_DEPENDENT_QUERY_ROOTS.assignments
const ASSETS = ORGANISATION_DEPENDENT_QUERY_ROOTS.assets

/**
 * Query keys of the assignment data, under a root shared with the
 * organisation features (assignments show employee and department names).
 * The asset pickers' options live under the assets root, so that any asset
 * change (e.g. retiring one) refreshes which assets can be assigned.
 */
export const assignmentQueryKeys = {
  all: ASSIGNMENTS,
  list: (params: AssignmentListParams) => [...ASSIGNMENTS, 'list', params] as const,
  details: (assignmentId: string) => [...ASSIGNMENTS, 'details', assignmentId] as const,
  assetHistory: (assetId: string) => [...ASSIGNMENTS, 'asset-history', assetId] as const,
  assetSearch: (search: string, availableOnly: boolean) =>
    [...ASSETS, 'assignment-lookup', availableOnly ? 'available' : 'all', search] as const,
  assetOption: (assetId: string) => [...ASSETS, 'assignment-lookup', 'option', assetId] as const,
}
