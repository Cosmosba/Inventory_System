import { Link } from 'react-router'
import { RECORD_PATHS } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { formatDate } from '@/lib/formatting/dateFormatting'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { formatAssigneeName } from '../formatting/assetValueFormatting'
import type { AssetPastAssignment } from '../types/asset.types'

/**
 * Completed assignments returned with the asset's details: the backend
 * includes the five most recent returned assignments, newest first. The
 * current (open) assignment is shown separately as the current holder.
 */
export function AssetAssignmentHistory({ assignments }: { assignments: readonly AssetPastAssignment[] }) {
  const { can } = usePermissions()
  if (assignments.length === 0) {
    return <p className="text-sm text-muted-foreground">No completed assignments are recorded for this asset.</p>
  }
  return (
    <ol className="divide-y">
      {assignments.map((assignment) => (
        <li key={assignment.id} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
          <span className="text-sm font-medium">
            {can(PERMISSIONS.employeesView) ? (
              <Link to={RECORD_PATHS.employee(assignment.employee.id)} className="text-primary hover:underline">
                {formatAssigneeName(assignment.employee)}
              </Link>
            ) : (
              formatAssigneeName(assignment.employee)
            )}
          </span>
          <span className="text-xs text-muted-foreground">
            {formatDate(assignment.assignedAt)} – {formatDate(assignment.returnedAt)}
          </span>
        </li>
      ))}
    </ol>
  )
}
