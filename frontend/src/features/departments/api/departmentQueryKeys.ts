import { ORGANISATION_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { DepartmentListParams } from '../types/department.types'

export const departmentQueryKeys = {
  all: ORGANISATION_QUERY_ROOTS.departments,
  lists: () => [...ORGANISATION_QUERY_ROOTS.departments, 'list'] as const,
  list: (params: DepartmentListParams) => [...ORGANISATION_QUERY_ROOTS.departments, 'list', params] as const,
  details: (departmentId: string) => [...ORGANISATION_QUERY_ROOTS.departments, 'details', departmentId] as const,
}
