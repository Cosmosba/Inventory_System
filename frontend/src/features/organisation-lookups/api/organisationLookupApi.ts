import type { LookupOption } from '@/components/forms/LookupCombobox'
import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import { formatPersonNameLastFirst } from '@/lib/formatting/personNameFormatting'
import type { OrganisationLookupKind, OrganisationLookupResult } from '../types/organisationLookup.types'

/**
 * Options for the department, location and employee pickers. The backend has
 * no lookup endpoints; these use the list endpoints with `search` and a small
 * page (docs/api-reference.md §4, "Dropdowns"). Only the fields a picker shows
 * are read.
 */

export const LOOKUP_PAGE_SIZE = 25

interface DepartmentLookupRecord {
  id: string
  name: string
  code: string
}

interface LocationLookupRecord {
  id: string
  name: string
  building: string | null
  room: string | null
  department: { name: string } | null
}

interface EmployeeLookupRecord {
  id: string
  employeeNumber: string | null
  firstName: string
  lastName: string
  email: string
  status: string
}

function joinDetails(parts: readonly (string | null | undefined)[]): string | undefined {
  const text = parts.filter(Boolean).join(' · ')
  return text || undefined
}

function toTitleCase(value: string): string {
  return value.charAt(0) + value.slice(1).toLowerCase()
}

export function toDepartmentOption(record: DepartmentLookupRecord): LookupOption {
  return { value: record.id, label: record.name, description: record.code }
}

export function toLocationOption(record: LocationLookupRecord): LookupOption {
  return {
    value: record.id,
    label: record.name,
    description: joinDetails([record.building, record.room, record.department?.name]),
  }
}

/**
 * Employees are told apart by their email address, which is unique, and by
 * their employee number when they have one (it is optional). A status other
 * than active is shown so it is not picked by mistake.
 */
export function toEmployeeOption(record: EmployeeLookupRecord): LookupOption {
  return {
    value: record.id,
    label: formatPersonNameLastFirst(record),
    description: joinDetails([
      record.employeeNumber ? `No. ${record.employeeNumber}` : null,
      record.email,
      record.status !== 'ACTIVE' ? toTitleCase(record.status) : null,
    ]),
  }
}

const LOOKUP_PATHS: Record<OrganisationLookupKind, string> = {
  departments: '/departments',
  locations: '/locations',
  employees: '/employees',
  activeEmployees: '/employees',
}

/** Fixed filters of a lookup, e.g. only active employees can receive an asset. */
const LOOKUP_FILTERS: Partial<Record<OrganisationLookupKind, Record<string, string>>> = {
  activeEmployees: { status: 'ACTIVE' },
}

const OPTION_MAPPERS: Record<OrganisationLookupKind, (record: never) => LookupOption> = {
  departments: toDepartmentOption,
  locations: toLocationOption,
  employees: toEmployeeOption,
  activeEmployees: toEmployeeOption,
}

/** GET /api/{departments|locations|employees}?search=…&pageSize=25 as picker options. */
export async function searchOrganisationOptions(
  kind: OrganisationLookupKind,
  search: string,
  signal?: AbortSignal,
): Promise<OrganisationLookupResult> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<never>>>(LOOKUP_PATHS[kind], {
    query: { ...LOOKUP_FILTERS[kind], search: search.trim(), page: 1, pageSize: LOOKUP_PAGE_SIZE },
    signal,
  })
  return { options: response.data.items.map(OPTION_MAPPERS[kind]), total: response.data.total }
}

/** GET /api/departments/:id as a picker option, to label a department chosen elsewhere (e.g. in a URL filter). */
export async function fetchDepartmentOption(departmentId: string, signal?: AbortSignal): Promise<LookupOption> {
  const response = await apiClient.get<ApiSuccessResponse<{ department: DepartmentLookupRecord }>>(
    `/departments/${encodeURIComponent(departmentId)}`,
    { signal },
  )
  return toDepartmentOption(response.data.department)
}

/** GET /api/employees/:id as a picker option, to label an employee chosen elsewhere (e.g. in a URL filter). */
export async function fetchEmployeeOption(employeeId: string, signal?: AbortSignal): Promise<LookupOption> {
  const response = await apiClient.get<ApiSuccessResponse<{ employee: EmployeeLookupRecord }>>(
    `/employees/${encodeURIComponent(employeeId)}`,
    { signal },
  )
  return toEmployeeOption(response.data.employee)
}

/** GET /api/locations/:id as a picker option, to label a location chosen elsewhere (e.g. in a URL filter). */
export async function fetchLocationOption(locationId: string, signal?: AbortSignal): Promise<LookupOption> {
  const response = await apiClient.get<ApiSuccessResponse<{ location: LocationLookupRecord }>>(
    `/locations/${encodeURIComponent(locationId)}`,
    { signal },
  )
  return toLocationOption(response.data.location)
}
