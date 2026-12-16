import { z } from 'zod'
import { buildChangedFields, toNullableText, toOptionalText } from '@/lib/forms/blankValueNormalization'
import { isRealCalendarDate } from '@/lib/forms/calendarDateValidation'
import { parsePurchaseCost, toDateInputValue } from '../formatting/assetValueFormatting'
import {
  ASSET_CONDITIONS,
  type Asset,
  type AssetCondition,
  type RegisterAssetRequest,
  type UpdateAssetRequest,
} from '../types/asset.types'

/**
 * Asset form, mirroring registerSchema and updateSchema in
 * server/src/controllers/assetController.ts.
 *
 * - There is no asset tag field: the backend generates the tag when the
 *   asset is registered, and it cannot be changed afterwards.
 * - The serial number is the manufacturer's number, entered separately from
 *   the name (which may hold a historical Computer Name such as
 *   "emP-LAP001"). A blank serial number is omitted on registration and sent
 *   as null when cleared: the backend would otherwise store '' and treat it
 *   as a duplicate of other blank serial numbers.
 * - The category is chosen on registration only (updates do not accept it).
 */
export const ASSET_FIELD_LIMITS = {
  name: 255,
  serialNumber: 200,
  manufacturer: 150,
  model: 150,
  notes: 2000,
} as const

/** purchaseCost is a DECIMAL(12,2) column: at most 10 digits before the decimal point and 2 after. */
export const MAX_PURCHASE_COST = 9_999_999_999.99
const COST_PATTERN = /^\d+(\.\d{1,2})?$/

const maxLengthMessage = (limit: number) => `Use at most ${limit} characters.`

const optionalText = (limit: number) => z.string().trim().max(limit, maxLengthMessage(limit))

const optionalCalendarDate = z
  .string()
  .trim()
  .refine((value) => value === '' || isRealCalendarDate(value), 'Enter a valid date.')

const baseAssetFormSchema = z.object({
  name: z.string().trim().min(1, 'Enter the asset name.').max(ASSET_FIELD_LIMITS.name, maxLengthMessage(ASSET_FIELD_LIMITS.name)),
  /** Internal category id. Required on registration; not editable afterwards. */
  categoryId: z.string(),
  serialNumber: optionalText(ASSET_FIELD_LIMITS.serialNumber),
  manufacturer: optionalText(ASSET_FIELD_LIMITS.manufacturer),
  model: optionalText(ASSET_FIELD_LIMITS.model),
  purchaseDate: optionalCalendarDate,
  /** Held as text so the input can be empty. */
  purchaseCost: z
    .string()
    .trim()
    .refine((value) => value === '' || COST_PATTERN.test(value), 'Enter an amount such as 1250 or 1250.50, without a currency symbol.')
    .refine(
      (value) => !COST_PATTERN.test(value) || Number(value) <= MAX_PURCHASE_COST,
      'The amount is too large.',
    ),
  warrantyExpiryDate: optionalCalendarDate,
  condition: z.enum(ASSET_CONDITIONS),
  /** Internal location id; '' for none. */
  currentLocationId: z.string(),
  /** Internal department id; '' for none. */
  currentDepartmentId: z.string(),
  notes: optionalText(ASSET_FIELD_LIMITS.notes),
})

export type AssetFormValues = z.infer<typeof baseAssetFormSchema>

/** Registration additionally requires a category; editing keeps the asset's category. */
export function createAssetFormSchema(mode: 'register' | 'edit') {
  if (mode === 'edit') return baseAssetFormSchema
  return baseAssetFormSchema.extend({
    categoryId: z.string().min(1, 'Select the asset category.'),
  })
}

/** Fields the backend may report validation errors for. */
export const ASSET_FORM_FIELDS = [
  'name',
  'categoryId',
  'serialNumber',
  'manufacturer',
  'model',
  'purchaseDate',
  'purchaseCost',
  'warrantyExpiryDate',
  'condition',
  'currentLocationId',
  'currentDepartmentId',
  'notes',
] as const

/** New assets start in the condition the backend defaults to. */
const DEFAULT_CONDITION: AssetCondition = 'NEW'

export function getAssetFormDefaults(asset?: Asset): AssetFormValues {
  const cost = asset ? parsePurchaseCost(asset.purchaseCost) : null
  return {
    name: asset?.name ?? '',
    categoryId: asset?.categoryId ?? '',
    serialNumber: asset?.serialNumber ?? '',
    manufacturer: asset?.manufacturer ?? '',
    model: asset?.model ?? '',
    purchaseDate: toDateInputValue(asset?.purchaseDate ?? null),
    purchaseCost: cost === null ? '' : String(cost),
    warrantyExpiryDate: toDateInputValue(asset?.warrantyExpiryDate ?? null),
    condition: asset?.condition ?? DEFAULT_CONDITION,
    currentLocationId: asset?.currentLocationId ?? '',
    currentDepartmentId: asset?.currentDepartmentId ?? '',
    notes: asset?.notes ?? '',
  }
}

function toCost(value: string): number | null {
  const trimmed = value.trim()
  return trimmed === '' ? null : Number(trimmed)
}

/** Registration body: optional fields left empty are omitted. There is never an asset tag. */
export function toRegisterAssetRequest(values: AssetFormValues): RegisterAssetRequest {
  const serialNumber = toOptionalText(values.serialNumber)
  const manufacturer = toOptionalText(values.manufacturer)
  const model = toOptionalText(values.model)
  const purchaseDate = toOptionalText(values.purchaseDate)
  const purchaseCost = toCost(values.purchaseCost)
  const warrantyExpiryDate = toOptionalText(values.warrantyExpiryDate)
  const notes = toOptionalText(values.notes)
  return {
    name: values.name.trim(),
    categoryId: values.categoryId,
    ...(serialNumber ? { serialNumber } : {}),
    ...(manufacturer ? { manufacturer } : {}),
    ...(model ? { model } : {}),
    ...(purchaseDate ? { purchaseDate } : {}),
    ...(purchaseCost !== null ? { purchaseCost } : {}),
    ...(warrantyExpiryDate ? { warrantyExpiryDate } : {}),
    condition: values.condition,
    ...(values.currentLocationId ? { currentLocationId: values.currentLocationId } : {}),
    ...(values.currentDepartmentId ? { currentDepartmentId: values.currentDepartmentId } : {}),
    ...(notes ? { notes } : {}),
  }
}

export interface AssetUpdateOptions {
  /**
   * Leave the department and location out of the update, e.g. while they
   * are controlled by an open assignment or the user cannot pick them.
   */
  keepDepartment?: boolean
  keepLocation?: boolean
}

/**
 * Update body with only what changed, so fields the user did not touch
 * (including historical names and the current assignment's placement) are
 * never overwritten. Clearing an optional field sends null. An empty object
 * means there is nothing to save.
 */
export function toUpdateAssetRequest(
  asset: Asset,
  values: AssetFormValues,
  options: AssetUpdateOptions = {},
): UpdateAssetRequest {
  const changes = buildChangedFields<Required<UpdateAssetRequest>>(
    // The current values are normalised the same way as the form's, so an
    // untouched field never counts as changed (e.g. an imported name with
    // surrounding spaces is left exactly as recorded).
    {
      name: asset.name.trim(),
      serialNumber: toNullableText(asset.serialNumber),
      manufacturer: toNullableText(asset.manufacturer),
      model: toNullableText(asset.model),
      purchaseDate: toDateInputValue(asset.purchaseDate) || null,
      purchaseCost: parsePurchaseCost(asset.purchaseCost),
      warrantyExpiryDate: toDateInputValue(asset.warrantyExpiryDate) || null,
      condition: asset.condition,
      currentLocationId: asset.currentLocationId,
      currentDepartmentId: asset.currentDepartmentId,
      notes: toNullableText(asset.notes),
    },
    {
      name: values.name.trim(),
      serialNumber: toNullableText(values.serialNumber),
      manufacturer: toNullableText(values.manufacturer),
      model: toNullableText(values.model),
      purchaseDate: toNullableText(values.purchaseDate),
      purchaseCost: toCost(values.purchaseCost),
      warrantyExpiryDate: toNullableText(values.warrantyExpiryDate),
      condition: values.condition,
      currentLocationId: values.currentLocationId || null,
      currentDepartmentId: values.currentDepartmentId || null,
      notes: toNullableText(values.notes),
    },
  )
  if (options.keepDepartment) delete changes.currentDepartmentId
  if (options.keepLocation) delete changes.currentLocationId
  return changes
}
