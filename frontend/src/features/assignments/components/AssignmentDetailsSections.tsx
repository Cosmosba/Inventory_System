import { Link } from 'react-router'
import { DetailList } from '@/components/data-display/DetailList'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { RECORD_PATHS } from '@/config/routePaths'
import { AssetConditionBadge, AssetStatusBadge, AssetTagValue } from '@/features/assets'
import { formatCalendarDate, formatDateTime } from '@/lib/formatting/dateFormatting'
import type { AssignmentPermissions } from '../hooks/useAssignmentPermissions'
import { isAssignmentOverdue } from '../rules/assignmentRules'
import type { Assignment } from '../types/assignment.types'
import { AssignmentRecipient } from './AssignmentRecipient'

function formatLocation(location: NonNullable<Assignment['location']>): string {
  return [location.name, location.building, location.room].filter(Boolean).join(' · ')
}

/** The body of an assignment's page: asset, recipient, assignment and return. */
export function AssignmentDetailsSections({
  assignment,
  permissions,
}: {
  assignment: Assignment
  permissions: AssignmentPermissions
}) {
  const overdue = isAssignmentOverdue(assignment)
  const preWrap = (text: string | null) => (text ? <span className="whitespace-pre-line">{text}</span> : null)
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Asset</CardTitle>
          <CardDescription>The status shown is the asset’s current status.</CardDescription>
        </CardHeader>
        <CardContent>
          <DetailList
            columns={1}
            items={[
              {
                label: 'Asset tag',
                value: permissions.viewAssets ? (
                  <Link to={RECORD_PATHS.asset(assignment.asset.id)} className="font-medium text-primary hover:underline">
                    <AssetTagValue assetTag={assignment.asset.assetTag} />
                  </Link>
                ) : (
                  <AssetTagValue assetTag={assignment.asset.assetTag} className="font-medium" />
                ),
              },
              { label: 'Asset name', value: assignment.asset.name },
              { label: 'Category', value: assignment.asset.category.name },
              { label: 'Current status', value: <AssetStatusBadge status={assignment.asset.status} /> },
            ]}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Assigned to</CardTitle>
          <CardDescription>
            Assets are assigned to employees. The department is the employee’s department when the asset was assigned.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <DetailList
            columns={1}
            items={[
              {
                label: 'Employee',
                value: <AssignmentRecipient assignment={assignment} linkEmployee={permissions.viewEmployees} showDepartment={false} />,
              },
              { label: 'Department at assignment', value: assignment.department?.name ?? null },
              { label: 'Location', value: assignment.location ? formatLocation(assignment.location) : null },
            ]}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Assignment</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailList
            columns={1}
            items={[
              { label: 'Assigned', value: formatDateTime(assignment.assignedAt) },
              { label: 'Recorded by', value: assignment.assignedBy?.username ?? null },
              {
                label: 'Expected return',
                value: assignment.expectedReturnDate ? (
                  <span>
                    {formatCalendarDate(assignment.expectedReturnDate)}
                    {overdue ? <span className="ml-2 text-amber-700 dark:text-amber-400">(overdue)</span> : null}
                  </span>
                ) : null,
              },
              { label: 'Notes', value: preWrap(assignment.notes) },
            ]}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Return</CardTitle>
          {!assignment.returnedAt ? <CardDescription>Not yet returned.</CardDescription> : null}
        </CardHeader>
        {assignment.returnedAt ? (
          <CardContent>
            <DetailList
              columns={1}
              items={[
                { label: 'Returned', value: formatDateTime(assignment.returnedAt) },
                { label: 'Return recorded by', value: assignment.returnedBy?.username ?? null },
                {
                  label: 'Condition on return',
                  value: assignment.returnCondition ? <AssetConditionBadge condition={assignment.returnCondition} /> : null,
                },
                { label: 'Return notes', value: preWrap(assignment.returnNotes) },
              ]}
            />
          </CardContent>
        ) : null}
      </Card>
    </div>
  )
}
