import type { ReportDefinition, ReportPreviewDefinition } from '../../catalogue/reportCatalogue'
import type { ReportFilterState } from '../../hooks/useReportFilters'
import type { ReportPermissions } from '../../hooks/useReportPermissions'
import type { ReportQuery } from '../../types/report.types'

export interface ReportPreviewProps {
  report: ReportDefinition & { preview: ReportPreviewDefinition }
  filters: ReportFilterState
  permissions: ReportPermissions
}

/** The query of a preview: its filters from the URL, and the page when the endpoint pages. */
export function previewQuery({ report, filters }: Pick<ReportPreviewProps, 'report' | 'filters'>): ReportQuery {
  const query = filters.valuesFor(report.preview.filters)
  if (report.preview.paginated && filters.page > 1) query.page = String(filters.page)
  return query
}

/** A label from a presentation map, or the raw value when the backend sends one the frontend does not know. */
export function labelOf(presentation: Record<string, { label: string }>, value: string): string {
  return presentation[value]?.label ?? value
}
