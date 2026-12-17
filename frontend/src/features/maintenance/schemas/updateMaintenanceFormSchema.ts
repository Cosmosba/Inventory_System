import { z } from 'zod'
import { buildChangedFields, toNullableText } from '@/lib/forms/blankValueNormalization'
import { parseRepairCost } from '../formatting/maintenancePresentation'
import type { MaintenanceRecord, UpdateMaintenanceRequest } from '../types/maintenance.types'
import { MAINTENANCE_FIELD_LIMITS, optionalText, repairCostText, toRepairCost, toRepairCostText } from './maintenanceFieldRules'

/**
 * Editing an open record (updateSchema in maintenanceController.ts): the
 * repair work, technician, responsible user, cost and notes. The problem
 * description, reported date and asset cannot be changed.
 */
export const updateMaintenanceFormSchema = z.object({
  repairDescription: optionalText(MAINTENANCE_FIELD_LIMITS.repairDescription),
  technician: optionalText(MAINTENANCE_FIELD_LIMITS.technician),
  /** Internal user id; '' for nobody. */
  assignedToUserId: z.string(),
  repairCost: repairCostText,
  notes: optionalText(MAINTENANCE_FIELD_LIMITS.notes),
})

export type UpdateMaintenanceFormValues = z.infer<typeof updateMaintenanceFormSchema>

export const UPDATE_MAINTENANCE_FORM_FIELDS = [
  'repairDescription',
  'technician',
  'assignedToUserId',
  'repairCost',
  'notes',
] as const

export function getUpdateMaintenanceFormDefaults(record: MaintenanceRecord): UpdateMaintenanceFormValues {
  return {
    repairDescription: record.repairDescription ?? '',
    technician: record.technician ?? '',
    assignedToUserId: record.assignedToUserId ?? '',
    repairCost: toRepairCostText(parseRepairCost(record.repairCost)),
    notes: record.notes ?? '',
  }
}

type EditableFields = Required<Omit<UpdateMaintenanceRequest, 'status'>>

function toEditableFields(values: UpdateMaintenanceFormValues): EditableFields {
  return {
    repairDescription: toNullableText(values.repairDescription),
    technician: toNullableText(values.technician),
    assignedToUserId: values.assignedToUserId || null,
    repairCost: toRepairCost(values.repairCost),
    notes: toNullableText(values.notes),
  }
}

/**
 * Only the fields that changed; cleared fields are sent as null. Without
 * `canAssignUser` the responsible user is never sent (the form does not show it).
 */
export function toUpdateMaintenanceRequest(
  record: MaintenanceRecord,
  values: UpdateMaintenanceFormValues,
  canAssignUser: boolean,
): UpdateMaintenanceRequest {
  const changes = buildChangedFields(toEditableFields(getUpdateMaintenanceFormDefaults(record)), toEditableFields(values))
  if (!canAssignUser) delete changes.assignedToUserId
  return changes
}
