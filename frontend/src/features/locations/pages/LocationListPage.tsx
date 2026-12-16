import { useState } from 'react'
import { MapPin, Plus } from 'lucide-react'
import { useNavigate } from 'react-router'
import { TableSearchInput } from '@/components/data-table/TableSearchInput'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { RECORD_PATHS } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { DepartmentFilterCombobox } from '@/features/organisation-lookups'
import { useListQueryState } from '@/hooks/useListQueryState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { LocationFormDialog } from '../components/LocationFormDialog'
import { LocationTable } from '../components/LocationTable'
import { useLocationList } from '../hooks/useLocationList'
import type { Location } from '../types/location.types'

type DialogState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; location: Location }

/** Filters accepted by GET /api/locations besides search. */
const LOCATION_FILTER_KEYS = ['departmentId'] as const

/** /locations: search, filter by department and page through locations; add and edit them with permission. */
export function LocationListPage() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const canCreate = can(PERMISSIONS.locationsCreate)
  const canUpdate = can(PERMISSIONS.locationsUpdate)
  const canFilterByDepartment = can(PERMISSIONS.departmentsView)
  const listState = useListQueryState(LOCATION_FILTER_KEYS)
  const query = useLocationList({
    search: listState.search,
    departmentId: listState.filters.departmentId,
    page: listState.page,
    pageSize: PAGE_SIZE_DEFAULT,
  })
  const [dialog, setDialog] = useState<DialogState>({ mode: 'closed' })

  const addButton = canCreate ? (
    <Button onClick={() => setDialog({ mode: 'create' })}>
      <Plus aria-hidden />
      Add location
    </Button>
  ) : null

  const emptyState = listState.hasActiveFilters ? (
    <EmptyState
      title="No locations match"
      description="No location matches the current search and filters."
      action={
        <Button variant="outline" onClick={listState.clearFilters}>
          Clear search and filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={MapPin}
      title="No locations yet"
      description={canCreate ? 'Add the offices, rooms and stores where employees work and assets are kept.' : undefined}
      action={addButton}
    />
  )

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Locations"
        description="Physical places where employees work and assets are kept."
        actions={addButton}
      />
      <LocationTable
        query={query}
        toolbar={
          <>
            <TableSearchInput
              value={listState.search}
              onSearchChange={listState.setSearch}
              label="Search by name, building or room"
            />
            {canFilterByDepartment ? (
              <DepartmentFilterCombobox
                value={listState.filters.departmentId}
                onChange={(departmentId) => listState.setFilter('departmentId', departmentId)}
                className="sm:w-60"
              />
            ) : null}
          </>
        }
        emptyState={emptyState}
        onPageChange={listState.setPage}
        onEdit={canUpdate ? (location) => setDialog({ mode: 'edit', location }) : undefined}
      />
      <LocationFormDialog
        open={dialog.mode !== 'closed'}
        onOpenChange={(open) => {
          if (!open) setDialog({ mode: 'closed' })
        }}
        location={dialog.mode === 'edit' ? dialog.location : undefined}
        onSaved={(saved) => {
          if (dialog.mode === 'create') void navigate(RECORD_PATHS.location(saved.id))
        }}
      />
    </PageContainer>
  )
}
