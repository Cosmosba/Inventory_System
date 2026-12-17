import { useMemo, type ReactNode } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { Link } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { getImportCategoryLabel } from '../formatting/importPresentation'
import type { ImportBatch } from '../types/import.types'
import { ImportBatchStatusBadge } from './ImportStatusBadges'

interface ImportBatchTableProps {
  query: PaginatedListQuery<ImportBatch>
  toolbar: ReactNode
  emptyState: ReactNode
  onPageChange: (page: number) => void
}

const none = <span className="text-muted-foreground">—</span>

/** The import register: every batch, newest first. Historical batches are listed as recorded. */
export function ImportBatchTable({ query, toolbar, emptyState, onPageChange }: ImportBatchTableProps) {
  const columns = useMemo<DataTableColumn<ImportBatch>[]>(
    () => [
      {
        id: 'file',
        header: 'File',
        cell: (batch) => (
          <div className="flex min-w-0 max-w-72 items-start gap-2">
            <FileSpreadsheet className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
            <div className="min-w-0">
              <Link
                to={RECORD_PATHS.importBatch(batch.id)}
                aria-label={`${batch.fileName}, uploaded ${formatDateTime(batch.createdAt)}`}
                className="block truncate font-medium text-foreground hover:text-primary hover:underline"
                title={batch.fileName}
              >
                {batch.fileName}
              </Link>
              <p className="truncate text-xs text-muted-foreground">{getImportCategoryLabel(batch.entityType)}</p>
            </div>
          </div>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        cell: (batch) => (
          <div className="flex flex-col items-start gap-1">
            <ImportBatchStatusBadge status={batch.status} />
            <span className="text-xs whitespace-nowrap text-muted-foreground sm:hidden">{formatDateTime(batch.createdAt)}</span>
          </div>
        ),
      },
      {
        id: 'rows',
        header: <span className="block text-right">Rows</span>,
        className: 'hidden text-right md:table-cell',
        cell: (batch) => <span className="tabular-nums">{formatCount(batch.totalRows)}</span>,
      },
      {
        id: 'imported',
        header: <span className="block text-right">Imported</span>,
        className: 'hidden text-right md:table-cell',
        cell: (batch) => <span className="tabular-nums">{formatCount(batch.successfulRows)}</span>,
      },
      {
        id: 'failed',
        header: <span className="block text-right">Failed</span>,
        className: 'hidden text-right md:table-cell',
        cell: (batch) =>
          batch.failedRows > 0 ? (
            <span className="font-medium text-destructive tabular-nums">{formatCount(batch.failedRows)}</span>
          ) : (
            <span className="tabular-nums">0</span>
          ),
      },
      {
        id: 'uploaded',
        header: 'Uploaded',
        className: 'hidden sm:table-cell',
        cell: (batch) => (
          <div className="whitespace-nowrap">
            <p>{formatDateTime(batch.createdAt)}</p>
            <p className="text-xs text-muted-foreground">{batch.importedBy ? `by ${batch.importedBy.username}` : 'User not recorded'}</p>
          </div>
        ),
      },
      {
        id: 'completed',
        header: 'Finished',
        className: 'hidden lg:table-cell',
        cell: (batch) => (batch.completedAt ? <span className="whitespace-nowrap">{formatDateTime(batch.completedAt)}</span> : none),
      },
    ],
    [],
  )

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(batch) => batch.id}
      caption="Import batches"
      toolbar={toolbar}
      emptyState={emptyState}
      onPageChange={onPageChange}
    />
  )
}
