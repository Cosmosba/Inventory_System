import { useState } from 'react'
import { ArrowLeftRight, ArrowRightLeft, Pencil, UserCheck, UserPlus } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { MODULE_PAGE_PATHS, ROUTE_PATHS, buildFilteredListPath } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { formatPersonName } from '@/lib/formatting/personNameFormatting'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { EmployeeActionDialogs, type EmployeeActionState } from '../components/EmployeeActionDialogs'
import { EmployeeDetailsSections } from '../components/EmployeeDetailsSections'
import { EmployeeStatusBadge } from '../components/EmployeeStatusBadge'
import { useEmployeeActionPermissions } from '../hooks/useEmployeeActionPermissions'
import { useEmployeeDetails } from '../hooks/useEmployeeDetails'

/** /employees/:employeeId */
export function EmployeeDetailsPage() {
  const { employeeId = '' } = useParams()
  const query = useEmployeeDetails(employeeId)
  const allowedActions = useEmployeeActionPermissions()
  const { can } = usePermissions()
  const [action, setAction] = useState<EmployeeActionState>(null)
  const employee = query.data

  return (
    <PageContainer>
      <BackLink to={ROUTE_PATHS.employees} label="All employees" />
      {!employee ? (
        <RecordLoadState
          query={query}
          recordLabel="employee"
          backPath={ROUTE_PATHS.employees}
          backLabel="Back to employees"
        />
      ) : (
        <>
          <PageHeader
            title={formatPersonName(employee)}
            description={
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <EmployeeStatusBadge status={employee.status} />
                {employee.jobTitle ? <span>{employee.jobTitle}</span> : null}
                {employee.department ? <span>{employee.department.name}</span> : null}
              </span>
            }
            actions={
              <>
                {can(PERMISSIONS.assignmentsView) ? (
                  <Button variant="outline" asChild>
                    <Link to={buildFilteredListPath(ROUTE_PATHS.assignments, { employeeId: employee.id })}>
                      <ArrowLeftRight aria-hidden />
                      View assignments
                    </Link>
                  </Button>
                ) : null}
                {/* The account pages are guarded by users.view, so the link needs it as well as users.create. */}
                {employee.status === 'ACTIVE' &&
                !employee.user &&
                can(PERMISSIONS.usersCreate) &&
                can(PERMISSIONS.usersView) ? (
                  <Button variant="outline" asChild>
                    <Link to={buildFilteredListPath(MODULE_PAGE_PATHS.newUserAccount, { employeeId: employee.id })}>
                      <UserPlus aria-hidden />
                      Create user account
                    </Link>
                  </Button>
                ) : null}
                {allowedActions.edit ? (
                  <Button variant="outline" onClick={() => setAction({ kind: 'edit', employee })}>
                    <Pencil aria-hidden />
                    Edit details
                  </Button>
                ) : null}
                {allowedActions.status ? (
                  <Button variant="outline" onClick={() => setAction({ kind: 'status', employee })}>
                    <UserCheck aria-hidden />
                    Change status
                  </Button>
                ) : null}
                {allowedActions.transfer ? (
                  <Button variant="outline" onClick={() => setAction({ kind: 'transfer', employee })}>
                    <ArrowRightLeft aria-hidden />
                    Transfer department
                  </Button>
                ) : null}
              </>
            }
          />
          <EmployeeDetailsSections employee={employee} />
          <EmployeeActionDialogs action={action} onClose={() => setAction(null)} />
        </>
      )}
    </PageContainer>
  )
}
