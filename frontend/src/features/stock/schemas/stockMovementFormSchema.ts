import { z } from 'zod'
import { toOptionalText } from '@/lib/forms/blankValueNormalization'
import type { StockMovementRequest } from '../hooks/useStockMutations'
import { getQuantityChange, wouldGoBelowZero } from '../rules/stockRules'
import type { StockMovementKind } from '../types/stock.types'
import { MAX_STOCK_QUANTITY } from './stockItemFormSchema'

/**
 * Form of the four movement operations, mirroring issueSchema, returnSchema,
 * adjustSchema and disposeSchema in server/src/controllers/stockController.ts:
 * - issue and return: a positive quantity, optionally the employee and/or
 *   department, a reference and notes;
 * - adjust: a signed, non-zero quantity (entered here as a direction and a
 *   positive amount), a reference and notes;
 * - dispose: a positive quantity, a reference and notes.
 *
 * The backend rejects an issue, disposal or decrease larger than the balance
 * (409, "Insufficient stock…"). The same check runs here against the balance
 * on screen, so the user is told before submitting; the backend's answer
 * still decides, since the balance may have changed meanwhile.
 */
export const MOVEMENT_FIELD_LIMITS = { reference: 255, notes: 2000 } as const

const WHOLE_NUMBER = /^\d+$/

export function createStockMovementFormSchema(kind: StockMovementKind, currentQuantity: number, unit: string) {
  return z
    .object({
      direction: z.enum(['increase', 'decrease']),
      quantity: z
        .string()
        .trim()
        .min(1, 'Enter a quantity.')
        .refine((value) => WHOLE_NUMBER.test(value) && Number(value) >= 1, 'Enter a whole number of at least 1.')
        .refine((value) => !WHOLE_NUMBER.test(value) || Number(value) <= MAX_STOCK_QUANTITY, 'The number is too large.'),
      employeeId: z.string(),
      departmentId: z.string(),
      reference: z.string().trim().max(MOVEMENT_FIELD_LIMITS.reference, `Use at most ${MOVEMENT_FIELD_LIMITS.reference} characters.`),
      notes: z.string().trim().max(MOVEMENT_FIELD_LIMITS.notes, `Use at most ${MOVEMENT_FIELD_LIMITS.notes} characters.`),
    })
    .superRefine((values, context) => {
      if (!WHOLE_NUMBER.test(values.quantity)) return
      const change = getQuantityChange(kind, Number(values.quantity), values.direction)
      if (wouldGoBelowZero(currentQuantity, change)) {
        context.addIssue({
          code: 'custom',
          path: ['quantity'],
          message: `Only ${currentQuantity} ${unit} in stock. The balance cannot go below zero.`,
        })
      }
    })
}

export type StockMovementFormValues = z.infer<ReturnType<typeof createStockMovementFormSchema>>

export const STOCK_MOVEMENT_FORM_FIELDS = ['quantity', 'reference', 'notes'] as const

export function getStockMovementFormDefaults(options: { reference?: string } = {}): StockMovementFormValues {
  return {
    direction: 'increase',
    quantity: '',
    employeeId: '',
    departmentId: '',
    reference: options.reference ?? '',
    notes: '',
  }
}

/** The request for the movement's own endpoint. Blank optional fields are left out. */
export function toStockMovementRequest(kind: StockMovementKind, values: StockMovementFormValues): StockMovementRequest {
  const quantity = Number(values.quantity)
  const reference = toOptionalText(values.reference)
  const notes = toOptionalText(values.notes)
  const text = { ...(reference ? { reference } : {}), ...(notes ? { notes } : {}) }
  switch (kind) {
    case 'issue':
    case 'return': {
      const issuedToEmployeeId = toOptionalText(values.employeeId)
      const issuedToDepartmentId = toOptionalText(values.departmentId)
      return {
        kind,
        body: {
          quantity,
          ...(issuedToEmployeeId ? { issuedToEmployeeId } : {}),
          ...(issuedToDepartmentId ? { issuedToDepartmentId } : {}),
          ...text,
        },
      }
    }
    case 'adjust':
      return { kind, body: { quantity: values.direction === 'increase' ? quantity : -quantity, ...text } }
    case 'dispose':
      return { kind, body: { quantity, ...text } }
  }
}
