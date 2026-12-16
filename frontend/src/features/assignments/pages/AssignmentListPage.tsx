import { useCallback, useState } from 'react'
import { ArrowLeftRight, UserPlus } from 'lucide-react'
import { useNavigate } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { RECORD_PATHS } from '@/config/routePaths'
import { EmployeeFilterCombobox } from '@/features/organisation-lookups'
import { useListQueryState } from '@/hooks/useListQueryState'
import { useListSortState, type ListSort } from '@/hooks/useListSortState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { isRealCalendarDate } from '@/lib/forms/calendarDateValidation'
import { AssignAssetDialog } from '../components/AssignAssetDialog'
import { AssignmentReturnDialogHost } from '../components/AssignmentActionDialogs'
import { AssignmentAssetFilterCombobox } from '../components/AssignmentAssetCombobox'
import {
  AssignmentDateRangeFilter,
  AssignmentSortSelect,
  AssignmentStateFilter,
} from '../components/AssignmentListFilters'
import { AssignmentTable } from '../components/AssignmentTable'
import { useAssignmentPermissions } from '../hooks/useAssignmentPermissions'
import { useAssignmentList } from '../hooks/useAssignmentQueries'
import type { Assignment, AssignmentState } from '../types/assignment.types'

/** Filters accepted by GET /api/assignments. It has no text search. */
const ASSIGNMENT_FILTER_KEYS = ['state', 'assetId', 'employeeId', 'dateFrom', 'dateTo'] as const
/** The backend orders assignments by assignment date only. */
const ASSIGNMENT_SORT_FIELDS = ['assignedAt'] as const
const DEFAULT_ASSIGNMENT_SORT: ListSort<'assignedAt'> = { sortBy: 'assignedAt', sortOrder: 'desc' }

function toAssignmentState(value: string): AssignmentState | '' {
  return value === 'open' || value === 'returned' ? value : ''
}

/** A date from the URL, sent only when it is a real date (the backend rejects anything else). */
function toDateFilter(value: string): string {
  return isRealCalendarDate(value) ? value : ''
}

/** /assignments: who holds which asset, now and in the past. */
export function AssignmentListPage() {
  const navigate = useNavigate()
  const permissions = useAssignmentPermissions()
  const listState = useListQueryState(ASSIGNMENT_FILTER_KEYS)
  const sortState = useListSortState(listState.setListParams, ASSIGNMENT_SORT_FIELDS, DEFAULT_ASSIGNMENT_SORT)
  const state = toAssignmentState(listState.filters.state)
  const dateFrom = toDateFilter(listState.filters.dateFrom)
  const dateTo = toDateFilter(listState.filters.dateTo)
  const query = useAssignmentList({
    state,
    assetId: listState.filters.assetId,
    employeeId: listState.filters.employeeId,
    dateFrom,
    dateTo,
    sortOrder: sortState.sortOrder,
    page: listState.page,
    pageSize: PAGE_SIZE_DEFAULT,
  })
  const [isAssigning, setIsAssigning] = useState(false)
  const [returning, setReturning] = useState<Assignment | null>(null)
  const openReturn = useCallback((assignment: Assignment) => setReturning(assignment), [])

  const assignButton = permissions.assignAnyAsset ? (
    <Button onClick={() => setIsAssigning(true)}>
      <UserPlus aria-hidden />
      Assign asset
    </Button>
  ) : null

  const emptyState = listState.hasActiveFilters ? (
    <EmptyState
      title="No assignments match"
      description="No assignment matches the current filters."
      action={
        <Button variant="outline" onClick={listState.clearFilters}>
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={ArrowLeftRight}
      title="No assignments yet"
      description={
        permissions.assignAnyAsset ? 'Assign an available asset to an employee to record who holds it.' : undefined
      }
      action={assignButton}
    />
  )

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Assignments"
        description="Which employee holds which asset, and the history of past assignments and returns."
        actions={assignButton}
      />
      <AssignmentTable
        query={query}
        toolbar={
          <>
            <AssignmentStateFilter
              value={state}
              onChange={(next) => listState.setFilter('state', next)}
              className="sm:w-44"
            />
            {permissions.viewEmployees ? (
              <EmployeeFilterCombobox
                value={listState.filters.employeeId}
                onChange={(employeeId) => listState.setFilter('employeeId', employeeId)}
                className="sm:w-56"
              />
            ) : null}
            {permissions.viewAssets ? (
              <AssignmentAssetFilterCombobox
                value={listState.filters.assetId}
                onChange={(assetId) => listState.setFilter('assetId', assetId)}
                className="sm:w-56"
              />
            ) : null}
            <AssignmentDateRangeFilter
              from={dateFrom}
              to={dateTo}
              onChange={(key, value) => {
                // Partial input in a date field reads as ''; only complete dates are written.
                if (value === '' || isRealCalendarDate(value)) listState.setFilter(key, value)
              }}
            />
            <AssignmentSortSelect
              value={sortState.sortOrder}
              onChange={(sortOrder) => sortState.setSort({ sortBy: 'assignedAt', sortOrder })}
              className="sm:w-52"
            />
          </>
        }
        emptyState={emptyState}
        onPageChange={listState.setPage}
        permissions={permissions}
        onReturn={openReturn}
      />
      {permissions.assignAnyAsset ? (
        <AssignAssetDialog
          open={isAssigning}
          onOpenChange={setIsAssigning}
          onAssigned={(assignment) => void navigate(RECORD_PATHS.assignment(assignment.id))}
        />
      ) : null}
      <AssignmentReturnDialogHost assignment={returning} onClose={() => setReturning(null)} />
    </PageContainer>
  )
}
