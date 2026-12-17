import { z } from 'zod'
import { toOptionalText } from '@/lib/forms/blankValueNormalization'
import { isRealCalendarDate } from '@/lib/forms/calendarDateValidation'
import { getTodayAsIsoDate } from '@/lib/formatting/dateFormatting'
import type { OpenMaintenanceRequest } from '../types/maintenance.types'
import { MAINTENANCE_FIELD_LIMITS, maxLengthMessage, optionalText } from './maintenanceFieldRules'

/**
 * The "report maintenance" form, mirroring createSchema in
 * server/src/controllers/maintenanceController.ts. The record always starts as
 * Reported; the repair details, cost and resolution are recorded later.
 *
 * The reported date may not be in the future. The backend does not check
 * this; the form does, because a problem cannot be reported before it occurs.
 */
export function createReportMaintenanceFormSchema(today: string = getTodayAsIsoDate()) {
  return z.object({
    assetId: z.string().min(1, 'Select the asset that needs maintenance.'),
    problemDescription: z
      .string()
      .trim()
      .min(1, 'Describe the problem.')
      .max(MAINTENANCE_FIELD_LIMITS.problemDescription, maxLengthMessage(MAINTENANCE_FIELD_LIMITS.problemDescription)),
    reportedDate: z
      .string()
      .trim()
      .min(1, 'Enter the date the problem was reported.')
      .refine((value) => value === '' || isRealCalendarDate(value), 'Enter a valid date.')
      .refine((value) => !isRealCalendarDate(value) || value <= today, 'The reported date cannot be in the future.'),
    technician: optionalText(MAINTENANCE_FIELD_LIMITS.technician),
    /** Internal user id; '' for nobody. */
    assignedToUserId: z.string(),
    notes: optionalText(MAINTENANCE_FIELD_LIMITS.notes),
  })
}

export type ReportMaintenanceFormValues = z.infer<ReturnType<typeof createReportMaintenanceFormSchema>>

/** Fields the backend may report validation errors for. */
export const REPORT_MAINTENANCE_FORM_FIELDS = [
  'assetId',
  'problemDescription',
  'reportedDate',
  'technician',
  'assignedToUserId',
  'notes',
] as const

export function getReportMaintenanceFormDefaults(assetId = '', today: string = getTodayAsIsoDate()): ReportMaintenanceFormValues {
  return { assetId, problemDescription: '', reportedDate: today, technician: '', assignedToUserId: '', notes: '' }
}

/** Optional fields left empty are omitted. */
export function toOpenMaintenanceRequest(values: ReportMaintenanceFormValues): OpenMaintenanceRequest {
  const technician = toOptionalText(values.technician)
  const notes = toOptionalText(values.notes)
  return {
    assetId: values.assetId,
    problemDescription: values.problemDescription.trim(),
    reportedDate: values.reportedDate.trim(),
    ...(technician ? { technician } : {}),
    ...(values.assignedToUserId ? { assignedToUserId: values.assignedToUserId } : {}),
    ...(notes ? { notes } : {}),
  }
}
