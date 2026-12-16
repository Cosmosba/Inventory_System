import { z } from 'zod'
import { buildChangedFields, toNullableText, toOptionalText } from '@/lib/forms/blankValueNormalization'
import { isRealCalendarDate } from '@/lib/forms/calendarDateValidation'
import { getTodayAsIsoDate } from '@/lib/formatting/dateFormatting'
import { getLineKind, type PurchaseLineKind } from '../rules/purchaseRules'
import type {
  CreatePurchaseRequest,
  Purchase,
  PurchaseItem,
  PurchaseItemRequest,
  UpdatePurchaseRequest,
} from '../types/purchase.types'

/**
 * Purchase form, mirroring createPurchaseSchema, updatePurchaseSchema and
 * purchaseItemSchema in server/src/controllers/purchaseController.ts.
 *
 * Each line is either an asset line (an asset category: receiving registers
 * one asset per unit, named after the line's description) or a stock line
 * (a stock item: receiving adds the units to its balance). The backend
 * computes the line totals and the purchase total; the totals shown in the
 * form are a preview.
 */
export const PURCHASE_FIELD_LIMITS = {
  referenceNumber: 100,
  documentReference: 255,
  notes: 2000,
  description: 255,
} as const

/** unitCost, totalCost and totalAmount are DECIMAL(12,2) columns. */
export const MAX_PURCHASE_AMOUNT = 9_999_999_999.99
const MAX_LINE_QUANTITY = 2_147_483_647
const COST_PATTERN = /^\d+(\.\d{1,2})?$/
const WHOLE_NUMBER = /^\d+$/

const maxLengthMessage = (limit: number) => `Use at most ${limit} characters.`

const purchaseLineSchema = z
  .object({
    kind: z.enum(['asset', 'stock']),
    assetCategoryId: z.string(),
    stockItemId: z.string(),
    description: z
      .string()
      .trim()
      .min(1, 'Enter a description.')
      .max(PURCHASE_FIELD_LIMITS.description, maxLengthMessage(PURCHASE_FIELD_LIMITS.description)),
    quantity: z
      .string()
      .trim()
      .refine((value) => WHOLE_NUMBER.test(value) && Number(value) >= 1, 'Enter a whole number of at least 1.')
      .refine((value) => !WHOLE_NUMBER.test(value) || Number(value) <= MAX_LINE_QUANTITY, 'The number is too large.'),
    unitCost: z
      .string()
      .trim()
      .refine((value) => COST_PATTERN.test(value), 'Enter an amount such as 25 or 24.99, without a currency symbol.')
      .refine((value) => !COST_PATTERN.test(value) || Number(value) <= MAX_PURCHASE_AMOUNT, 'The amount is too large.'),
  })
  .superRefine((line, context) => {
    if (line.kind === 'asset' && line.assetCategoryId === '') {
      context.addIssue({ code: 'custom', path: ['assetCategoryId'], message: 'Select the asset category.' })
    }
    if (line.kind === 'stock' && line.stockItemId === '') {
      context.addIssue({ code: 'custom', path: ['stockItemId'], message: 'Select the stock item.' })
    }
  })

export type PurchaseLineFormValues = z.infer<typeof purchaseLineSchema>

export const purchaseFormSchema = z
  .object({
    referenceNumber: z
      .string()
      .trim()
      .min(1, 'Enter the purchase order reference.')
      .max(PURCHASE_FIELD_LIMITS.referenceNumber, maxLengthMessage(PURCHASE_FIELD_LIMITS.referenceNumber)),
    vendorId: z.string().min(1, 'Select the vendor.'),
    purchaseDate: z.string().trim().refine(isRealCalendarDate, 'Enter a valid date.'),
    documentReference: z
      .string()
      .trim()
      .max(PURCHASE_FIELD_LIMITS.documentReference, maxLengthMessage(PURCHASE_FIELD_LIMITS.documentReference)),
    notes: z.string().trim().max(PURCHASE_FIELD_LIMITS.notes, maxLengthMessage(PURCHASE_FIELD_LIMITS.notes)),
    items: z.array(purchaseLineSchema).min(1, 'Add at least one line.'),
  })
  .superRefine((values, context) => {
    for (const [index, line] of values.items.entries()) {
      const total = getLineTotal(line)
      if (total !== null && total > MAX_PURCHASE_AMOUNT) {
        context.addIssue({ code: 'custom', path: ['items', index, 'unitCost'], message: 'The line total is too large.' })
      }
    }
    const total = getPurchaseTotal(values.items)
    if (total > MAX_PURCHASE_AMOUNT) {
      context.addIssue({ code: 'custom', path: ['items'], message: 'The purchase total is too large.' })
    }
  })

export type PurchaseFormValues = z.infer<typeof purchaseFormSchema>

/** Fields the backend may report validation errors for. */
export const PURCHASE_FORM_FIELDS = ['referenceNumber', 'vendorId', 'purchaseDate', 'documentReference', 'notes', 'items'] as const

/** Quantity × unit cost in cents, so the preview has no floating-point drift; null while incomplete. */
export function getLineTotal(line: Pick<PurchaseLineFormValues, 'quantity' | 'unitCost'>): number | null {
  const quantity = line.quantity.trim()
  const cost = line.unitCost.trim()
  if (!WHOLE_NUMBER.test(quantity) || !COST_PATTERN.test(cost)) return null
  return (Number(quantity) * Math.round(Number(cost) * 100)) / 100
}

export function getPurchaseTotal(lines: readonly Pick<PurchaseLineFormValues, 'quantity' | 'unitCost'>[]): number {
  const cents = lines.reduce((sum, line) => {
    const total = getLineTotal(line)
    return total === null ? sum : sum + Math.round(total * 100)
  }, 0)
  return cents / 100
}

export function getEmptyPurchaseLine(kind: PurchaseLineKind): PurchaseLineFormValues {
  return { kind, assetCategoryId: '', stockItemId: '', description: '', quantity: '1', unitCost: '' }
}

/** A decimal string from the backend as form text ("25.00" → "25", "24.50" → "24.5"). */
function toCostText(value: string): string {
  const amount = Number(value)
  return Number.isFinite(amount) ? String(amount) : value
}

function toLineFormValues(item: PurchaseItem): PurchaseLineFormValues {
  return {
    kind: getLineKind(item),
    assetCategoryId: item.assetCategoryId ?? '',
    stockItemId: item.stockItemId ?? '',
    description: item.description,
    quantity: String(item.quantity),
    unitCost: toCostText(item.unitCost),
  }
}

export function getPurchaseFormDefaults(purchase?: Purchase, defaultLineKind: PurchaseLineKind = 'asset'): PurchaseFormValues {
  return {
    referenceNumber: purchase?.referenceNumber ?? '',
    vendorId: purchase?.vendorId ?? '',
    purchaseDate: purchase ? purchase.purchaseDate.slice(0, 10) : getTodayAsIsoDate(),
    documentReference: purchase?.documentReference ?? '',
    notes: purchase?.notes ?? '',
    items: purchase ? purchase.purchaseItems.map(toLineFormValues) : [getEmptyPurchaseLine(defaultLineKind)],
  }
}

function toLineRequest(line: PurchaseLineFormValues): PurchaseItemRequest {
  return {
    description: line.description.trim(),
    ...(line.kind === 'asset' ? { assetCategoryId: line.assetCategoryId } : { stockItemId: line.stockItemId }),
    quantity: Number(line.quantity),
    unitCost: Number(line.unitCost),
  }
}

export function toCreatePurchaseRequest(values: PurchaseFormValues): CreatePurchaseRequest {
  const documentReference = toOptionalText(values.documentReference)
  const notes = toOptionalText(values.notes)
  return {
    referenceNumber: values.referenceNumber.trim(),
    vendorId: values.vendorId,
    purchaseDate: values.purchaseDate.trim(),
    ...(documentReference ? { documentReference } : {}),
    ...(notes ? { notes } : {}),
    items: values.items.map(toLineRequest),
  }
}

function sameLines(current: readonly PurchaseItem[], next: readonly PurchaseItemRequest[]): boolean {
  if (current.length !== next.length) return false
  return current.every((item, index) => {
    const line = next[index]
    return (
      line !== undefined &&
      item.description === line.description &&
      (item.assetCategoryId ?? undefined) === line.assetCategoryId &&
      (item.stockItemId ?? undefined) === line.stockItemId &&
      item.quantity === line.quantity &&
      Number(item.unitCost) === line.unitCost
    )
  })
}

/**
 * Only the changed fields. A DRAFT may change everything; `items` is sent
 * only when a line changed, and then replaces all lines (the backend's
 * rule). A CONFIRMED purchase may change only the document reference and
 * notes; the other fields are not sent at all.
 */
export function toUpdatePurchaseRequest(purchase: Purchase, values: PurchaseFormValues): UpdatePurchaseRequest {
  const textChanges = buildChangedFields(
    { documentReference: purchase.documentReference, notes: purchase.notes },
    { documentReference: toNullableText(values.documentReference), notes: toNullableText(values.notes) },
  )
  if (purchase.status !== 'DRAFT') return textChanges

  const headerChanges = buildChangedFields(
    { referenceNumber: purchase.referenceNumber, vendorId: purchase.vendorId, purchaseDate: purchase.purchaseDate.slice(0, 10) },
    { referenceNumber: values.referenceNumber.trim(), vendorId: values.vendorId, purchaseDate: values.purchaseDate.trim() },
  )
  const items = values.items.map(toLineRequest)
  return {
    ...headerChanges,
    ...textChanges,
    ...(sameLines(purchase.purchaseItems, items) ? {} : { items }),
  }
}
