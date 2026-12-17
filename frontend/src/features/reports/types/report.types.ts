/**
 * Report responses of /api/reports (server/src/services/reportingService.ts
 * return types). Monetary values are DECIMAL strings with no currency.
 * Report dates are applied as UTC calendar days (dateFrom/dateTo inclusive).
 */

export interface CountByKey {
  count: number
}

export interface AssetSummaryReport {
  total: number
  byStatus: { status: string; count: number }[]
  byCondition: { condition: string; count: number }[]
}

export interface AssetsByCategoryItem {
  categoryId: string
  categoryName: string
  count: number
}

export interface AssetsByDepartmentItem {
  departmentId: string | null
  departmentName: string | null
  count: number
}

export interface AssetsByLocationItem {
  locationId: string | null
  locationName: string | null
  count: number
}

export interface ExpiringWarrantyAsset {
  id: string
  assetTag: string
  name: string
  /** Calendar date (DATE column), sent as midnight UTC. */
  warrantyExpiryDate: string
  status: string
  condition: string
  categoryId: string
  categoryName: string
  currentLocationId: string | null
  currentLocationName: string | null
}

export interface AssetValueReport {
  totalValue: string
  coveredAssets: number
  totalAssets: number
  uncoveredAssets: number
  /** The backend's own note on what the value covers. */
  note: string
}

export interface StockSummaryReport {
  totalItems: number
  totalQuantity: number
  lowStockItems: number
  outOfStockItems: number
}

export interface StockMovementSummaryReport {
  byType: { movementType: string; totalQuantity: number }[]
}

export interface PurchaseSummaryReport {
  byStatus: { status: string; count: number; totalValue: string }[]
}

export interface OutstandingPurchase {
  purchaseId: string
  referenceNumber: string
  vendorId: string
  vendorName: string
  purchaseDate: string
  outstandingItems: {
    purchaseItemId: string
    description: string
    quantity: number
    quantityReceived: number
    quantityOutstanding: number
  }[]
}

export interface VendorPurchaseActivityItem {
  vendorId: string
  vendorName: string
  purchaseCount: number
  totalValue: string
}

export interface AssignmentSummaryReport {
  /** Always all-time: not affected by the date range. */
  openAssignments: number
  assignmentsCreated: number
  assignmentsReturned: number
  totalActivity: number
}

export interface MaintenanceSummaryReport {
  total: number
  byStatus: { status: string; count: number }[]
  totalRepairCost: string
  recordsWithCost: number
  avgResolutionHours: number | null
}

export interface MaintenanceWorkloadReport {
  totalOpen: number
  reportedCount: number
  inProgressCount: number
  byTechnician: { technician: string | null; openCount: number }[]
}

export const LIFECYCLE_EVENT_TYPES = [
  'ASSET_REGISTERED',
  'ASSET_PURCHASED',
  'ASSET_RECEIVED',
  'ASSIGNED',
  'RETURNED',
  'MAINTENANCE_REPORTED',
  'MAINTENANCE_STARTED',
  'MAINTENANCE_RESOLVED',
  'MAINTENANCE_CANCELLED',
  'AUDIT_EVENT',
] as const
export type LifecycleEventType = (typeof LIFECYCLE_EVENT_TYPES)[number]

export interface LifecycleEvent {
  eventType: LifecycleEventType | string
  /** ISO-8601: a timestamp for assignments, receipts and audit entries; a date at midnight UTC for maintenance and purchase dates. */
  eventDate: string
  description: string
  sourceId: string
  sourceType: string
  actor: string | null
  metadata: Record<string, string | number | boolean | null>
}

export interface AssetLifecycleReport {
  asset: {
    id: string
    assetTag: string
    name: string
    status: string
    condition: string
    categoryId: string
    categoryName: string
  }
  events: LifecycleEvent[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

/** Export identifiers accepted by GET /api/reports/exports/:reportType (reportingExportService REPORT_TYPES). */
export const EXPORT_REPORT_TYPES = [
  'assets-inventory',
  'assets-by-category',
  'assets-by-department',
  'assets-by-location',
  'assets-expiring-warranties',
  'assets-value',
  'stock-summary',
  'stock-movements',
  'purchases-summary',
  'purchases-outstanding',
  'purchases-by-vendor',
  'assignments-history',
  'maintenance-records',
] as const
export type ExportReportType = (typeof EXPORT_REPORT_TYPES)[number]

export type ExportFormat = 'csv' | 'xlsx'

/** Filters as query parameters; empty values are not sent. */
export type ReportQuery = Record<string, string>
