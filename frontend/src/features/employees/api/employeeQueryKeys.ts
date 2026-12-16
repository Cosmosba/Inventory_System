import { ORGANISATION_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { EmployeeListParams } from '../types/employee.types'

export const employeeQueryKeys = {
  all: ORGANISATION_QUERY_ROOTS.employees,
  lists: () => [...ORGANISATION_QUERY_ROOTS.employees, 'list'] as const,
  list: (params: EmployeeListParams) => [...ORGANISATION_QUERY_ROOTS.employees, 'list', params] as const,
  details: (employeeId: string) => [...ORGANISATION_QUERY_ROOTS.employees, 'details', employeeId] as const,
}
