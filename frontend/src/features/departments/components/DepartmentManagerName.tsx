import { Link } from 'react-router'
import { RECORD_PATHS } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { formatPersonName } from '@/lib/formatting/personNameFormatting'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import type { DepartmentManager } from '../types/department.types'

/** The manager's name, linking to the employee's page for users who can view employees. */
export function DepartmentManagerName({ manager }: { manager: DepartmentManager }) {
  const { can } = usePermissions()
  const name = formatPersonName(manager)
  if (!can(PERMISSIONS.employeesView)) return <>{name}</>
  return (
    <Link to={RECORD_PATHS.employee(manager.id)} className="font-medium text-primary hover:underline">
      {name}
    </Link>
  )
}
