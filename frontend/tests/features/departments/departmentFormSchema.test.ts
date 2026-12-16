import { describe, expect, it } from 'vitest'
import {
  departmentFormSchema,
  getDepartmentFormDefaults,
  toCreateDepartmentRequest,
  toUpdateDepartmentRequest,
} from '@/features/departments/schemas/departmentFormSchema'
import type { Department } from '@/features/departments/types/department.types'

const DEPARTMENT: Department = {
  id: 'dept-1',
  name: 'Finance',
  code: 'FIN',
  managerEmployeeId: 'emp-7',
  manager: { id: 'emp-7', firstName: 'Efua', lastName: 'Owusu' },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const firstError = (values: Record<string, string>) =>
  departmentFormSchema.safeParse({ name: 'Finance', code: 'FIN', managerEmployeeId: '', ...values }).error?.issues[0]
    ?.message

describe('department form validation', () => {
  it('requires a name and a code', () => {
    expect(firstError({ name: '   ' })).toBe('Enter the department name.')
    expect(firstError({ code: '' })).toBe('Enter a short code for the department.')
  })

  it('allows only letters, digits, - and _ in the code, up to 20 characters', () => {
    expect(firstError({ code: 'FIN OPS' })).toMatch(/letters, digits/)
    expect(firstError({ code: 'FIN.1' })).toMatch(/letters, digits/)
    expect(firstError({ code: 'A'.repeat(21) })).toBe('Use at most 20 characters.')
    expect(firstError({ code: 'it_ops-2' })).toBeUndefined()
  })

  it('limits the name to 150 characters', () => {
    expect(firstError({ name: 'x'.repeat(151) })).toBe('Use at most 150 characters.')
  })

  it('trims the name and upper-cases the code, as the backend stores them', () => {
    expect(departmentFormSchema.parse({ name: ' Finance ', code: ' fin ', managerEmployeeId: '' })).toEqual({
      name: 'Finance',
      code: 'FIN',
      managerEmployeeId: '',
    })
  })
})

describe('department requests', () => {
  it('omits the manager on create when none is chosen', () => {
    expect(toCreateDepartmentRequest({ name: 'Finance', code: 'FIN', managerEmployeeId: '' })).toEqual({
      name: 'Finance',
      code: 'FIN',
    })
    expect(toCreateDepartmentRequest({ name: 'Finance', code: 'FIN', managerEmployeeId: 'emp-7' })).toEqual({
      name: 'Finance',
      code: 'FIN',
      managerEmployeeId: 'emp-7',
    })
  })

  it('updates only what changed and removes the manager with null', () => {
    const defaults = getDepartmentFormDefaults(DEPARTMENT)
    expect(toUpdateDepartmentRequest(DEPARTMENT, defaults)).toEqual({})
    expect(toUpdateDepartmentRequest(DEPARTMENT, { ...defaults, name: 'Finance & Accounts' })).toEqual({
      name: 'Finance & Accounts',
    })
    expect(toUpdateDepartmentRequest(DEPARTMENT, { ...defaults, managerEmployeeId: '' })).toEqual({
      managerEmployeeId: null,
    })
  })
})
