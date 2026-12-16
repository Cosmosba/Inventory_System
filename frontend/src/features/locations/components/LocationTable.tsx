import { useMemo, type ReactNode } from 'react'
import { Eye, Pencil } from 'lucide-react'
import { Link } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { RowActionsMenu, type RowAction } from '@/components/data-table/RowActionsMenu'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatDate } from '@/lib/formatting/dateFormatting'
import type { Location } from '../types/location.types'
import { formatLocationPlace } from '../formatting/locationPlaceFormatting'

interface LocationTableProps {
  query: PaginatedListQuery<Location>
  toolbar: ReactNode
  emptyState: ReactNode
  onPageChange: (page: number) => void
  /** Present only when the user may edit locations. */
  onEdit?: (location: Location) => void
}

const notRecorded = <span className="text-muted-foreground">—</span>

export function LocationTable({ query, toolbar, emptyState, onPageChange, onEdit }: LocationTableProps) {
  const columns = useMemo<DataTableColumn<Location>[]>(
    () => [
      {
        id: 'name',
        header: 'Location',
        cell: (location) => {
          const place = formatLocationPlace(location)
          return (
            <div className="min-w-0">
              <Link
                to={RECORD_PATHS.location(location.id)}
                className="font-medium text-foreground hover:text-primary hover:underline"
              >
                {location.name}
              </Link>
              {place ? <p className="text-xs text-muted-foreground md:hidden">{place}</p> : null}
            </div>
          )
        },
      },
      {
        id: 'building',
        header: 'Building',
        className: 'hidden md:table-cell',
        cell: (location) => location.building ?? notRecorded,
      },
      {
        id: 'room',
        header: 'Room',
        className: 'hidden md:table-cell',
        cell: (location) => location.room ?? notRecorded,
      },
      {
        id: 'department',
        header: 'Department',
        className: 'hidden sm:table-cell',
        cell: (location) => location.department?.name ?? <span className="text-muted-foreground">None</span>,
      },
      {
        id: 'updated',
        header: 'Last updated',
        className: 'hidden xl:table-cell',
        cell: (location) => <span className="text-muted-foreground">{formatDate(location.updatedAt)}</span>,
      },
      {
        id: 'actions',
        header: <span className="sr-only">Actions</span>,
        className: 'w-12 text-right',
        cell: (location) => {
          const actions: RowAction[] = [
            { id: 'view', label: 'View details', icon: Eye, to: RECORD_PATHS.location(location.id) },
          ]
          if (onEdit) actions.push({ id: 'edit', label: 'Edit', icon: Pencil, onSelect: () => onEdit(location) })
          return <RowActionsMenu label={`Actions for ${location.name}`} actions={actions} />
        },
      },
    ],
    [onEdit],
  )

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(location) => location.id}
      caption="Locations"
      toolbar={toolbar}
      emptyState={emptyState}
      onPageChange={onPageChange}
    />
  )
}
