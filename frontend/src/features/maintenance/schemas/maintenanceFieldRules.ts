import { z } from 'zod'

/**
 * Field limits of server/src/controllers/maintenanceController.ts, and the
 * repair cost column (DECIMAL(10,2): at most 8 digits before the decimal
 * point and 2 after, never negative).
 */
export const MAINTENANCE_FIELD_LIMITS = {
  problemDescription: 5000,
  repairDescription: 5000,
  technician: 150,
  notes: 2000,
} as const

export const MAX_REPAIR_COST = 99_999_999.99
const COST_PATTERN = /^\d+(\.\d{1,2})?$/

export const maxLengthMessage = (limit: number) => `Use at most ${limit} characters.`

export const optionalText = (limit: number) => z.string().trim().max(limit, maxLengthMessage(limit))

/** A repair cost held as text so the input can be empty. */
export const repairCostText = z
  .string()
  .trim()
  .refine((value) => value === '' || COST_PATTERN.test(value), 'Enter an amount such as 120 or 120.50, without a currency symbol.')
  .refine((value) => !COST_PATTERN.test(value) || Number(value) <= MAX_REPAIR_COST, 'The amount is too large.')

/** Form text of a repair cost as a request value: null when blank. */
export function toRepairCost(value: string): number | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : Number(trimmed)
}

/** A stored repair cost as form text. */
export function toRepairCostText(value: number | null): string {
  return value === null ? '' : value.toFixed(2)
}
