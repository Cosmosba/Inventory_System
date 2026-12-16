import { describe, expect, it } from 'vitest'
import {
  createEmployeeStatusChangeSchema,
  toChangeEmployeeStatusRequest,
} from '@/features/employees/schemas/employeeStatusChangeSchema'
import {
  createEmployeeTransferSchema,
  toTransferEmployeeRequest,
} from '@/features/employees/schemas/employeeTransferSchema'

describe('status change', () => {
  const schema = createEmployeeStatusChangeSchema('ACTIVE')

  it('requires a status that differs from the current one', () => {
    expect(schema.safeParse({ status: '', reason: '' }).error?.issues[0]?.message).toBe('Choose the new status.')
    expect(schema.safeParse({ status: 'ACTIVE', reason: '' }).error?.issues[0]?.message).toBe(
      'Choose a status different from the current one.',
    )
    expect(schema.safeParse({ status: 'ARCHIVED', reason: '' }).success).toBe(false)
  })

  it('accepts every other backend status', () => {
    for (const status of ['INACTIVE', 'TRANSFERRED', 'TERMINATED']) {
      expect(schema.safeParse({ status, reason: '' }).success).toBe(true)
    }
  })

  it('limits the reason to 500 characters and omits it when blank', () => {
    expect(schema.safeParse({ status: 'INACTIVE', reason: 'x'.repeat(501) }).success).toBe(false)
    expect(toChangeEmployeeStatusRequest(schema.parse({ status: 'INACTIVE', reason: '  ' }))).toEqual({
      status: 'INACTIVE',
    })
    expect(toChangeEmployeeStatusRequest(schema.parse({ status: 'TERMINATED', reason: ' Contract ended ' }))).toEqual({
      status: 'TERMINATED',
      reason: 'Contract ended',
    })
  })
})

describe('department transfer', () => {
  const schema = createEmployeeTransferSchema('dept-current')
  const valid = { toDepartmentId: 'dept-new', effectiveDate: '2026-12-01', reason: '' }

  it('requires a target department other than the current one', () => {
    expect(schema.safeParse({ ...valid, toDepartmentId: '' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, toDepartmentId: 'dept-current' }).error?.issues[0]?.message).toBe(
      'The employee is already in this department.',
    )
  })

  it('allows a first department for an employee without one', () => {
    expect(createEmployeeTransferSchema(null).safeParse(valid).success).toBe(true)
  })

  it('requires a real YYYY-MM-DD date', () => {
    expect(schema.safeParse({ ...valid, effectiveDate: '' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, effectiveDate: '2026-02-30' }).success).toBe(false)
    expect(schema.safeParse({ ...valid, effectiveDate: '01/12/2026' }).success).toBe(false)
    expect(schema.safeParse(valid).success).toBe(true)
  })

  it('builds the request body', () => {
    expect(toTransferEmployeeRequest(schema.parse(valid))).toEqual({
      toDepartmentId: 'dept-new',
      effectiveDate: '2026-12-01',
    })
  })
})
