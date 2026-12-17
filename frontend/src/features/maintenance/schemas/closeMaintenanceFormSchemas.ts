import { z } from 'zod'
import { ASSET_CONDITIONS } from '@/features/assets'
import { buildChangedFields, toNullableText } from '@/lib/forms/blankValueNormalization'
import { parseRepairCost } from '../formatting/maintenancePresentation'
import type { CancelMaintenanceRequest, MaintenanceRecord, ResolveMaintenanceRequest } from '../types/maintenance.types'
import { MAINTENANCE_FIELD_LIMITS, optionalText, repairCostText, toRepairCost, toRepairCostText } from './maintenanceFieldRules'

/**
 * Resolving and cancelling (resolveSchema and cancelSchema in
 * maintenanceController.ts). A field the backend receives replaces the stored
 * value, so the forms start from the record's current values and send only
 * what the user changed: existing notes are never overwritten by accident.
 */

export const resolveMaintenanceFormSchema = z.object({
  /** The asset's condition after the repair; the asset takes it when the record is resolved. */
  resolvedCondition: z.enum(ASSET_CONDITIONS),
  repairDescription: optionalText(MAINTENANCE_FIELD_LIMITS.repairDescription),
  repairCost: repairCostText,
  notes: optionalText(MAINTENANCE_FIELD_LIMITS.notes),
})

export type ResolveMaintenanceFormValues = z.infer<typeof resolveMaintenanceFormSchema>

export const RESOLVE_MAINTENANCE_FORM_FIELDS = ['resolvedCondition', 'repairDescription', 'repairCost', 'notes'] as const

export function getResolveMaintenanceFormDefaults(record: MaintenanceRecord): ResolveMaintenanceFormValues {
  return {
    resolvedCondition: record.asset.condition,
    repairDescription: record.repairDescription ?? '',
    repairCost: toRepairCostText(parseRepairCost(record.repairCost)),
    notes: record.notes ?? '',
  }
}

function toResolveFields(values: ResolveMaintenanceFormValues) {
  return {
    repairDescription: toNullableText(values.repairDescription),
    repairCost: toRepairCost(values.repairCost),
    notes: toNullableText(values.notes),
  }
}

/** The condition is always sent (so the result is explicit); the other fields only when changed. */
export function toResolveMaintenanceRequest(
  record: MaintenanceRecord,
  values: ResolveMaintenanceFormValues,
): ResolveMaintenanceRequest {
  return {
    resolvedCondition: values.resolvedCondition,
    ...buildChangedFields(toResolveFields(getResolveMaintenanceFormDefaults(record)), toResolveFields(values)),
  }
}

export const cancelMaintenanceFormSchema = z.object({
  notes: optionalText(MAINTENANCE_FIELD_LIMITS.notes),
})

export type CancelMaintenanceFormValues = z.infer<typeof cancelMaintenanceFormSchema>

export const CANCEL_MAINTENANCE_FORM_FIELDS = ['notes'] as const

export function getCancelMaintenanceFormDefaults(record: MaintenanceRecord): CancelMaintenanceFormValues {
  return { notes: record.notes ?? '' }
}

/** Notes are sent only when changed; an empty body keeps the record's notes. */
export function toCancelMaintenanceRequest(
  record: MaintenanceRecord,
  values: CancelMaintenanceFormValues,
): CancelMaintenanceRequest {
  const next = toNullableText(values.notes)
  return next === (record.notes?.trim() || null) ? {} : { notes: next }
}
