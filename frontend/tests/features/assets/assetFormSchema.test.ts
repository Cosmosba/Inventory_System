import { describe, expect, it } from 'vitest'
import {
  createAssetFormSchema,
  getAssetFormDefaults,
  toRegisterAssetRequest,
  toUpdateAssetRequest,
  type AssetFormValues,
} from '@/features/assets/schemas/assetFormSchema'
import { ASSIGNED_SERVER, LEGACY_LAPTOP } from '../../support/assetFixtures'

const registerSchema = createAssetFormSchema('register')
const editSchema = createAssetFormSchema('edit')

function values(overrides: Partial<AssetFormValues> = {}): AssetFormValues {
  return { ...getAssetFormDefaults(), name: 'HP EliteBook', categoryId: 'cat-laptops', ...overrides }
}

function fieldErrors(schema: typeof registerSchema | typeof editSchema, input: AssetFormValues) {
  const result = schema.safeParse(input)
  return result.success ? {} : Object.fromEntries(result.error.issues.map((issue) => [issue.path[0], issue.message]))
}

describe('asset form validation', () => {
  it('requires a name and, on registration, a category', () => {
    expect(fieldErrors(registerSchema, values({ name: '   ', categoryId: '' }))).toEqual({
      name: 'Enter the asset name.',
      categoryId: 'Select the asset category.',
    })
  })

  it('does not require a category when editing (it cannot be changed)', () => {
    expect(editSchema.safeParse(values({ categoryId: '' })).success).toBe(true)
  })

  it('leaves serial number, manufacturer, model, dates, cost, placement and notes optional', () => {
    expect(registerSchema.safeParse(values()).success).toBe(true)
  })

  it('applies the backend length limits', () => {
    expect(fieldErrors(registerSchema, values({ name: 'x'.repeat(256), serialNumber: 's'.repeat(201) }))).toEqual({
      name: 'Use at most 255 characters.',
      serialNumber: 'Use at most 200 characters.',
    })
  })

  it('accepts a cost of up to two decimals without a currency symbol', () => {
    expect(registerSchema.safeParse(values({ purchaseCost: '1250.50' })).success).toBe(true)
    expect(fieldErrors(registerSchema, values({ purchaseCost: 'GHS 1250' })).purchaseCost).toMatch(/without a currency/)
    expect(fieldErrors(registerSchema, values({ purchaseCost: '-5' })).purchaseCost).toBeDefined()
    expect(fieldErrors(registerSchema, values({ purchaseCost: '12.345' })).purchaseCost).toBeDefined()
    expect(fieldErrors(registerSchema, values({ purchaseCost: '99999999999' })).purchaseCost).toBe('The amount is too large.')
  })

  it('accepts only real calendar dates', () => {
    expect(fieldErrors(registerSchema, values({ purchaseDate: '2026-02-30' })).purchaseDate).toBe('Enter a valid date.')
    expect(registerSchema.safeParse(values({ warrantyExpiryDate: '2028-02-29' })).success).toBe(true)
  })
})

describe('registration body', () => {
  it('omits empty optional fields and never contains an asset tag', () => {
    const body = toRegisterAssetRequest(registerSchema.parse(values({ serialNumber: '  ', notes: '' })))
    expect(body).toEqual({ name: 'HP EliteBook', categoryId: 'cat-laptops', condition: 'NEW' })
    expect(body).not.toHaveProperty('assetTag')
    expect(body).not.toHaveProperty('serialNumber')
  })

  it('keeps the name (e.g. a Computer Name) and the serial number as separate fields', () => {
    const body = toRegisterAssetRequest(
      registerSchema.parse(
        values({
          name: 'emP-WKS001',
          serialNumber: ' 5CG2340XYZ ',
          purchaseCost: '1250.5',
          purchaseDate: '2024-03-15',
          currentDepartmentId: 'dept-1',
        }),
      ),
    )
    expect(body).toEqual({
      name: 'emP-WKS001',
      categoryId: 'cat-laptops',
      serialNumber: '5CG2340XYZ',
      purchaseDate: '2024-03-15',
      purchaseCost: 1250.5,
      condition: 'NEW',
      currentDepartmentId: 'dept-1',
    })
  })
})

describe('update body', () => {
  it('starts from the asset as recorded, with calendar dates for the date inputs', () => {
    expect(getAssetFormDefaults(LEGACY_LAPTOP)).toMatchObject({
      name: 'emP-LAP001',
      serialNumber: '5CG2340XYZ',
      purchaseDate: '2024-03-15',
      purchaseCost: '1250',
      warrantyExpiryDate: '2027-03-15',
    })
  })

  it('is empty when nothing changed (the decimal cost "1250" equals 1250)', () => {
    expect(toUpdateAssetRequest(LEGACY_LAPTOP, getAssetFormDefaults(LEGACY_LAPTOP))).toEqual({})
  })

  it('sends only the changed field, leaving the historical name untouched', () => {
    const next = { ...getAssetFormDefaults(LEGACY_LAPTOP), condition: 'FAIR' as const }
    expect(toUpdateAssetRequest(LEGACY_LAPTOP, next)).toEqual({ condition: 'FAIR' })
  })

  it('does not count surrounding spaces in a recorded name as a change', () => {
    const imported = { ...LEGACY_LAPTOP, name: ' emP-LAP001 ' }
    expect(toUpdateAssetRequest(imported, getAssetFormDefaults(imported))).toEqual({})
  })

  it('sends null, never an empty string, when optional fields are cleared', () => {
    const next = {
      ...getAssetFormDefaults(LEGACY_LAPTOP),
      serialNumber: '',
      purchaseCost: '',
      warrantyExpiryDate: '',
      currentLocationId: '',
    }
    expect(toUpdateAssetRequest(LEGACY_LAPTOP, next)).toEqual({
      serialNumber: null,
      purchaseCost: null,
      warrantyExpiryDate: null,
      currentLocationId: null,
    })
  })

  it('leaves out the department and location when they may not be changed', () => {
    const next = { ...getAssetFormDefaults(ASSIGNED_SERVER), currentDepartmentId: '', currentLocationId: '', notes: 'Rack 4' }
    expect(toUpdateAssetRequest(ASSIGNED_SERVER, next, { keepDepartment: true, keepLocation: true })).toEqual({
      notes: 'Rack 4',
    })
  })
})
