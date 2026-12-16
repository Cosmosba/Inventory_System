import { describe, expect, it } from 'vitest'
import {
  changeEmployeeStatus,
  listEmployees,
  transferEmployee,
  updateEmployee,
} from '@/features/employees/api/employeeApi'
import { paginated, stubApi, success } from '../../support/apiFetchStub'

/** Request shapes against the documented contract (mocked API, not the real backend). */
describe('employee API requests (mocked API)', () => {
  it('sends only the filters that are set', async () => {
    const requests = stubApi(() => paginated([]))
    await listEmployees({ search: '', status: '', departmentId: '', page: 1, pageSize: 20 })
    await listEmployees({ search: 'mensah', status: 'INACTIVE', departmentId: 'dept-1', page: 3, pageSize: 20 })
    expect(Object.fromEntries(requests[0]!.query)).toEqual({ page: '1', pageSize: '20' })
    expect(Object.fromEntries(requests[1]!.query)).toEqual({
      search: 'mensah',
      status: 'INACTIVE',
      departmentId: 'dept-1',
      page: '3',
      pageSize: '20',
    })
  })

  it('uses the dedicated status and transfer endpoints', async () => {
    const requests = stubApi(() => success({ employee: { id: 'e-1' } }))
    await changeEmployeeStatus('e-1', { status: 'TERMINATED' })
    await transferEmployee('e-1', { toDepartmentId: 'd-2', effectiveDate: '2026-12-01' })
    await updateEmployee('e-1', { employeeNumber: null })
    expect(requests.map((request) => `${request.method} ${request.path}`)).toEqual([
      'PATCH /employees/e-1/status',
      'POST /employees/e-1/transfer',
      'PATCH /employees/e-1',
    ])
    expect(requests[2]?.body).toEqual({ employeeNumber: null })
  })
})
