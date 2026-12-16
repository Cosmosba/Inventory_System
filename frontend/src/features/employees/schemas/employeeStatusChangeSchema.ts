import { z } from 'zod'
import { toOptionalText } from '@/lib/forms/blankValueNormalization'
import { EMPLOYEE_STATUSES, type ChangeEmployeeStatusRequest, type EmployeeStatus } from '../types/employee.types'

/**
 * Status change, mirroring PATCH /api/employees/:id/status: any status other
 * than the current one (the backend rejects an unchanged status with 409), and
 * an optional reason of up to 500 characters.
 */
export const STATUS_CHANGE_REASON_MAX_LENGTH = 500

export function createEmployeeStatusChangeSchema(currentStatus: EmployeeStatus) {
  return z.object({
    status: z
      .string()
      .refine((value) => value !== '', 'Choose the new status.')
      .refine((value) => (EMPLOYEE_STATUSES as readonly string[]).includes(value), 'Choose a status from the list.')
      .refine((value) => value !== currentStatus, 'Choose a status different from the current one.'),
    reason: z
      .string()
      .trim()
      .max(STATUS_CHANGE_REASON_MAX_LENGTH, `Use at most ${STATUS_CHANGE_REASON_MAX_LENGTH} characters.`),
  })
}

export type EmployeeStatusChangeFormValues = z.infer<ReturnType<typeof createEmployeeStatusChangeSchema>>

export function toChangeEmployeeStatusRequest(values: EmployeeStatusChangeFormValues): ChangeEmployeeStatusRequest {
  const reason = toOptionalText(values.reason)
  return { status: values.status as EmployeeStatus, ...(reason ? { reason } : {}) }
}
