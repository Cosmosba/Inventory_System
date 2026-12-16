import { z } from 'zod'
import { toOptionalText } from '@/lib/forms/blankValueNormalization'
import { isRealCalendarDate } from '@/lib/forms/calendarDateValidation'
import type { AssignAssetRequest } from '../types/assignment.types'

/**
 * Assignment form, mirroring assignSchema in
 * server/src/controllers/assignmentController.ts. The recipient is always an
 * employee; the backend records the employee's current department itself.
 */
export const ASSIGNMENT_NOTES_MAX_LENGTH = 2000

export const assignAssetFormSchema = z.object({
  assetId: z.string().min(1, 'Select the asset to assign.'),
  employeeId: z.string().min(1, 'Select the employee who receives the asset.'),
  /** Internal location id; '' for none. */
  locationId: z.string(),
  expectedReturnDate: z
    .string()
    .trim()
    .refine((value) => value === '' || isRealCalendarDate(value), 'Enter a valid date.'),
  notes: z
    .string()
    .trim()
    .max(ASSIGNMENT_NOTES_MAX_LENGTH, `Use at most ${ASSIGNMENT_NOTES_MAX_LENGTH} characters.`),
})

export type AssignAssetFormValues = z.infer<typeof assignAssetFormSchema>

/** Fields the backend may report validation errors for. */
export const ASSIGN_ASSET_FORM_FIELDS = ['assetId', 'employeeId', 'locationId', 'expectedReturnDate', 'notes'] as const

export function getAssignAssetFormDefaults(assetId = ''): AssignAssetFormValues {
  return { assetId, employeeId: '', locationId: '', expectedReturnDate: '', notes: '' }
}

/** Optional fields left empty are omitted (the backend would store '' notes as an empty string). */
export function toAssignAssetRequest(values: AssignAssetFormValues): AssignAssetRequest {
  const expectedReturnDate = toOptionalText(values.expectedReturnDate)
  const notes = toOptionalText(values.notes)
  return {
    assetId: values.assetId,
    employeeId: values.employeeId,
    ...(values.locationId ? { locationId: values.locationId } : {}),
    ...(expectedReturnDate ? { expectedReturnDate } : {}),
    ...(notes ? { notes } : {}),
  }
}
