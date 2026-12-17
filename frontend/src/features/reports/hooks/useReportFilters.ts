import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { readListPage } from '@/hooks/useListQueryState'
import { ASSET_CONDITIONS, ASSET_STATUSES } from '@/features/assets'
import { MAINTENANCE_STATUSES } from '@/features/maintenance'
import { PURCHASE_STATUSES } from '@/features/purchasing'
import { REPORT_FILTERS, sanitizeFilterValue, type ReportFilterKind } from '../catalogue/reportFilters'
import type { ReportQuery } from '../types/report.types'
import type { ReportPermissions } from './useReportPermissions'

const ENUM_VALUES: Partial<Record<ReportFilterKind, readonly string[]>> = {
  assetStatus: ASSET_STATUSES,
  assetCondition: ASSET_CONDITIONS,
  purchaseStatus: PURCHASE_STATUSES,
  maintenanceStatus: MAINTENANCE_STATUSES,
  assignmentState: ['open', 'closed', 'all'],
}

export interface ReportFilterState {
  /** Values of the given filters, checked against what the backend accepts. */
  valuesFor: (kinds: readonly ReportFilterKind[]) => ReportQuery
  /** A single parameter's value ('' when unset). */
  value: (param: string) => string
  setValue: (param: string, value: string) => void
  page: number
  setPage: (page: number) => void
  /** Filters the user may use (the picker's data needs its own view permission). */
  isAvailable: (kind: ReportFilterKind) => boolean
  hasValues: (kinds: readonly ReportFilterKind[]) => boolean
  clear: (kinds: readonly ReportFilterKind[]) => void
}

/**
 * A report's filters, kept in the URL under the backend's parameter names so
 * a link reproduces the same report. Changing a filter returns to page 1.
 */
export function useReportFilters(kinds: readonly ReportFilterKind[], permissions: ReportPermissions): ReportFilterState {
  const [searchParams, setSearchParams] = useSearchParams()

  const isAvailable = useCallback(
    (kind: ReportFilterKind) => {
      const requires = REPORT_FILTERS[kind].requires
      return requires === undefined || permissions.can(requires)
    },
    [permissions],
  )

  const values = useMemo(() => {
    const result: Record<string, string> = {}
    for (const kind of kinds) {
      if (!isAvailable(kind)) continue
      for (const param of REPORT_FILTERS[kind].params) {
        result[param] = sanitizeFilterValue(param, searchParams.get(param) ?? '', ENUM_VALUES[kind])
      }
    }
    return result
  }, [kinds, isAvailable, searchParams])

  const update = useCallback(
    (changes: Record<string, string>, resetPage: boolean) => {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current)
          for (const [key, value] of Object.entries(changes)) {
            if (value) next.set(key, value)
            else next.delete(key)
          }
          if (resetPage) next.delete('page')
          return next
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  const valuesFor = useCallback(
    (subset: readonly ReportFilterKind[]) => {
      const query: ReportQuery = {}
      for (const kind of subset) {
        for (const param of REPORT_FILTERS[kind].params) {
          if (values[param]) query[param] = values[param]
        }
      }
      return query
    },
    [values],
  )

  return {
    valuesFor,
    value: (param) => values[param] ?? '',
    setValue: (param, value) => update({ [param]: value }, true),
    page: readListPage(searchParams.get('page')),
    setPage: (page) => update({ page: page > 1 ? String(page) : '' }, false),
    isAvailable,
    hasValues: (subset) => Object.keys(valuesFor(subset)).length > 0,
    clear: (subset) =>
      update(Object.fromEntries(subset.flatMap((kind) => REPORT_FILTERS[kind].params.map((param) => [param, '']))), true),
  }
}
