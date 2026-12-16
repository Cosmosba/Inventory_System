import { z } from 'zod'
import { buildChangedFields, toNullableText, toOptionalText } from '@/lib/forms/blankValueNormalization'
import type { CreateStockItemRequest, StockItem, UpdateStockItemRequest } from '../types/stock.types'

/**
 * Stock item form, mirroring createStockItemSchema and updateStockItemSchema
 * in server/src/controllers/stockController.ts.
 *
 * - The SKU is entered on creation only; the backend stores it upper-case
 *   and does not accept a change afterwards.
 * - There is no quantity field in either request. The optional opening
 *   balance is not part of the item: after the item is created it is
 *   recorded as a positive stock adjustment (POST /api/stock/:id/adjust),
 *   the backend's operation for opening and corrected balances.
 */
export const STOCK_ITEM_FIELD_LIMITS = {
  name: 255,
  sku: 100,
  unit: 50,
  notes: 2000,
} as const

/** Quantities are PostgreSQL INTEGER columns. */
export const MAX_STOCK_QUANTITY = 2_147_483_647
const WHOLE_NUMBER = /^\d+$/
export const DEFAULT_STOCK_UNIT = 'piece'

const maxLengthMessage = (limit: number) => `Use at most ${limit} characters.`

/** A whole number entered as text, so the input can be empty; '' is allowed when `optional`. */
export function wholeNumberText(options: { optional: boolean; requiredMessage?: string }) {
  return z
    .string()
    .trim()
    .refine((value) => (options.optional ? true : value !== ''), options.requiredMessage ?? 'Enter a quantity.')
    .refine((value) => value === '' || WHOLE_NUMBER.test(value), 'Enter a whole number, such as 0 or 25.')
    .refine((value) => !WHOLE_NUMBER.test(value) || Number(value) <= MAX_STOCK_QUANTITY, 'The number is too large.')
}

const baseStockItemFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter the item name.')
    .max(STOCK_ITEM_FIELD_LIMITS.name, maxLengthMessage(STOCK_ITEM_FIELD_LIMITS.name)),
  /** Shown on creation only. */
  sku: z.string().trim().max(STOCK_ITEM_FIELD_LIMITS.sku, maxLengthMessage(STOCK_ITEM_FIELD_LIMITS.sku)),
  /** Internal id of a non-serialized category; '' for none. */
  categoryId: z.string(),
  unit: z
    .string()
    .trim()
    .min(1, 'Enter the unit, such as piece, box or metre.')
    .max(STOCK_ITEM_FIELD_LIMITS.unit, maxLengthMessage(STOCK_ITEM_FIELD_LIMITS.unit)),
  minimumQuantity: wholeNumberText({ optional: false, requiredMessage: 'Enter the minimum quantity (0 for none).' }),
  notes: z.string().trim().max(STOCK_ITEM_FIELD_LIMITS.notes, maxLengthMessage(STOCK_ITEM_FIELD_LIMITS.notes)),
  /** Creation only; '' or 0 records no opening balance. */
  openingQuantity: wholeNumberText({ optional: true }),
})

export type StockItemFormValues = z.infer<typeof baseStockItemFormSchema>

/** Creation additionally requires the SKU. */
export function createStockItemFormSchema(mode: 'create' | 'edit') {
  if (mode === 'edit') return baseStockItemFormSchema
  return baseStockItemFormSchema.extend({
    sku: z
      .string()
      .trim()
      .min(1, 'Enter the SKU (stock keeping unit code).')
      .max(STOCK_ITEM_FIELD_LIMITS.sku, maxLengthMessage(STOCK_ITEM_FIELD_LIMITS.sku)),
  })
}

/** Fields the backend may report validation errors for. */
export const STOCK_ITEM_FORM_FIELDS = ['name', 'sku', 'categoryId', 'unit', 'minimumQuantity', 'notes'] as const

export function getStockItemFormDefaults(item?: StockItem): StockItemFormValues {
  return {
    name: item?.name ?? '',
    sku: item?.sku ?? '',
    categoryId: item?.categoryId ?? '',
    unit: item?.unit ?? DEFAULT_STOCK_UNIT,
    minimumQuantity: String(item?.minimumQuantity ?? 0),
    notes: item?.notes ?? '',
    openingQuantity: '',
  }
}

export function toCreateStockItemRequest(values: StockItemFormValues): CreateStockItemRequest {
  const categoryId = toOptionalText(values.categoryId)
  const notes = toOptionalText(values.notes)
  return {
    name: values.name.trim(),
    sku: values.sku.trim().toUpperCase(),
    ...(categoryId ? { categoryId } : {}),
    unit: values.unit.trim(),
    minimumQuantity: Number(values.minimumQuantity),
    ...(notes ? { notes } : {}),
  }
}

/** The opening balance to record after creation; 0 when none was entered. */
export function getOpeningQuantity(values: StockItemFormValues): number {
  const value = values.openingQuantity.trim()
  return value === '' ? 0 : Number(value)
}

/** Only the changed fields; never a quantity or the SKU. */
export function toUpdateStockItemRequest(item: StockItem, values: StockItemFormValues): UpdateStockItemRequest {
  const current = {
    name: item.name,
    categoryId: item.categoryId,
    unit: item.unit,
    minimumQuantity: item.minimumQuantity,
    notes: item.notes,
  }
  const next = {
    name: values.name.trim(),
    categoryId: toNullableText(values.categoryId),
    unit: values.unit.trim(),
    minimumQuantity: Number(values.minimumQuantity),
    notes: toNullableText(values.notes),
  }
  return buildChangedFields(current, next) as UpdateStockItemRequest
}
