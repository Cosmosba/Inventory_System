import { useCallback, useState } from 'react'
import { Plus, Users } from 'lucide-react'
import { useNavigate } from 'react-router'
import { TableSearchInput } from '@/components/data-table/TableSearchInput'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { RECORD_PATHS } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { DepartmentFilterCombobox } from '@/features/organisation-lookups'
import { useListQueryState } from '@/hooks/useListQueryState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import {
  EmployeeActionDialogs,
  type EmployeeActionKind,
  type EmployeeActionState,
} from '../components/EmployeeActionDialogs'
import { EmployeeFormDialog } from '../components/EmployeeFormDialog'
import { EmployeeStatusFilter } from '../components/EmployeeStatusFilter'
import { EmployeeTable } from '../components/EmployeeTable'
import { useEmployeeActionPermissions } from '../hooks/useEmployeeActionPermissions'
import { useEmployeeList } from '../hooks/useEmployeeList'
import { isEmployeeStatus, type Employee } from '../types/employee.types'

/** Filters accepted by GET /api/employees besides search. */
const EMPLOYEE_FILTER_KEYS = ['status', 'departmentId'] as const

/** /employees: the employee directory, with search, status and department filters, and the employee actions. */
export function EmployeeListPage() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const canCreate = can(PERMISSIONS.employeesCreate)
  const allowedActions = useEmployeeActionPermissions()
  const listState = useListQueryState(EMPLOYEE_FILTER_KEYS)
  // A status in the URL that the backend does not know would be rejected (400): treat it as "all".
  const status = isEmployeeStatus(listState.filters.status) ? listState.filters.status : ''
  const query = useEmployeeList({
    search: listState.search,
    status,
    departmentId: listState.filters.departmentId,
    page: listState.page,
    pageSize: PAGE_SIZE_DEFAULT,
  })
  const [isRegistering, setIsRegistering] = useState(false)
  const [action, setAction] = useState<EmployeeActionState>(null)
  const openAction = useCallback(
    (kind: EmployeeActionKind, employee: Employee) => setAction({ kind, employee }),
    [],
  )

  const registerButton = canCreate ? (
    <Button onClick={() => setIsRegistering(true)}>
      <Plus aria-hidden />
      Register employee
    </Button>
  ) : null

  const emptyState = listState.hasActiveFilters ? (
    <EmptyState
      title="No employees match"
      description="No employee matches the current search and filters. Search looks at names, email addresses, employee numbers and job titles."
      action={
        <Button variant="outline" onClick={listState.clearFilters}>
          Clear search and filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={Users}
      title="No employees yet"
      description={canCreate ? 'Register employees so that assets and stock can be assigned to them.' : undefined}
      action={registerButton}
    />
  )

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Employees"
        description="Find employees by name, email, employee number or job title, and manage their records."
        actions={registerButton}
      />
      <EmployeeTable
        query={query}
        toolbar={
          <>
            <TableSearchInput
              value={listState.search}
              onSearchChange={listState.setSearch}
              label="Search employees"
            />
            <EmployeeStatusFilter
              value={status}
              onChange={(next) => listState.setFilter('status', next)}
              className="sm:w-44"
            />
            {can(PERMISSIONS.departmentsView) ? (
              <DepartmentFilterCombobox
                value={listState.filters.departmentId}
                onChange={(departmentId) => listState.setFilter('departmentId', departmentId)}
                className="sm:w-60"
              />
            ) : null}
          </>
        }
        emptyState={emptyState}
        onPageChange={listState.setPage}
        allowedActions={allowedActions}
        onAction={openAction}
      />
      <EmployeeFormDialog
        open={isRegistering}
        onOpenChange={setIsRegistering}
        onSaved={(saved) => void navigate(RECORD_PATHS.employee(saved.id))}
      />
      <EmployeeActionDialogs action={action} onClose={() => setAction(null)} />
    </PageContainer>
  )
}
