import type { LifecycleEventType } from '../types/report.types'

/** Row limits of the export endpoint (reportingExportController.ts). The backend enforces them; they are shown as guidance. */
export const EXPORT_ROW_LIMITS = { csv: 50_000, xlsx: 20_000 } as const
/** Excel exports prepared at the same time, server-wide (exportConcurrency.ts). */
export const MAX_CONCURRENT_XLSX_EXPORTS = 3

export const LIFECYCLE_EVENT_LABELS: Record<LifecycleEventType, string> = {
  ASSET_REGISTERED: 'Registered',
  ASSET_PURCHASED: 'Purchased',
  ASSET_RECEIVED: 'Received',
  ASSIGNED: 'Assigned',
  RETURNED: 'Returned',
  MAINTENANCE_REPORTED: 'Maintenance reported',
  MAINTENANCE_STARTED: 'Maintenance started',
  MAINTENANCE_RESOLVED: 'Maintenance resolved',
  MAINTENANCE_CANCELLED: 'Maintenance cancelled',
  AUDIT_EVENT: 'Audit entry',
}

export function getLifecycleEventLabel(eventType: string): string {
  return LIFECYCLE_EVENT_LABELS[eventType as LifecycleEventType] ?? eventType
}

/** Lifecycle events from DATE columns (maintenance and purchase dates) carry no time of day. */
const DATE_ONLY_EVENTS = new Set<string>([
  'ASSET_PURCHASED',
  'MAINTENANCE_REPORTED',
  'MAINTENANCE_STARTED',
  'MAINTENANCE_RESOLVED',
  'MAINTENANCE_CANCELLED',
])

export function isDateOnlyLifecycleEvent(eventType: string): boolean {
  return DATE_ONLY_EVENTS.has(eventType)
}

export const ASSIGNMENT_STATE_LABELS = { all: 'All assignments', open: 'Open assignments', closed: 'Returned assignments' } as const

const dayFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

/** An average resolution time in hours, as days (the backend measures between calendar dates). */
export function formatResolutionHours(hours: number | null): string | null {
  if (hours === null) return null
  const days = hours / 24
  return `${dayFormat.format(days)} ${days === 1 ? 'day' : 'days'}`
}
