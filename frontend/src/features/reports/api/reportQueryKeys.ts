import { ORGANISATION_DEPENDENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { ReportQuery } from '../types/report.types'

/**
 * Under the reports root, which asset, assignment, stock, purchase,
 * maintenance, organisation and import changes invalidate.
 */
export const reportQueryKeys = {
  all: ORGANISATION_DEPENDENT_QUERY_ROOTS.reports,
  view: (endpoint: string, query: ReportQuery) => [...ORGANISATION_DEPENDENT_QUERY_ROOTS.reports, 'view', endpoint, query] as const,
}
