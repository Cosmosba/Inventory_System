import { useMemo, type ReactNode } from 'react'
import { Eye, Pencil } from 'lucide-react'
import { Link } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { RowActionsMenu, type RowAction } from '@/components/data-table/RowActionsMenu'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatDate } from '@/lib/formatting/dateFormatting'
import { formatPersonName } from '@/lib/formatting/personNameFormatting'
import type { Department } from '../types/department.types'

interface DepartmentTableProps {
  query: PaginatedListQuery<Department>
  toolbar: ReactNode
  emptyState: ReactNode
  onPageChange: (page: number) => void
  /** Present only when the user may edit departments. */
  onEdit?: (department: Department) => void
}

export function DepartmentTable({ query, toolbar, emptyState, onPageChange, onEdit }: DepartmentTableProps) {
  const columns = useMemo<DataTableColumn<Department>[]>(
    () => [
      {
        id: 'name',
        header: 'Department',
        cell: (department) => (
          <div className="min-w-0">
            <Link
              to={RECORD_PATHS.department(department.id)}
              className="font-medium text-foreground hover:text-primary hover:underline"
            >
              {department.name}
            </Link>
            <p className="font-mono text-xs text-muted-foreground sm:hidden">{department.code}</p>
          </div>
        ),
      },
      {
        id: 'code',
        header: 'Code',
        className: 'hidden sm:table-cell',
        cell: (department) => <span className="font-mono text-xs">{department.code}</span>,
      },
      {
        id: 'manager',
        header: 'Manager',
        className: 'hidden md:table-cell',
        cell: (department) =>
          department.manager ? (
            formatPersonName(department.manager)
          ) : (
            <span className="text-muted-foreground">Not assigned</span>
          ),
      },
      {
        id: 'updated',
        header: 'Last updated',
        className: 'hidden lg:table-cell',
        cell: (department) => <span className="text-muted-foreground">{formatDate(department.updatedAt)}</span>,
      },
      {
        id: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (department) => {
          const actions: RowAction[] = [
            { id: 'view', label: 'View details', icon: Eye, to: RECORD_PATHS.department(department.id) },
          ]
          if (onEdit) actions.push({ id: 'edit', label: 'Edit', icon: Pencil, onSelect: () => onEdit(department) })
          return <RowActionsMenu label={`Actions for ${department.name}`} actions={actions} />
        },
      },
    ],
    [onEdit],
  )

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(department) => department.id}
      caption="Departments"
      toolbar={toolbar}
      emptyState={emptyState}
      onPageChange={onPageChange}
    />
  )
}
