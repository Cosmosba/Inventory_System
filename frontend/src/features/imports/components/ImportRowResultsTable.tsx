import { useMemo } from 'react'
import { Eye } from 'lucide-react'
import { useSearchParams } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable } from '@/components/data-table/PaginatedDataTable'
import { EmptyState } from '@/components/feedback/EmptyState'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { readListPage } from '@/hooks/useListQueryState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { formatRawCellValue, IMPORT_ROW_STATUS_PRESENTATION } from '../formatting/importPresentation'
import type { ImportPermissions } from '../hooks/useImportPermissions'
import { useImportBatchRows } from '../hooks/useImportQueries'
import { IMPORT_ROW_STATUSES, type ImportRow, type ImportRowStatus } from '../types/import.types'
import type { ImportRowSelection } from './ImportRowDetailsDialog'
import { ImportRowOutcome } from './ImportRowParts'
import { ImportRowStatusBadge } from './ImportStatusBadges'

const STATUS_PARAM = 'rowStatus'
const PAGE_PARAM = 'rowPage'
const ALL = 'all'

function toRowStatus(value: string | null): ImportRowStatus | '' {
  return value !== null && (IMPORT_ROW_STATUSES as readonly string[]).includes(value) ? (value as ImportRowStatus) : ''
}

/** The first few original values of a row, to recognise it in the list. */
function rowPreview(row: ImportRow): string {
  return Object.values(row.rawData)
    .map(formatRawCellValue)
    .filter((value) => value !== '')
    .slice(0, 3)
    .join(' · ')
}

interface ImportRowResultsTableProps {
  batchId: string
  entityType: string
  permissions: ImportPermissions
  onOpenRow: (selection: ImportRowSelection) => void
}

/**
 * The batch's rows from GET …/rows: paginated and filtered by the backend,
 * in row-number order. The row filter and page are kept in the URL.
 */
export function ImportRowResultsTable({ batchId, entityType, permissions, onOpenRow }: ImportRowResultsTableProps) {
  const [searchParams, setSearchParams] = useSearchParams()
  const status = toRowStatus(searchParams.get(STATUS_PARAM))
  const page = readListPage(searchParams.get(PAGE_PARAM))
  const query = useImportBatchRows(batchId, { status, page, pageSize: PAGE_SIZE_DEFAULT })

  const update = (changes: Record<string, string>) => {
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value)
          else next.delete(key)
        }
        return next
      },
      { replace: true },
    )
  }

  const columns = useMemo<DataTableColumn<ImportRow>[]>(
    () => [
      {
        id: 'row',
        header: 'Row',
        className: 'w-16',
        cell: (row) => <span className="font-medium tabular-nums">{row.rowNumber}</span>,
      },
      {
        id: 'values',
        header: 'Values in the file',
        className: 'hidden md:table-cell',
        cell: (row) => (
          <p className="line-clamp-2 max-w-72 text-sm break-words text-muted-foreground">{rowPreview(row) || '—'}</p>
        ),
      },
      {
        id: 'status',
        header: 'Result',
        cell: (row) => <ImportRowStatusBadge status={row.status} />,
      },
      {
        id: 'outcome',
        header: 'Details',
        className: 'hidden sm:table-cell',
        cell: (row) => (
          <div className="max-w-96">
            <ImportRowOutcome row={row} entityType={entityType} permissions={permissions} />
          </div>
        ),
      },
      {
        id: 'open',
        header: <span className="sr-only">Open</span>,
        className: 'w-12 text-right',
        cell: (row) => (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`View row ${row.rowNumber}`}
            onClick={() => onOpenRow({ rowId: row.id, rowNumber: row.rowNumber })}
          >
            <Eye aria-hidden />
          </Button>
        ),
      },
    ],
    [entityType, permissions, onOpenRow],
  )

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(row) => row.id}
      caption="Rows of the batch"
      onPageChange={(nextPage) => update({ [PAGE_PARAM]: nextPage > 1 ? String(nextPage) : '' })}
      toolbar={
        <Select
          value={status || ALL}
          onValueChange={(next) => update({ [STATUS_PARAM]: next === ALL ? '' : next, [PAGE_PARAM]: '' })}
        >
          <SelectTrigger aria-label="Filter rows by result" className="w-full bg-background sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All rows</SelectItem>
            {IMPORT_ROW_STATUSES.map((rowStatus) => (
              <SelectItem key={rowStatus} value={rowStatus}>
                {IMPORT_ROW_STATUS_PRESENTATION[rowStatus].label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      }
      emptyState={
        <EmptyState
          title={status ? 'No rows with this result' : 'This batch has no rows'}
          action={
            status ? (
              <Button variant="outline" onClick={() => update({ [STATUS_PARAM]: '', [PAGE_PARAM]: '' })}>
                Show all rows
              </Button>
            ) : undefined
          }
        />
      }
    />
  )
}
