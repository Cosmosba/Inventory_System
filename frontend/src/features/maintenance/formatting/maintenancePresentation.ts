import type { StatusBadgeTone } from '@/components/data-display/StatusBadge'
import { formatAmount } from '@/lib/formatting/numberFormatting'
import type { MaintenanceRecord, MaintenanceSortField, MaintenanceStatus } from '../types/maintenance.types'

type Presentation = StatusBadgeTone & { label: string; description: string }

/** Labels and badge colours of the backend's MaintenanceStatus values. */
export const MAINTENANCE_STATUS_PRESENTATION: Record<MaintenanceStatus, Presentation> = {
  REPORTED: {
    label: 'Reported',
    description: 'The problem is recorded and the asset is under maintenance. Work has not started.',
    badgeClassName: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClassName: 'bg-amber-500',
  },
  IN_PROGRESS: {
    label: 'In progress',
    description: 'Work on the asset has started.',
    badgeClassName: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClassName: 'bg-sky-500',
  },
  RESOLVED: {
    label: 'Resolved',
    description: 'The work is finished and the asset was returned to service.',
    badgeClassName: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClassName: 'bg-emerald-500',
  },
  CANCELLED: {
    label: 'Cancelled',
    description: 'Closed without a repair; the asset was returned to service.',
    badgeClassName: 'border-slate-200 bg-slate-100 text-slate-700',
    dotClassName: 'bg-slate-400',
  },
}

export interface MaintenanceSortOption {
  value: string
  label: string
  sortBy: MaintenanceSortField
  sortOrder: 'asc' | 'desc'
}

/** Orders offered for GET /api/maintenance (its sortBy fields). Records without the date sort first when newest first. */
export const MAINTENANCE_SORT_OPTIONS: readonly MaintenanceSortOption[] = [
  { value: 'reportedDate:desc', label: 'Reported, newest first', sortBy: 'reportedDate', sortOrder: 'desc' },
  { value: 'reportedDate:asc', label: 'Reported, oldest first', sortBy: 'reportedDate', sortOrder: 'asc' },
  { value: 'startedDate:desc', label: 'Started, newest first', sortBy: 'startedDate', sortOrder: 'desc' },
  { value: 'resolvedDate:desc', label: 'Resolved, newest first', sortBy: 'resolvedDate', sortOrder: 'desc' },
  { value: 'updatedAt:desc', label: 'Recently updated', sortBy: 'updatedAt', sortOrder: 'desc' },
  { value: 'createdAt:desc', label: 'Recently recorded', sortBy: 'createdAt', sortOrder: 'desc' },
  { value: 'status:asc', label: 'Status', sortBy: 'status', sortOrder: 'asc' },
]

/** A repair cost with two decimals and no currency (the backend records none); null when not recorded. */
export function formatRepairCost(value: MaintenanceRecord['repairCost']): string | null {
  if (value === null || value === '') return null
  return formatAmount(value)
}

/** The repair cost as a number, or null when not recorded. */
export function parseRepairCost(value: MaintenanceRecord['repairCost']): number | null {
  if (value === null || value === '') return null
  const cost = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(cost) ? cost : null
}
