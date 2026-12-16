import { z } from 'zod'
import { ASSET_CONDITIONS, type AssetCondition } from '@/features/assets'
import { toOptionalText } from '@/lib/forms/blankValueNormalization'
import type { ReturnAssetRequest } from '../types/assignment.types'

/**
 * Return form, mirroring returnSchema in
 * server/src/controllers/assignmentController.ts: the condition on return
 * (required; it becomes the asset's condition) and optional notes. The
 * return date and time are recorded by the backend when the return is saved.
 */
export const RETURN_NOTES_MAX_LENGTH = 2000

export const returnAssetFormSchema = z.object({
  returnCondition: z.enum(ASSET_CONDITIONS, { error: 'Select the condition the asset is returned in.' }),
  returnNotes: z
    .string()
    .trim()
    .max(RETURN_NOTES_MAX_LENGTH, `Use at most ${RETURN_NOTES_MAX_LENGTH} characters.`),
})

export type ReturnAssetFormValues = z.infer<typeof returnAssetFormSchema>

export const RETURN_ASSET_FORM_FIELDS = ['returnCondition', 'returnNotes'] as const

/** Starts from the asset's recorded condition, which the user confirms or changes. */
export function getReturnAssetFormDefaults(currentCondition: AssetCondition): ReturnAssetFormValues {
  return { returnCondition: currentCondition, returnNotes: '' }
}

export function toReturnAssetRequest(values: ReturnAssetFormValues): ReturnAssetRequest {
  const returnNotes = toOptionalText(values.returnNotes)
  return { returnCondition: values.returnCondition, ...(returnNotes ? { returnNotes } : {}) }
}
