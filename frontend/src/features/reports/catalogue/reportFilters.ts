import { PERMISSIONS, type PermissionName } from '@/lib/permissions/permissionNames'

/**
 * The filters report endpoints accept, by the query parameter the backend
 * reads (reportingController.ts and reportingExportService.ts). The same
 * name is used in the page URL.
 */
export type ReportFilterKind =
  | 'dateRange'
  | 'warrantyDays'
  | 'assetCategory'
  | 'department'
  | 'location'
  | 'assetStatus'
  | 'assetCondition'
  | 'vendor'
  | 'purchaseStatus'
  | 'employee'
  | 'assignmentState'
  | 'maintenanceStatus'
  | 'technician'
  | 'stockItem'

export interface ReportFilterDefinition {
  /** Query parameters the filter sets. */
  params: readonly string[]
  /** The permission its picker needs to load options; without it the filter is not offered. */
  requires?: PermissionName
}

export const REPORT_FILTERS: Record<ReportFilterKind, ReportFilterDefinition> = {
  dateRange: { params: ['dateFrom', 'dateTo'] },
  warrantyDays: { params: ['days'] },
  assetCategory: { params: ['categoryId'], requires: PERMISSIONS.assetCategoriesView },
  department: { params: ['departmentId'], requires: PERMISSIONS.departmentsView },
  location: { params: ['locationId'], requires: PERMISSIONS.locationsView },
  assetStatus: { params: ['status'] },
  assetCondition: { params: ['condition'] },
  vendor: { params: ['vendorId'], requires: PERMISSIONS.vendorsView },
  purchaseStatus: { params: ['status'] },
  employee: { params: ['employeeId'], requires: PERMISSIONS.employeesView },
  assignmentState: { params: ['state'] },
  maintenanceStatus: { params: ['status'] },
  technician: { params: ['technician'] },
  stockItem: { params: ['stockItemId'], requires: PERMISSIONS.stockView },
}

/** Days ahead offered for the expiring-warranty window (the backend accepts 1–3650; 30 by default). */
export const WARRANTY_DAY_OPTIONS = [30, 60, 90, 180, 365] as const
export const DEFAULT_WARRANTY_DAYS = 30

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * A URL value checked against what the backend accepts for the parameter,
 * or '' when it would be rejected (so an edited URL cannot cause a 400).
 */
export function sanitizeFilterValue(param: string, value: string, allowed?: readonly string[]): string {
  const trimmed = value.trim()
  if (trimmed === '') return ''
  if (param === 'dateFrom' || param === 'dateTo') return ISO_DATE.test(trimmed) ? trimmed : ''
  if (param === 'days') {
    if (!/^\d+$/.test(trimmed)) return ''
    const days = Number(trimmed)
    return days >= 1 && days <= 3650 ? String(days) : ''
  }
  if (param.endsWith('Id')) return UUID.test(trimmed) ? trimmed : ''
  if (param === 'technician') return trimmed.slice(0, 150)
  if (allowed) return allowed.includes(trimmed) ? trimmed : ''
  return trimmed
}
