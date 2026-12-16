import { useMemo, type ReactNode } from 'react'
import { ArrowRightLeft, Eye, Pencil, UserCheck } from 'lucide-react'
import { Link } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { RowActionsMenu, type RowAction } from '@/components/data-table/RowActionsMenu'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatPersonNameLastFirst } from '@/lib/formatting/personNameFormatting'
import type { Employee } from '../types/employee.types'
import type { EmployeeActionKind } from './EmployeeActionDialogs'
import { EmployeeNumberValue } from './EmployeeNumberValue'
import { EmployeeStatusBadge } from './EmployeeStatusBadge'

interface EmployeeTableProps {
  query: PaginatedListQuery<Employee>
  toolbar: ReactNode
  emptyState: ReactNode
  onPageChange: (page: number) => void
  /** Actions the user may perform; others are not offered. */
  allowedActions: Record<EmployeeActionKind, boolean>
  onAction: (kind: EmployeeActionKind, employee: Employee) => void
}

const none = <span className="text-muted-foreground">—</span>

export function EmployeeTable({
  query,
  toolbar,
  emptyState,
  onPageChange,
  allowedActions,
  onAction,
}: EmployeeTableProps) {
  const columns = useMemo<DataTableColumn<Employee>[]>(
    () => [
      {
        id: 'name',
        header: 'Employee',
        cell: (employee) => (
          <div className="min-w-0 max-w-64">
            <Link
              to={RECORD_PATHS.employee(employee.id)}
              className="font-medium text-foreground hover:text-primary hover:underline"
            >
              {formatPersonNameLastFirst(employee)}
            </Link>
            <p className="truncate text-xs text-muted-foreground">{employee.email}</p>
          </div>
        ),
      },
      {
        id: 'employeeNumber',
        header: 'Employee no.',
        className: 'hidden md:table-cell',
        cell: (employee) => <EmployeeNumberValue employeeNumber={employee.employeeNumber} />,
      },
      {
        id: 'department',
        header: 'Department',
        className: 'hidden lg:table-cell',
        cell: (employee) => employee.department?.name ?? none,
      },
      {
        id: 'jobTitle',
        header: 'Job title',
        className: 'hidden xl:table-cell',
        cell: (employee) => employee.jobTitle ?? none,
      },
      {
        id: 'status',
        header: 'Status',
        cell: (employee) => <EmployeeStatusBadge status={employee.status} />,
      },
      {
        id: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (employee) => {
          const actions: RowAction[] = [
            { id: 'view', label: 'View details', icon: Eye, to: RECORD_PATHS.employee(employee.id) },
          ]
          if (allowedActions.edit) {
            actions.push({ id: 'edit', label: 'Edit details', icon: Pencil, onSelect: () => onAction('edit', employee) })
          }
          if (allowedActions.status) {
            actions.push({
              id: 'status',
              label: 'Change status',
              icon: UserCheck,
              onSelect: () => onAction('status', employee),
            })
          }
          if (allowedActions.transfer) {
            actions.push({
              id: 'transfer',
              label: 'Transfer department',
              icon: ArrowRightLeft,
              onSelect: () => onAction('transfer', employee),
            })
          }
          return <RowActionsMenu label={`Actions for ${formatPersonNameLastFirst(employee)}`} actions={actions} />
        },
      },
    ],
    [allowedActions, onAction],
  )

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(employee) => employee.id}
      caption="Employees"
      toolbar={toolbar}
      emptyState={emptyState}
      onPageChange={onPageChange}
    />
  )
}
