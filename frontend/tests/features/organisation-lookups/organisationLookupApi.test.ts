import { describe, expect, it } from 'vitest'
import {
  LOOKUP_PAGE_SIZE,
  searchOrganisationOptions,
  toEmployeeOption,
  toLocationOption,
} from '@/features/organisation-lookups/api/organisationLookupApi'
import { paginated, stubApi } from '../../support/apiFetchStub'

const employee = {
  id: 'emp-internal-1',
  employeeNumber: null,
  firstName: 'Yaw',
  lastName: 'Asante',
  email: 'yaw.asante@example.org',
  status: 'ACTIVE',
}

describe('lookup options', () => {
  it('uses the internal id as the value and never the employee number', () => {
    const option = toEmployeeOption({ ...employee, employeeNumber: 'GH-77' })
    expect(option.value).toBe('emp-internal-1')
    expect(option.label).toBe('Asante, Yaw')
    expect(option.description).toBe('No. GH-77 · yaw.asante@example.org')
  })

  it('tells employees without a number apart by email and flags a non-active status', () => {
    expect(toEmployeeOption(employee).description).toBe('yaw.asante@example.org')
    expect(toEmployeeOption({ ...employee, status: 'TERMINATED' }).description).toBe(
      'yaw.asante@example.org · Terminated',
    )
  })

  it('describes a location by building, room and department when recorded', () => {
    expect(
      toLocationOption({ id: 'l', name: 'Store', building: 'Block A', room: null, department: { name: 'IT' } })
        .description,
    ).toBe('Block A · IT')
    expect(toLocationOption({ id: 'l', name: 'Store', building: null, room: null, department: null }).description).toBe(
      undefined,
    )
  })
})

describe('lookup search (mocked API)', () => {
  it('searches the list endpoint with a small first page', async () => {
    const requests = stubApi(() =>
      paginated([{ id: 'd-1', name: 'Finance', code: 'FIN' }], 1, LOOKUP_PAGE_SIZE, 40),
    )
    const result = await searchOrganisationOptions('departments', '  fin ')
    expect(requests[0]?.path).toBe('/departments')
    expect(Object.fromEntries(requests[0]!.query)).toEqual({ search: 'fin', page: '1', pageSize: String(LOOKUP_PAGE_SIZE) })
    expect(result).toEqual({ options: [{ value: 'd-1', label: 'Finance', description: 'FIN' }], total: 40 })
  })
})
