import { formatPersonName } from '@/lib/formatting/personNameFormatting'
import type { Asset, AssetAssignee } from '../types/asset.types'

/**
 * The purchase cost as a number, from the backend's decimal (sent as a
 * string). null when absent or not a number.
 */
export function parsePurchaseCost(value: Asset['purchaseCost']): number | null {
  if (value === null || value === '') return null
  const cost = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(cost) ? cost : null
}

const costFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/**
 * The purchase cost with two decimals. The backend records no currency, so
 * none is shown.
 */
export function formatPurchaseCost(value: Asset['purchaseCost']): string | null {
  const cost = parsePurchaseCost(value)
  return cost === null ? null : costFormat.format(cost)
}

/** "Manufacturer Model", or whichever of the two is recorded. */
export function formatManufacturerAndModel(asset: Pick<Asset, 'manufacturer' | 'model'>): string {
  return [asset.manufacturer, asset.model].filter(Boolean).join(' ')
}

/** "First Last (No. 123)" — the number only when the employee has one. */
export function formatAssigneeName(assignee: AssetAssignee): string {
  const name = formatPersonName(assignee)
  return assignee.employeeNumber ? `${name} (No. ${assignee.employeeNumber})` : name
}

/** YYYY-MM-DD of a calendar date sent as midnight UTC, for date inputs. '' when absent. */
export function toDateInputValue(value: string | null): string {
  if (!value) return ''
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : ''
}

export type WarrantyState = 'active' | 'expired'

/** Whether the warranty runs to today or later, comparing calendar dates. */
export function getWarrantyState(warrantyExpiryDate: string | null, today: string): WarrantyState | null {
  const expiry = toDateInputValue(warrantyExpiryDate)
  if (!expiry) return null
  return expiry >= today ? 'active' : 'expired'
}
