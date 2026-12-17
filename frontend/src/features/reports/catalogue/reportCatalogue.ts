import type { ModuleId } from '@/config/moduleRegistry'
import type { ExportReportType } from '../types/report.types'
import type { ReportFilterKind } from './reportFilters'

export type ReportGroupId = 'assets' | 'assignments' | 'maintenance' | 'stock' | 'purchasing'

export const REPORT_GROUPS: readonly { id: ReportGroupId; label: string; description: string }[] = [
  { id: 'assets', label: 'Assets', description: 'The asset register: counts, distribution, value and warranties.' },
  { id: 'assignments', label: 'Assignments', description: 'Assets handed to employees and returned.' },
  { id: 'maintenance', label: 'Maintenance', description: 'Repairs reported, under way and resolved.' },
  { id: 'stock', label: 'Stock', description: 'Consumable stock levels and movements.' },
  { id: 'purchasing', label: 'Purchasing', description: 'Purchase orders, open deliveries and vendors.' },
]

export interface ReportPreviewDefinition {
  /** Path under /api/reports. */
  endpoint: string
  filters: readonly ReportFilterKind[]
  /** Accepts page/pageSize. */
  paginated?: boolean
}

export interface ReportExportDefinition {
  type: ExportReportType
  filters: readonly ReportFilterKind[]
  /** What one row of the file is. */
  contents: string
}

export interface ReportDefinition {
  id: string
  group: ReportGroupId
  title: string
  description: string
  /** A read endpoint shown on the page; absent for export-only reports. */
  preview?: ReportPreviewDefinition
  export?: ReportExportDefinition
  /** Limits of what the report covers, from the backend's own definitions. */
  notes?: readonly string[]
  /** A module page that lists the same records interactively. */
  relatedModule?: ModuleId
}

const UTC_DAYS = 'Dates are whole calendar days in UTC, so near midnight a record can fall on the neighbouring day.'

/**
 * Every report the backend offers (reportingController.ts and
 * reportingExportService.ts). The dashboard endpoint is the dashboard itself.
 */
export const REPORT_CATALOGUE: readonly ReportDefinition[] = [
  {
    id: 'asset-summary',
    group: 'assets',
    title: 'Asset summary',
    description: 'How many assets are registered, by status and by condition.',
    preview: { endpoint: 'assets/summary', filters: [] },
    notes: ['Counts every registered asset, including retired and disposed ones.'],
  },
  {
    id: 'asset-inventory',
    group: 'assets',
    title: 'Asset inventory',
    description: 'Every asset with its category, status, condition, holder, location and purchase details.',
    export: {
      type: 'assets-inventory',
      filters: ['assetCategory', 'department', 'location', 'assetStatus', 'assetCondition'],
      contents: 'One row per asset.',
    },
    notes: ['This report is an export only. Browse and search the same assets in the asset register.'],
    relatedModule: 'assets',
  },
  {
    id: 'assets-by-category',
    group: 'assets',
    title: 'Assets by category',
    description: 'The number of assets in each category.',
    preview: { endpoint: 'assets/by-category', filters: [] },
    export: { type: 'assets-by-category', filters: [], contents: 'One row per category.' },
  },
  {
    id: 'assets-by-department',
    group: 'assets',
    title: 'Assets by department',
    description: 'The number of assets held by each department, and those held by none.',
    preview: { endpoint: 'assets/by-department', filters: [] },
    export: { type: 'assets-by-department', filters: [], contents: 'One row per department.' },
  },
  {
    id: 'assets-by-location',
    group: 'assets',
    title: 'Assets by location',
    description: 'The number of assets at each location, and those with no location.',
    preview: { endpoint: 'assets/by-location', filters: [] },
    export: { type: 'assets-by-location', filters: [], contents: 'One row per location.' },
  },
  {
    id: 'expiring-warranties',
    group: 'assets',
    title: 'Expiring warranties',
    description: 'Assets whose warranty ends within the chosen number of days.',
    preview: { endpoint: 'assets/expiring-warranties', filters: ['warrantyDays'], paginated: true },
    export: { type: 'assets-expiring-warranties', filters: ['warrantyDays'], contents: 'One row per asset.' },
    notes: [
      'The window runs from today (in UTC) to the chosen number of days ahead, inclusive.',
      'Only assets with a recorded warranty expiry date are included; warranties already expired are not.',
    ],
  },
  {
    id: 'asset-value',
    group: 'assets',
    title: 'Asset value',
    description: 'The total recorded purchase cost of the assets, and how many assets have no cost recorded.',
    preview: { endpoint: 'assets/value', filters: [] },
    export: { type: 'assets-value', filters: [], contents: 'A single summary row.' },
    notes: [
      'Only assets with a recorded purchase cost are added up, so the total is not the value of the whole inventory.',
      'Every registered asset is included, retired and disposed ones too.',
      'No currency is recorded: amounts are shown as entered.',
    ],
  },
  {
    id: 'asset-lifecycle',
    group: 'assets',
    title: 'Asset lifecycle',
    description: 'One asset’s history in date order: registration, purchase, assignments, maintenance and audit entries.',
    preview: { endpoint: 'assets/:assetId/lifecycle', filters: [], paginated: true },
    notes: ['Retirement and disposal appear only as audit entries: the system keeps no separate status history.'],
    relatedModule: 'assets',
  },
  {
    id: 'assignments',
    group: 'assignments',
    title: 'Assignment activity',
    description: 'Assets assigned and returned in a period, and the assignments still open.',
    preview: { endpoint: 'assignments/summary', filters: ['dateRange'] },
    export: {
      type: 'assignments-history',
      filters: ['dateRange', 'employee', 'department', 'assignmentState'],
      contents: 'One row per assignment, filtered by the date it was assigned.',
    },
    notes: ['Open assignments are counted over all time, whatever the period.', UTC_DAYS],
    relatedModule: 'assignments',
  },
  {
    id: 'maintenance-summary',
    group: 'maintenance',
    title: 'Maintenance summary',
    description: 'Maintenance records by status, the repair cost recorded and the average time to resolve.',
    preview: { endpoint: 'maintenance/summary', filters: ['dateRange'] },
    export: {
      type: 'maintenance-records',
      filters: ['dateRange', 'maintenanceStatus', 'technician'],
      contents: 'One row per maintenance record, filtered by the date it was reported.',
    },
    notes: [
      'Records are included by the date they were reported.',
      'The average time to resolve is measured between calendar dates, so it is a whole number of days: a repair resolved on the day it was reported counts as 0.',
      'No currency is recorded: amounts are shown as entered.',
      UTC_DAYS,
    ],
    relatedModule: 'maintenance',
  },
  {
    id: 'maintenance-workload',
    group: 'maintenance',
    title: 'Maintenance workload',
    description: 'Open maintenance records by status and by technician.',
    preview: { endpoint: 'maintenance/workload', filters: [] },
    relatedModule: 'maintenance',
  },
  {
    id: 'stock-summary',
    group: 'stock',
    title: 'Stock summary',
    description: 'How many stock items there are, the total quantity, and how many are low or out of stock.',
    preview: { endpoint: 'stock/summary', filters: [] },
    export: { type: 'stock-summary', filters: [], contents: 'One row per stock item, with its quantities.' },
    relatedModule: 'stock',
  },
  {
    id: 'stock-movements',
    group: 'stock',
    title: 'Stock movements',
    description: 'Quantities received, issued, returned, adjusted and disposed of in a period.',
    preview: { endpoint: 'stock/movements', filters: ['dateRange'] },
    export: {
      type: 'stock-movements',
      filters: ['dateRange', 'stockItem'],
      contents: 'One row per movement in the ledger.',
    },
    notes: ['Movements are included by the time they were recorded.', UTC_DAYS],
    relatedModule: 'stock',
  },
  {
    id: 'purchases-summary',
    group: 'purchasing',
    title: 'Purchase summary',
    description: 'The number and value of purchase orders in each status.',
    preview: { endpoint: 'purchases/summary', filters: ['dateRange'] },
    export: {
      type: 'purchases-summary',
      filters: ['dateRange', 'vendor', 'purchaseStatus'],
      contents: 'One row per purchase order, filtered by its purchase date.',
    },
    notes: ['Orders are included by their purchase date.', 'No currency is recorded: amounts are shown as entered.', UTC_DAYS],
    relatedModule: 'purchasing',
  },
  {
    id: 'outstanding-purchases',
    group: 'purchasing',
    title: 'Outstanding purchases',
    description: 'Confirmed purchase orders with items still to be received.',
    preview: { endpoint: 'purchases/outstanding', filters: [], paginated: true },
    export: { type: 'purchases-outstanding', filters: [], contents: 'One row per purchase line still to be received.' },
    relatedModule: 'purchasing',
  },
  {
    id: 'purchases-by-vendor',
    group: 'purchasing',
    title: 'Purchases by vendor',
    description: 'The number and value of purchase orders placed with each vendor.',
    preview: { endpoint: 'purchases/by-vendor', filters: ['dateRange'] },
    export: { type: 'purchases-by-vendor', filters: ['dateRange'], contents: 'One row per vendor.' },
    notes: [
      'Purchase orders in every status are counted, drafts and cancelled orders included.',
      'Orders are included by their purchase date.',
      'No currency is recorded: amounts are shown as entered.',
      UTC_DAYS,
    ],
    relatedModule: 'purchasing',
  },
]

export function getReportDefinition(reportId: string): ReportDefinition | undefined {
  return REPORT_CATALOGUE.find((report) => report.id === reportId)
}
