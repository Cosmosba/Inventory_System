import type { StatusBadgeTone } from '@/components/data-display/StatusBadge'
import type { AssetCondition, AssetStatus } from '../types/asset.types'

type Presentation = StatusBadgeTone & { label: string; description: string }

/** Human-readable labels and badge colours for the backend's AssetStatus values. */
export const ASSET_STATUS_PRESENTATION: Record<AssetStatus, Presentation> = {
  AVAILABLE: {
    label: 'Available',
    description: 'In stock and ready to be assigned.',
    badgeClassName: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClassName: 'bg-emerald-500',
  },
  ASSIGNED: {
    label: 'Assigned',
    description: 'Issued to an employee.',
    badgeClassName: 'border-sky-200 bg-sky-50 text-sky-800',
    dotClassName: 'bg-sky-500',
  },
  UNDER_MAINTENANCE: {
    label: 'Under maintenance',
    description: 'Being repaired or serviced.',
    badgeClassName: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClassName: 'bg-amber-500',
  },
  RETIRED: {
    label: 'Retired',
    description: 'Withdrawn from use; it can still be disposed of.',
    badgeClassName: 'border-slate-200 bg-slate-100 text-slate-700',
    dotClassName: 'bg-slate-400',
  },
  DISPOSED: {
    label: 'Disposed',
    description: 'Permanently removed from the inventory.',
    badgeClassName: 'border-rose-200 bg-rose-50 text-rose-800',
    dotClassName: 'bg-rose-500',
  },
}

/**
 * Human-readable labels for the backend's AssetCondition values. Condition
 * badges use a white background, unlike status badges, so the two read as
 * different kinds of information.
 */
export const ASSET_CONDITION_PRESENTATION: Record<AssetCondition, Presentation> = {
  NEW: {
    label: 'New',
    description: 'Unused.',
    badgeClassName: 'border-border bg-background text-foreground',
    dotClassName: 'bg-teal-500',
  },
  GOOD: {
    label: 'Good',
    description: 'Fully working, normal wear.',
    badgeClassName: 'border-border bg-background text-foreground',
    dotClassName: 'bg-emerald-500',
  },
  FAIR: {
    label: 'Fair',
    description: 'Working, with visible wear or minor faults.',
    badgeClassName: 'border-border bg-background text-foreground',
    dotClassName: 'bg-amber-400',
  },
  POOR: {
    label: 'Poor',
    description: 'Heavily worn or unreliable.',
    badgeClassName: 'border-border bg-background text-foreground',
    dotClassName: 'bg-orange-500',
  },
  DAMAGED: {
    label: 'Damaged',
    description: 'Not usable without repair.',
    badgeClassName: 'border-border bg-background text-foreground',
    dotClassName: 'bg-red-500',
  },
}

export function getAssetStatusLabel(status: AssetStatus): string {
  return ASSET_STATUS_PRESENTATION[status].label
}

export function getAssetConditionLabel(condition: AssetCondition): string {
  return ASSET_CONDITION_PRESENTATION[condition].label
}
