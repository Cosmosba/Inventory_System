import { useMemo, type ReactNode } from 'react'
import { Eye, Monitor, Undo2 } from 'lucide-react'
import { Link } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { RowActionsMenu, type RowAction } from '@/components/data-table/RowActionsMenu'
import { RECORD_PATHS } from '@/config/routePaths'
import { AssetTagValue } from '@/features/assets'
import { formatCalendarDate, formatDate } from '@/lib/formatting/dateFormatting'
import type { AssignmentPermissions } from '../hooks/useAssignmentPermissions'
import { isOpenAssignment } from '../rules/assignmentRules'
import type { Assignment } from '../types/assignment.types'
import { AssignmentRecipient } from './AssignmentRecipient'
import { AssignmentStateBadge } from './AssignmentStateBadge'

interface AssignmentTableProps {
  query: PaginatedListQuery<Assignment>
  toolbar: ReactNode
  emptyState: ReactNode
  onPageChange: (page: number) => void
  permissions: AssignmentPermissions
  onReturn: (assignment: Assignment) => void
}

const none = <span className="text-muted-foreground">—</span>

export function AssignmentTable({ query, toolbar, emptyState, onPageChange, permissions, onReturn }: AssignmentTableProps) {
  const columns = useMemo<DataTableColumn<Assignment>[]>(
    () => [
      {
        id: 'asset',
        header: 'Asset',
        cell: (assignment) => (
          <div className="min-w-0 max-w-64">
            <Link
              to={RECORD_PATHS.assignment(assignment.id)}
              aria-label={`${assignment.asset.assetTag} assignment`}
              className="font-medium text-foreground hover:text-primary hover:underline"
            >
              <AssetTagValue assetTag={assignment.asset.assetTag} />
            </Link>
            <p className="truncate text-sm">{assignment.asset.name}</p>
            <p className="truncate text-xs text-muted-foreground">{assignment.asset.category.name}</p>
          </div>
        ),
      },
      {
        id: 'recipient',
        header: 'Assigned to',
        cell: (assignment) => (
          <div className="max-w-60">
            <AssignmentRecipient assignment={assignment} linkEmployee={permissions.viewEmployees} />
          </div>
        ),
      },
      {
        id: 'assigned',
        header: 'Assigned',
        className: 'hidden md:table-cell',
        cell: (assignment) => (
          <div className="whitespace-nowrap">
            <p>{formatDate(assignment.assignedAt)}</p>
            {assignment.assignedBy ? (
              <p className="text-xs text-muted-foreground">by {assignment.assignedBy.username}</p>
            ) : null}
          </div>
        ),
      },
      {
        id: 'expectedReturn',
        header: 'Expected return',
        className: 'hidden lg:table-cell',
        cell: (assignment) =>
          assignment.expectedReturnDate ? (
            <span className="whitespace-nowrap">{formatCalendarDate(assignment.expectedReturnDate)}</span>
          ) : (
            none
          ),
      },
      {
        id: 'state',
        header: 'Status',
        cell: (assignment) => (
          <div className="flex flex-col items-start gap-1">
            <AssignmentStateBadge assignment={assignment} />
            {assignment.returnedAt ? (
              <span className="text-xs whitespace-nowrap text-muted-foreground">{formatDate(assignment.returnedAt)}</span>
            ) : null}
          </div>
        ),
      },
      {
        id: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (assignment) => {
          const actions: RowAction[] = [
            { id: 'view', label: 'View assignment', icon: Eye, to: RECORD_PATHS.assignment(assignment.id) },
          ]
          if (permissions.viewAssets) {
            actions.push({ id: 'asset', label: 'View asset', icon: Monitor, to: RECORD_PATHS.asset(assignment.asset.id) })
          }
          if (permissions.return && isOpenAssignment(assignment)) {
            actions.push({ id: 'return', label: 'Return asset', icon: Undo2, onSelect: () => onReturn(assignment) })
          }
          return <RowActionsMenu label={`Actions for the ${assignment.asset.assetTag} assignment`} actions={actions} />
        },
      },
    ],
    [permissions, onReturn],
  )

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(assignment) => assignment.id}
      caption="Assignments"
      toolbar={toolbar}
      emptyState={emptyState}
      onPageChange={onPageChange}
    />
  )
}
