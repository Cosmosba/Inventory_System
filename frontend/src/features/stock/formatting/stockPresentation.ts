import type { StatusBadgeTone } from '@/components/data-display/StatusBadge'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { formatPersonName } from '@/lib/formatting/personNameFormatting'
import type { StockLevel } from '../rules/stockRules'
import type { StockMovement, StockMovementKind, StockMovementType } from '../types/stock.types'

type Presentation = StatusBadgeTone & { label: string; description: string }

export const STOCK_LEVEL_PRESENTATION: Record<StockLevel, Presentation> = {
  ok: {
    label: 'In stock',
    description: 'Above its minimum quantity, or no minimum is set.',
    badgeClassName: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClassName: 'bg-emerald-500',
  },
  low: {
    label: 'Low stock',
    description: 'At or below its minimum quantity.',
    badgeClassName: 'border-amber-200 bg-amber-50 text-amber-800',
    dotClassName: 'bg-amber-500',
  },
  out: {
    label: 'Out of stock',
    description: 'No units left.',
    badgeClassName: 'border-rose-200 bg-rose-50 text-rose-800',
    dotClassName: 'bg-rose-500',
  },
}

/** Labels of the backend's StockMovementType values. Movement badges use a white background, like condition badges. */
export const STOCK_MOVEMENT_TYPE_PRESENTATION: Record<StockMovementType, Presentation> = {
  PURCHASE: {
    label: 'Purchase receipt',
    description: 'Units received against a purchase order.',
    badgeClassName: 'border-border bg-background text-foreground',
    dotClassName: 'bg-sky-500',
  },
  ISSUE: {
    label: 'Issue',
    description: 'Units handed out to an employee or department.',
    badgeClassName: 'border-border bg-background text-foreground',
    dotClassName: 'bg-violet-500',
  },
  RETURN: {
    label: 'Return',
    description: 'Units brought back into stock.',
    badgeClassName: 'border-border bg-background text-foreground',
    dotClassName: 'bg-emerald-500',
  },
  ADJUSTMENT: {
    label: 'Adjustment',
    description: 'A correction of the balance, e.g. after a count or for an opening balance.',
    badgeClassName: 'border-border bg-background text-foreground',
    dotClassName: 'bg-amber-500',
  },
  DISPOSAL: {
    label: 'Disposal',
    description: 'Units written off as damaged, expired or lost.',
    badgeClassName: 'border-border bg-background text-foreground',
    dotClassName: 'bg-rose-500',
  },
}

export function getStockMovementTypeLabel(type: string): string {
  return STOCK_MOVEMENT_TYPE_PRESENTATION[type as StockMovementType]?.label ?? type
}

export const STOCK_MOVEMENT_KIND_LABELS: Record<StockMovementKind, { title: string; action: string; done: string }> = {
  issue: { title: 'Issue stock', action: 'Issue', done: 'Stock issued' },
  return: { title: 'Return stock', action: 'Record return', done: 'Return recorded' },
  adjust: { title: 'Adjust stock', action: 'Adjust', done: 'Stock adjusted' },
  dispose: { title: 'Dispose of stock', action: 'Dispose', done: 'Stock disposed of' },
}

/** A quantity with its unit, e.g. "12 box". */
export function formatQuantity(quantity: number, unit: string): string {
  return `${formatCount(quantity)} ${unit}`
}

/** A signed change, e.g. "+5" or "−3" (with a true minus sign). */
export function formatQuantityChange(change: number): string {
  if (change > 0) return `+${formatCount(change)}`
  if (change < 0) return `−${formatCount(Math.abs(change))}`
  return '0'
}

/** Who stock was issued to or returned from, if recorded. */
export function formatMovementCounterparty(movement: StockMovement): string | null {
  const parts: string[] = []
  if (movement.issuedToEmployee) {
    const employee = movement.issuedToEmployee
    const name = formatPersonName(employee)
    parts.push(employee.employeeNumber ? `${name} (${employee.employeeNumber})` : name)
  }
  if (movement.issuedToDepartment) parts.push(movement.issuedToDepartment.name)
  return parts.length > 0 ? parts.join(' · ') : null
}
