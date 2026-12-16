import { formatAmount, formatCount } from '@/lib/formatting/numberFormatting'

export { formatAmount, formatCount }

const percentFormat = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0 })
const daysFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

/** A share of a whole, e.g. "23%"; "0%" for an empty whole. */
export function formatShare(part: number, whole: number): string {
  return percentFormat.format(whole > 0 ? part / whole : 0)
}

/** The backend measures resolution in whole days (as hours): shown in days. */
export function formatResolutionTime(hours: number): string {
  const days = hours / 24
  if (days === 0) return 'Same day'
  return `${daysFormat.format(days)} ${days === 1 ? 'day' : 'days'}`
}

export const MAINTENANCE_STATUS_LABELS: Record<string, string> = {
  REPORTED: 'Reported',
  IN_PROGRESS: 'In progress',
  RESOLVED: 'Resolved',
  CANCELLED: 'Cancelled',
}

export const PURCHASE_STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Draft',
  CONFIRMED: 'Confirmed',
  RECEIVED: 'Received',
  CANCELLED: 'Cancelled',
}

/** A backend status shown by its label, or as sent when it is unknown. */
export function getStatusLabel(labels: Record<string, string>, status: string): string {
  return labels[status] ?? status
}
