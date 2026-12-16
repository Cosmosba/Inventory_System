import { describe, expect, it } from 'vitest'
import {
  employeeFormSchema,
  getEmployeeFormDefaults,
  toCreateEmployeeRequest,
  toUpdateEmployeeRequest,
  type EmployeeFormValues,
} from '@/features/employees/schemas/employeeFormSchema'
import type { Employee } from '@/features/employees/types/employee.types'

const VALID: EmployeeFormValues = {
  employeeNumber: '',
  firstName: 'Ama',
  lastName: 'Mensah',
  email: 'ama.mensah@example.org',
  phone: '',
  jobTitle: '',
  departmentId: '',
  locationId: '',
}

const EMPLOYEE: Employee = {
  id: 'emp-internal-id',
  employeeNumber: null,
  firstName: 'Kofi',
  lastName: 'Boateng',
  email: 'kofi.boateng@example.org',
  phone: null,
  jobTitle: 'Technician',
  status: 'ACTIVE',
  departmentId: 'dept-1',
  locationId: 'loc-1',
  department: { id: 'dept-1', name: 'IT' },
  location: { id: 'loc-1', name: 'Head Office' },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

function parse(values: Partial<EmployeeFormValues>) {
  return employeeFormSchema.safeParse({ ...VALID, ...values })
}

function errorFor(values: Partial<EmployeeFormValues>, field: keyof EmployeeFormValues) {
  const result = parse(values)
  if (result.success) return undefined
  return result.error.issues.find((issue) => issue.path[0] === field)?.message
}

describe('employee form validation', () => {
  it('accepts an employee without an employee number', () => {
    expect(parse({ employeeNumber: '' }).success).toBe(true)
    expect(parse({ employeeNumber: '   ' }).success).toBe(true)
  })

  it('requires first name, last name and email', () => {
    expect(errorFor({ firstName: '  ' }, 'firstName')).toBe('Enter the first name.')
    expect(errorFor({ lastName: '' }, 'lastName')).toBe('Enter the last name.')
    expect(errorFor({ email: '' }, 'email')).toBe('Enter the email address.')
  })

  it('rejects an invalid email and lower-cases a valid one, as the backend stores it', () => {
    expect(errorFor({ email: 'not-an-email' }, 'email')).toMatch(/valid email/)
    const result = parse({ email: '  Ama.Mensah@Example.ORG ' })
    expect(result.success && result.data.email).toBe('ama.mensah@example.org')
  })

  it('applies the backend length limits', () => {
    expect(errorFor({ employeeNumber: 'x'.repeat(51) }, 'employeeNumber')).toBe('Use at most 50 characters.')
    expect(parse({ employeeNumber: 'x'.repeat(50) }).success).toBe(true)
    expect(errorFor({ phone: '1'.repeat(31) }, 'phone')).toBe('Use at most 30 characters.')
    expect(errorFor({ jobTitle: 'x'.repeat(151) }, 'jobTitle')).toBe('Use at most 150 characters.')
  })
})

describe('create request', () => {
  it('omits a blank employee number instead of sending an empty string or a substitute', () => {
    const body = toCreateEmployeeRequest(employeeFormSchema.parse({ ...VALID, employeeNumber: '   ' }))
    expect(body).not.toHaveProperty('employeeNumber')
    expect(JSON.stringify(body)).not.toContain('""')
    expect(body).toEqual({ firstName: 'Ama', lastName: 'Mensah', email: 'ama.mensah@example.org' })
  })

  it('sends a provided employee number trimmed, and the related records by internal id', () => {
    const body = toCreateEmployeeRequest(
      employeeFormSchema.parse({ ...VALID, employeeNumber: ' GH-0042 ', departmentId: 'dept-9', locationId: 'loc-3' }),
    )
    expect(body).toMatchObject({ employeeNumber: 'GH-0042', departmentId: 'dept-9', locationId: 'loc-3' })
  })
})

describe('update request', () => {
  const edit = (values: Partial<EmployeeFormValues>) =>
    toUpdateEmployeeRequest(EMPLOYEE, employeeFormSchema.parse({ ...getEmployeeFormDefaults(EMPLOYEE), ...values }))

  it('sends nothing when nothing changed', () => {
    expect(edit({})).toEqual({})
  })

  it('adds an employee number later', () => {
    expect(edit({ employeeNumber: 'GH-1001' })).toEqual({ employeeNumber: 'GH-1001' })
  })

  it('clears an employee number with null', () => {
    const withNumber = { ...EMPLOYEE, employeeNumber: 'GH-1001' }
    const body = toUpdateEmployeeRequest(
      withNumber,
      employeeFormSchema.parse({ ...getEmployeeFormDefaults(withNumber), employeeNumber: '  ' }),
    )
    expect(body).toEqual({ employeeNumber: null })
  })

  it('sends only changed fields, clears optional ones with null and never sends the department', () => {
    const body = edit({ jobTitle: '', locationId: '', firstName: 'Kofi ' })
    expect(body).toEqual({ jobTitle: null, locationId: null })
    expect(body).not.toHaveProperty('departmentId')
    expect(edit({ departmentId: 'other-dept' })).toEqual({})
  })
})
