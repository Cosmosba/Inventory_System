import { describe, expect, it } from 'vitest'
import { formatQuantityChange, formatMovementCounterparty } from '@/features/stock/formatting/stockPresentation'
import { getQuantityChange, getStockLevel, wouldGoBelowZero } from '@/features/stock/rules/stockRules'
import {
  createStockItemFormSchema,
  getOpeningQuantity,
  getStockItemFormDefaults,
  toCreateStockItemRequest,
  toUpdateStockItemRequest,
} from '@/features/stock/schemas/stockItemFormSchema'
import {
  createStockMovementFormSchema,
  getStockMovementFormDefaults,
  toStockMovementRequest,
} from '@/features/stock/schemas/stockMovementFormSchema'
import { TONER, TONER_ISSUE } from '../../support/stockFixtures'

describe('stock levels', () => {
  it('follows the backend: out at 0, low at or below a set minimum, otherwise in stock', () => {
    expect(getStockLevel({ currentQuantity: 0, minimumQuantity: 0 })).toBe('out')
    expect(getStockLevel({ currentQuantity: 0, minimumQuantity: 5 })).toBe('out')
    expect(getStockLevel({ currentQuantity: 5, minimumQuantity: 5 })).toBe('low')
    expect(getStockLevel({ currentQuantity: 6, minimumQuantity: 5 })).toBe('ok')
    // No minimum set: never "low".
    expect(getStockLevel({ currentQuantity: 1, minimumQuantity: 0 })).toBe('ok')
  })

  it('computes the signed change of each movement and refuses a negative balance', () => {
    expect(getQuantityChange('issue', 3, 'increase')).toBe(-3)
    expect(getQuantityChange('dispose', 2, 'increase')).toBe(-2)
    expect(getQuantityChange('return', 4, 'decrease')).toBe(4)
    expect(getQuantityChange('adjust', 5, 'increase')).toBe(5)
    expect(getQuantityChange('adjust', 5, 'decrease')).toBe(-5)
    expect(wouldGoBelowZero(3, -4)).toBe(true)
    expect(wouldGoBelowZero(3, -3)).toBe(false)
  })

  it('formats signed changes and recipients', () => {
    expect(formatQuantityChange(10)).toBe('+10')
    expect(formatQuantityChange(-2)).toBe('−2')
    expect(formatMovementCounterparty(TONER_ISSUE)).toBe('Ama Mensah (GH-0042) · Information Technology')
    expect(formatMovementCounterparty({ ...TONER_ISSUE, issuedToEmployee: null, issuedToDepartment: null })).toBeNull()
  })
})

describe('stock item form', () => {
  const createSchema = createStockItemFormSchema('create')

  it('requires the name, SKU, unit and minimum; validates whole numbers', () => {
    const result = createSchema.safeParse({ ...getStockItemFormDefaults(), unit: '', minimumQuantity: '2.5', openingQuantity: '-1' })
    expect(result.success).toBe(false)
    const fields = result.error!.issues.map((issue) => issue.path.join('.'))
    expect(fields).toEqual(expect.arrayContaining(['name', 'sku', 'unit', 'minimumQuantity', 'openingQuantity']))
  })

  it('creates without any quantity field, with the SKU in capitals and blank optional fields left out', () => {
    const values = { ...getStockItemFormDefaults(), name: ' Toner ', sku: ' toner-hp-26a ', minimumQuantity: '5', openingQuantity: '12' }
    expect(createSchema.safeParse(values).success).toBe(true)
    const request = toCreateStockItemRequest(values)
    expect(request).toEqual({ name: 'Toner', sku: 'TONER-HP-26A', unit: 'piece', minimumQuantity: 5 })
    expect(request).not.toHaveProperty('currentQuantity')
    expect(request).not.toHaveProperty('openingQuantity')
    expect(getOpeningQuantity(values)).toBe(12)
    expect(getOpeningQuantity({ ...values, openingQuantity: '' })).toBe(0)
  })

  it('updates only changed fields, never the SKU or the quantity, and clears a category with null', () => {
    const values = { ...getStockItemFormDefaults(TONER), categoryId: '', minimumQuantity: '8', sku: 'CHANGED' }
    const request = toUpdateStockItemRequest(TONER, values)
    expect(request).toEqual({ categoryId: null, minimumQuantity: 8 })
    expect(toUpdateStockItemRequest(TONER, getStockItemFormDefaults(TONER))).toEqual({})
  })
})

describe('stock movement form', () => {
  const valid = (kind: 'issue' | 'return' | 'adjust' | 'dispose', overrides: object, current = 12) =>
    createStockMovementFormSchema(kind, current, 'cartridge').safeParse({ ...getStockMovementFormDefaults(), ...overrides })

  it('accepts only whole quantities of at least 1', () => {
    expect(valid('issue', { quantity: '0' }).success).toBe(false)
    expect(valid('issue', { quantity: '1.5' }).success).toBe(false)
    expect(valid('issue', { quantity: '' }).success).toBe(false)
    expect(valid('issue', { quantity: '2' }).success).toBe(true)
  })

  it('rejects issuing, disposing or decreasing more than the balance, but not returns or increases', () => {
    const issue = valid('issue', { quantity: '13' })
    expect(issue.success).toBe(false)
    expect(issue.error!.issues[0]!.message).toBe('Only 12 cartridge in stock. The balance cannot go below zero.')
    expect(valid('dispose', { quantity: '13' }).success).toBe(false)
    expect(valid('adjust', { quantity: '13', direction: 'decrease' }).success).toBe(false)
    expect(valid('adjust', { quantity: '13', direction: 'increase' }).success).toBe(true)
    expect(valid('return', { quantity: '500' }).success).toBe(true)
  })

  it('builds each operation’s request: signed adjustments, optional recipients, blanks left out', () => {
    const base = getStockMovementFormDefaults()
    expect(toStockMovementRequest('adjust', { ...base, quantity: '4', direction: 'decrease', notes: 'Count' })).toEqual({
      kind: 'adjust',
      body: { quantity: -4, notes: 'Count' },
    })
    expect(toStockMovementRequest('adjust', { ...base, quantity: '4', direction: 'increase' })).toEqual({
      kind: 'adjust',
      body: { quantity: 4 },
    })
    expect(
      toStockMovementRequest('issue', { ...base, quantity: '2', employeeId: 'emp-1', departmentId: '', reference: ' REQ-1 ' }),
    ).toEqual({ kind: 'issue', body: { quantity: 2, issuedToEmployeeId: 'emp-1', reference: 'REQ-1' } })
    // Disposal carries no recipient even if one was somehow set.
    expect(toStockMovementRequest('dispose', { ...base, quantity: '1', employeeId: 'emp-1' })).toEqual({
      kind: 'dispose',
      body: { quantity: 1 },
    })
  })
})
