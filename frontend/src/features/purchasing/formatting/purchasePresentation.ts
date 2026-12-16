import type { StatusBadgeTone } from '@/components/data-display/StatusBadge'
import type { PurchaseSortField, PurchaseStatus } from '../types/purchase.types'

type Presentation = StatusBadgeTone & { label: string; description: string }

/** Labels and badge colours of the backend's PurchaseStatus values. */
export const PURCHASE_STATUS_PRESENTATION: Record<PurchaseStatus, Presentation> = {
  DRAFT: {
    label: 'Draft',
    description: 'Being prepared. Everything can still be changed.',
    badgeClassName: 'border-slate-200 bg-slate-100 text-slate-700',
    dotClassName: 'bg-slate-400',
  },
  CONFIRMED: {
    label: 'Confirmed',
    description: 'Ordered from the vendor. Items can be received; the lines can no longer be changed.',
    badgeClassName: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClassName: 'bg-sky-500',
  },
  RECEIVED: {
    label: 'Received',
    description: 'Every line has been received in full.',
    badgeClassName: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClassName: 'bg-emerald-500',
  },
  CANCELLED: {
    label: 'Cancelled',
    description: 'Cancelled before anything was received.',
    badgeClassName: 'border-rose-200 bg-rose-50 text-rose-800',
    dotClassName: 'bg-rose-500',
  },
}

export interface PurchaseSortOption {
  value: string
  label: string
  sortBy: PurchaseSortField
  sortOrder: 'asc' | 'desc'
}

/** The sorts GET /api/purchases accepts (sortBy × sortOrder). */
export const PURCHASE_SORT_OPTIONS: readonly PurchaseSortOption[] = [
  { value: 'purchaseDate:desc', label: 'Purchase date, newest first', sortBy: 'purchaseDate', sortOrder: 'desc' },
  { value: 'purchaseDate:asc', label: 'Purchase date, oldest first', sortBy: 'purchaseDate', sortOrder: 'asc' },
  { value: 'createdAt:desc', label: 'Recently created', sortBy: 'createdAt', sortOrder: 'desc' },
  { value: 'referenceNumber:asc', label: 'Reference, A–Z', sortBy: 'referenceNumber', sortOrder: 'asc' },
  { value: 'referenceNumber:desc', label: 'Reference, Z–A', sortBy: 'referenceNumber', sortOrder: 'desc' },
  { value: 'totalAmount:desc', label: 'Total, highest first', sortBy: 'totalAmount', sortOrder: 'desc' },
  { value: 'totalAmount:asc', label: 'Total, lowest first', sortBy: 'totalAmount', sortOrder: 'asc' },
  { value: 'status:asc', label: 'Status', sortBy: 'status', sortOrder: 'asc' },
]
