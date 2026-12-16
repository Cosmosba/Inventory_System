import type { ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utilities/classNames'

export interface DataTableColumn<TRow> {
  id: string
  header: ReactNode
  cell: (row: TRow) => ReactNode
  /** Applied to both the header and body cells of the column (e.g. widths, alignment). */
  className?: string
}

interface DataTableProps<TRow> {
  columns: readonly DataTableColumn<TRow>[]
  rows: readonly TRow[]
  getRowId: (row: TRow) => string
  /** Describes the table for screen readers (visually hidden). */
  caption: string
  isLoading?: boolean
  /** Number of placeholder rows while loading. */
  loadingRowCount?: number
  /** Rendered in place of the body when there are no rows (and not loading). */
  emptyState?: ReactNode
  onRowClick?: (row: TRow) => void
}

/**
 * A presentational table for lists from the API. Data fetching, sorting and
 * pagination state belong to the feature; this component only renders.
 */
export function DataTable<TRow>({
  columns,
  rows,
  getRowId,
  caption,
  isLoading = false,
  loadingRowCount = 5,
  emptyState,
  onRowClick,
}: DataTableProps<TRow>) {
  const showEmpty = !isLoading && rows.length === 0

  return (
    <Table>
      <TableCaption className="sr-only">{caption}</TableCaption>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {columns.map((column) => (
            <TableHead key={column.id} className={cn('h-10 bg-muted/60 text-xs font-medium uppercase tracking-wide text-muted-foreground', column.className)}>
              {column.header}
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody aria-busy={isLoading || undefined}>
        {isLoading
          ? Array.from({ length: loadingRowCount }, (_, rowIndex) => (
              <TableRow key={`loading-${rowIndex}`} className="hover:bg-transparent">
                {columns.map((column) => (
                  <TableCell key={column.id} className={column.className}>
                    <Skeleton className="h-4 w-full max-w-40" />
                  </TableCell>
                ))}
              </TableRow>
            ))
          : rows.map((row) => (
              <TableRow
                key={getRowId(row)}
                onClick={onRowClick ? () => onRowClick(row) : undefined}
                className={onRowClick ? 'cursor-pointer' : undefined}
              >
                {columns.map((column) => (
                  <TableCell key={column.id} className={column.className}>
                    {column.cell(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
        {showEmpty ? (
          <TableRow className="hover:bg-transparent">
            <TableCell colSpan={columns.length} className="p-0">
              {emptyState ?? <p className="py-10 text-center text-sm text-muted-foreground">No records found.</p>}
            </TableCell>
          </TableRow>
        ) : null}
      </TableBody>
    </Table>
  )
}
