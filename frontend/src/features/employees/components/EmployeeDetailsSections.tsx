import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { DetailList } from '@/components/data-display/DetailList'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { RECORD_PATHS } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { PERMISSIONS, type PermissionName } from '@/lib/permissions/permissionNames'
import type { EmployeeDetails } from '../types/employee.types'
import { EmployeeDepartmentHistory } from './EmployeeDepartmentHistory'
import { EmployeeNumberValue } from './EmployeeNumberValue'
import { EmployeeStatusBadge } from './EmployeeStatusBadge'

/** The employee's details page body: employment, contact, user account and department history. */
export function EmployeeDetailsSections({ employee }: { employee: EmployeeDetails }) {
  const { can } = usePermissions()

  /** A related record's name, linked to its page when the user may open it. */
  function relatedRecord(record: { id: string; name: string } | null, path: (id: string) => string, permission: PermissionName): ReactNode {
    if (!record) return null
    if (!can(permission)) return record.name
    return (
      <Link to={path(record.id)} className="font-medium text-primary hover:underline">
        {record.name}
      </Link>
    )
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="flex flex-col gap-6 lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>Employment</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                {
                  label: 'Employee number',
                  value: <EmployeeNumberValue employeeNumber={employee.employeeNumber} />,
                },
                { label: 'Status', value: <EmployeeStatusBadge status={employee.status} /> },
                { label: 'Job title', value: employee.jobTitle },
                {
                  label: 'Department',
                  value: relatedRecord(employee.department, RECORD_PATHS.department, PERMISSIONS.departmentsView),
                  emptyText: 'None',
                },
                {
                  label: 'Location',
                  value: relatedRecord(employee.location, RECORD_PATHS.location, PERMISSIONS.locationsView),
                  emptyText: 'None',
                },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Contact</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                {
                  label: 'Email address',
                  value: (
                    <a href={`mailto:${employee.email}`} className="text-primary hover:underline">
                      {employee.email}
                    </a>
                  ),
                },
                { label: 'Phone', value: employee.phone },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Department history</CardTitle>
            <CardDescription>Transfers recorded for this employee, newest first.</CardDescription>
          </CardHeader>
          <CardContent>
            <EmployeeDepartmentHistory transfers={employee.departmentHistory} />
          </CardContent>
        </Card>
      </div>
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>User account</CardTitle>
            <CardDescription>The sign-in account linked to this employee, if any.</CardDescription>
          </CardHeader>
          <CardContent>
            {employee.user ? (
              <DetailList
                columns={1}
                items={[
                  {
                    label: 'Username',
                    value: relatedRecord(
                      { id: employee.user.id, name: employee.user.username },
                      RECORD_PATHS.userAccount,
                      PERMISSIONS.usersView,
                    ),
                  },
                  {
                    label: 'Account',
                    value: employee.user.isActive ? (
                      <Badge variant="secondary">Active</Badge>
                    ) : (
                      <Badge variant="outline">Deactivated</Badge>
                    ),
                  },
                ]}
              />
            ) : (
              <p className="text-sm text-muted-foreground">No user account is linked to this employee.</p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Record</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              columns={1}
              items={[
                { label: 'Registered', value: formatDateTime(employee.createdAt) },
                { label: 'Last updated', value: formatDateTime(employee.updatedAt) },
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
