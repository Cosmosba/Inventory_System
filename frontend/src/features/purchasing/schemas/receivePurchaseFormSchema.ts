import { z } from 'zod'
import { toOptionalText } from '@/lib/forms/blankValueNormalization'
import { getLineKind, getOutstandingQuantity, type PurchaseLineKind } from '../rules/purchaseRules'
import type { PurchaseItem, ReceivePurchaseRequest } from '../types/purchase.types'

/**
 * Receiving form, mirroring receivePurchaseSchema in
 * server/src/controllers/purchaseController.ts and the checks of
 * receivePurchase in server/src/services/purchaseService.ts:
 * - only lines with a quantity are sent; at least one is required;
 * - a line's quantity is a whole number no larger than what is outstanding
 *   (the backend rejects over-receiving);
 * - asset lines may carry serial numbers, one per unit in order (at most
 *   200 characters each). Units without one are registered without a serial
 *   number. Serial numbers must be unique across all assets; duplicates
 *   within this receipt are caught here, duplicates of existing assets only
 *   by the backend.
 */
export const RECEIVE_FIELD_LIMITS = { documentReference: 255, notes: 2000, serialNumber: 200 } as const

const WHOLE_NUMBER = /^\d+$/

const receiveLineSchema = z.object({
  purchaseItemId: z.string(),
  kind: z.enum(['asset', 'stock']),
  outstanding: z.number(),
  /** '' or '0' when the line is not received now. */
  quantity: z.string().trim(),
  /** Asset lines: one serial number per line of text. */
  serialNumbers: z.string(),
})

export type ReceiveLineFormValues = z.infer<typeof receiveLineSchema>

/** The serial numbers entered for a line: trimmed, blanks dropped. */
export function parseSerialNumbers(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((value) => value.trim())
    .filter((value) => value !== '')
}

export function getReceiveQuantity(line: Pick<ReceiveLineFormValues, 'quantity'>): number {
  const value = line.quantity.trim()
  return WHOLE_NUMBER.test(value) ? Number(value) : 0
}

export const receivePurchaseFormSchema = z
  .object({
    lines: z.array(receiveLineSchema),
    documentReference: z
      .string()
      .trim()
      .max(RECEIVE_FIELD_LIMITS.documentReference, `Use at most ${RECEIVE_FIELD_LIMITS.documentReference} characters.`),
    notes: z.string().trim().max(RECEIVE_FIELD_LIMITS.notes, `Use at most ${RECEIVE_FIELD_LIMITS.notes} characters.`),
  })
  .superRefine((values, context) => {
    const seenSerials = new Map<string, number>()
    let receiving = 0
    for (const [index, line] of values.lines.entries()) {
      const text = line.quantity.trim()
      if (text !== '' && !WHOLE_NUMBER.test(text)) {
        context.addIssue({ code: 'custom', path: ['lines', index, 'quantity'], message: 'Enter a whole number.' })
        continue
      }
      const quantity = getReceiveQuantity(line)
      if (quantity > line.outstanding) {
        context.addIssue({
          code: 'custom',
          path: ['lines', index, 'quantity'],
          message: `Only ${line.outstanding} outstanding on this line.`,
        })
      }
      if (quantity > 0) receiving += 1
      if (line.kind !== 'asset') continue
      const serials = parseSerialNumbers(line.serialNumbers)
      if (serials.length > 0 && serials.length > quantity) {
        context.addIssue({
          code: 'custom',
          path: ['lines', index, 'serialNumbers'],
          message: `${serials.length} serial numbers entered for ${quantity} ${quantity === 1 ? 'unit' : 'units'}. Enter at most one per unit received.`,
        })
      }
      const tooLong = serials.find((serial) => serial.length > RECEIVE_FIELD_LIMITS.serialNumber)
      if (tooLong) {
        context.addIssue({
          code: 'custom',
          path: ['lines', index, 'serialNumbers'],
          message: `Serial numbers can have at most ${RECEIVE_FIELD_LIMITS.serialNumber} characters.`,
        })
      }
      for (const serial of serials) {
        const key = serial.toLowerCase()
        if (seenSerials.has(key)) {
          context.addIssue({
            code: 'custom',
            path: ['lines', index, 'serialNumbers'],
            message: `The serial number ${serial} is entered more than once.`,
          })
          break
        }
        seenSerials.set(key, index)
      }
    }
    if (receiving === 0) {
      context.addIssue({ code: 'custom', path: ['lines'], message: 'Enter a quantity for at least one line.' })
    }
  })

export type ReceivePurchaseFormValues = z.infer<typeof receivePurchaseFormSchema>

export const RECEIVE_FORM_FIELDS = ['documentReference', 'notes', 'lines'] as const

/** One form line per purchase line that still has something outstanding, starting at 0. */
export function getReceiveFormDefaults(items: readonly PurchaseItem[]): ReceivePurchaseFormValues {
  return {
    lines: items
      .filter((item) => getOutstandingQuantity(item) > 0)
      .map((item) => ({
        purchaseItemId: item.id,
        kind: getLineKind(item) satisfies PurchaseLineKind,
        outstanding: getOutstandingQuantity(item),
        quantity: '',
        serialNumbers: '',
      })),
    documentReference: '',
    notes: '',
  }
}

/** Only the lines being received; serial numbers only for asset lines and only when entered. */
export function toReceivePurchaseRequest(values: ReceivePurchaseFormValues): ReceivePurchaseRequest {
  const documentReference = toOptionalText(values.documentReference)
  const notes = toOptionalText(values.notes)
  return {
    lines: values.lines
      .filter((line) => getReceiveQuantity(line) > 0)
      .map((line) => {
        const serialNumbers = line.kind === 'asset' ? parseSerialNumbers(line.serialNumbers) : []
        return {
          purchaseItemId: line.purchaseItemId,
          quantityReceived: getReceiveQuantity(line),
          ...(serialNumbers.length > 0 ? { serialNumbers } : {}),
        }
      }),
    ...(documentReference ? { documentReference } : {}),
    ...(notes ? { notes } : {}),
  }
}

export interface ReceiveSummary {
  lines: number
  units: number
  /** Assets the backend will register (one per unit on asset lines). */
  assets: number
  /** Units added to stock balances. */
  stockUnits: number
}

export function getReceiveSummary(values: Pick<ReceivePurchaseFormValues, 'lines'>): ReceiveSummary {
  const summary: ReceiveSummary = { lines: 0, units: 0, assets: 0, stockUnits: 0 }
  for (const line of values.lines) {
    const quantity = Math.min(getReceiveQuantity(line), line.outstanding)
    if (quantity <= 0) continue
    summary.lines += 1
    summary.units += quantity
    if (line.kind === 'asset') summary.assets += quantity
    else summary.stockUnits += quantity
  }
  return summary
}
