import { useState } from 'react'
import { ArrowLeftRight, Boxes, ChartColumn, Monitor, Plus, ShoppingCart, Upload, UserPlus, Users, Wrench } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { Button } from '@/components/ui/button'
import { MODULE_PAGE_PATHS, RECORD_PATHS, ROUTE_PATHS, buildFilteredListPath } from '@/config/routePaths'
import { AssetFormDialog } from '@/features/assets'
import { AssignAssetDialog, useAssignmentPermissions } from '@/features/assignments'
import { usePermissions } from '@/features/auth'
import { EmployeeFormDialog } from '@/features/employees'
import { ReportMaintenanceDialog, useMaintenancePermissions } from '@/features/maintenance'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { useDashboardAccess } from '../hooks/useDashboardAccess'

type QuickDialog = 'registerAsset' | 'assignAsset' | 'addEmployee' | 'reportMaintenance' | null

/**
 * Shortcuts to built modules, each shown only with the permissions its page
 * or dialog needs. The create actions open the same dialogs as the module
 * pages, then open the new record.
 */
export function DashboardQuickActions() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const { canOpenModule } = useDashboardAccess()
  const assignmentPermissions = useAssignmentPermissions()
  const maintenancePermissions = useMaintenancePermissions()
  const [dialog, setDialog] = useState<QuickDialog>(null)

  // The same conditions as the module pages' own buttons.
  const canRegisterAsset =
    canOpenModule('assets') && can(PERMISSIONS.assetsRegister) && can(PERMISSIONS.assetCategoriesView)
  const canAssignAsset = canOpenModule('assignments') && assignmentPermissions.assignAnyAsset
  const canAddEmployee = canOpenModule('employees') && can(PERMISSIONS.employeesCreate)
  const canReportMaintenance = canOpenModule('maintenance') && maintenancePermissions.reportAnyAsset
  // Uploading needs imports.execute on top of the module's imports.view.
  const canStartImport = canOpenModule('imports') && can(PERMISSIONS.importsExecute)

  const links = [
    canOpenModule('assets') ? { label: 'Asset register', to: ROUTE_PATHS.assets, icon: Monitor } : null,
    canOpenModule('assignments')
      ? { label: 'Active assignments', to: buildFilteredListPath(ROUTE_PATHS.assignments, { state: 'open' }), icon: ArrowLeftRight }
      : null,
    canOpenModule('employees') ? { label: 'Employees', to: ROUTE_PATHS.employees, icon: Users } : null,
    canOpenModule('stock') ? { label: 'Stock', to: ROUTE_PATHS.stock, icon: Boxes } : null,
    canOpenModule('maintenance') ? { label: 'Maintenance', to: ROUTE_PATHS.maintenance, icon: Wrench } : null,
    canOpenModule('purchasing') ? { label: 'Purchasing', to: ROUTE_PATHS.purchasing, icon: ShoppingCart } : null,
    canOpenModule('reports') ? { label: 'Reports', to: ROUTE_PATHS.reports, icon: ChartColumn } : null,
  ].filter((entry) => entry !== null)

  if (!canRegisterAsset && !canAssignAsset && !canAddEmployee && !canReportMaintenance && !canStartImport && links.length === 0) return null

  const close = (open: boolean) => {
    if (!open) setDialog(null)
  }

  return (
    <section aria-label="Quick actions" className="flex flex-wrap gap-2">
      {canRegisterAsset ? (
        <Button onClick={() => setDialog('registerAsset')}>
          <Plus aria-hidden />
          Register asset
        </Button>
      ) : null}
      {canAssignAsset ? (
        <Button variant={canRegisterAsset ? 'outline' : 'default'} onClick={() => setDialog('assignAsset')}>
          <ArrowLeftRight aria-hidden />
          Assign asset
        </Button>
      ) : null}
      {canAddEmployee ? (
        <Button variant="outline" onClick={() => setDialog('addEmployee')}>
          <UserPlus aria-hidden />
          Add employee
        </Button>
      ) : null}
      {canReportMaintenance ? (
        <Button variant="outline" onClick={() => setDialog('reportMaintenance')}>
          <Wrench aria-hidden />
          Report maintenance
        </Button>
      ) : null}
      {canStartImport ? (
        <Button variant="outline" asChild>
          <Link to={MODULE_PAGE_PATHS.newImport}>
            <Upload aria-hidden />
            New import
          </Link>
        </Button>
      ) : null}
      {links.map((entry) => (
        <Button key={entry.to} variant="ghost" asChild>
          <Link to={entry.to}>
            <entry.icon aria-hidden />
            {entry.label}
          </Link>
        </Button>
      ))}

      {canRegisterAsset ? (
        <AssetFormDialog
          open={dialog === 'registerAsset'}
          onOpenChange={close}
          onSaved={(asset) => void navigate(RECORD_PATHS.asset(asset.id))}
        />
      ) : null}
      {canAssignAsset ? (
        <AssignAssetDialog
          open={dialog === 'assignAsset'}
          onOpenChange={close}
          onAssigned={(assignment) => void navigate(RECORD_PATHS.assignment(assignment.id))}
        />
      ) : null}
      {canAddEmployee ? (
        <EmployeeFormDialog
          open={dialog === 'addEmployee'}
          onOpenChange={close}
          onSaved={(employee) => void navigate(RECORD_PATHS.employee(employee.id))}
        />
      ) : null}
      {canReportMaintenance ? (
        <ReportMaintenanceDialog
          open={dialog === 'reportMaintenance'}
          onOpenChange={close}
          onReported={(record) => void navigate(RECORD_PATHS.maintenance(record.id))}
        />
      ) : null}
    </section>
  )
}
