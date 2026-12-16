import { z } from 'zod'
import { toOptionalText } from '@/lib/forms/blankValueNormalization'
import { isRealCalendarDate } from '@/lib/forms/calendarDateValidation'
import type { TransferEmployeeRequest } from '../types/employee.types'

/**
 * Department transfer, mirroring POST /api/employees/:id/transfer: a target
 * department other than the current one (the backend rejects the same
 * department with 409), an effective date as YYYY-MM-DD, and an optional
 * reason of up to 500 characters.
 */
export const TRANSFER_REASON_MAX_LENGTH = 500
export function createEmployeeTransferSchema(currentDepartmentId: string | null) {
  return z.object({
    toDepartmentId: z
      .string()
      .min(1, 'Choose the department the employee is moving to.')
      .refine((value) => value !== currentDepartmentId, 'The employee is already in this department.'),
    effectiveDate: z
      .string()
      .min(1, 'Enter the date the transfer takes effect.')
      .refine(isRealCalendarDate, 'Enter a valid date.'),
    reason: z.string().trim().max(TRANSFER_REASON_MAX_LENGTH, `Use at most ${TRANSFER_REASON_MAX_LENGTH} characters.`),
  })
}

export type EmployeeTransferFormValues = z.infer<ReturnType<typeof createEmployeeTransferSchema>>

export function toTransferEmployeeRequest(values: EmployeeTransferFormValues): TransferEmployeeRequest {
  const reason = toOptionalText(values.reason)
  return { toDepartmentId: values.toDepartmentId, effectiveDate: values.effectiveDate, ...(reason ? { reason } : {}) }
}
