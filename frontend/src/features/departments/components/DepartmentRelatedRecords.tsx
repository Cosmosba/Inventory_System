import type { LucideIcon } from 'lucide-react'
import { ArrowRight, MapPin, Users } from 'lucide-react'
import { Link } from 'react-router'
import { ROUTE_PATHS, buildFilteredListPath } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { PERMISSIONS, type PermissionName } from '@/lib/permissions/permissionNames'
import type { DepartmentDetails } from '../types/department.types'

interface RelatedRecordRowProps {
  icon: LucideIcon
  label: string
  count: number
  /** Link to the list filtered by this department; shown only with the list's view permission. */
  listPath: string
  permission: PermissionName
}

const numberFormat = new Intl.NumberFormat()

function RelatedRecordRow({ icon: Icon, label, count, listPath, permission }: RelatedRecordRowProps) {
  const { can } = usePermissions()
  return (
    <li className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
        <Icon className="size-4" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-muted-foreground">{label}</p>
        <p className="text-lg font-semibold">{numberFormat.format(count)}</p>
      </div>
      {can(permission) && count > 0 ? (
        <Link
          to={listPath}
          className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          aria-label={`View ${label.toLowerCase()} in this department`}
        >
          View
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      ) : null}
    </li>
  )
}

/** Employee and location counts from GET /api/departments/:id, linking to the filtered lists. */
export function DepartmentRelatedRecords({ department }: { department: DepartmentDetails }) {
  return (
    <ul className="divide-y">
      <RelatedRecordRow
        icon={Users}
        label="Employees"
        count={department._count.employees}
        listPath={buildFilteredListPath(ROUTE_PATHS.employees, { departmentId: department.id })}
        permission={PERMISSIONS.employeesView}
      />
      <RelatedRecordRow
        icon={MapPin}
        label="Locations"
        count={department._count.locations}
        listPath={buildFilteredListPath(ROUTE_PATHS.locations, { departmentId: department.id })}
        permission={PERMISSIONS.locationsView}
      />
    </ul>
  )
}
