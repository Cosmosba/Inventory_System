import { FileSpreadsheet, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { DateRangeFilter } from '@/components/forms/DateRangeFilter'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { MODULE_PAGE_PATHS } from '@/config/routePaths'
import { useListQueryState } from '@/hooks/useListQueryState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { ImportBatchStatusFilter, ImportCategoryFilter } from '../components/ImportBatchListFilters'
import { ImportBatchTable } from '../components/ImportBatchTable'
import { isImportCategory } from '../formatting/importPresentation'
import { useImportPermissions } from '../hooks/useImportPermissions'
import { useImportBatchList } from '../hooks/useImportQueries'
import { IMPORT_BATCH_STATUSES, type ImportBatchStatus } from '../types/import.types'

/** Filters accepted by GET /api/imports/batches (there is no text search). */
const IMPORT_FILTER_KEYS = ['entityType', 'status', 'createdFrom', 'createdTo'] as const
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

function toStatus(value: string): ImportBatchStatus | '' {
  return (IMPORT_BATCH_STATUSES as readonly string[]).includes(value) ? (value as ImportBatchStatus) : ''
}

/** /imports: every import batch, newest first. Batches are a permanent record: none can be edited or deleted. */
export function ImportBatchListPage() {
  const permissions = useImportPermissions()
  const listState = useListQueryState(IMPORT_FILTER_KEYS)
  const entityType = isImportCategory(listState.filters.entityType) ? listState.filters.entityType : ''
  const status = toStatus(listState.filters.status)
  const createdFrom = ISO_DATE.test(listState.filters.createdFrom) ? listState.filters.createdFrom : ''
  const createdTo = ISO_DATE.test(listState.filters.createdTo) ? listState.filters.createdTo : ''
  const query = useImportBatchList({
    entityType,
    status,
    createdFrom,
    createdTo,
    page: listState.page,
    pageSize: PAGE_SIZE_DEFAULT,
  })

  const newImportButton = permissions.execute ? (
    <Button asChild>
      <Link to={MODULE_PAGE_PATHS.newImport}>
        <Upload aria-hidden />
        New import
      </Link>
    </Button>
  ) : null

  const emptyState = listState.hasActiveFilters ? (
    <EmptyState
      title="No import batches match"
      description="No batch matches the current filters."
      action={
        <Button variant="outline" onClick={listState.clearFilters}>
          Clear filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={FileSpreadsheet}
      title="No imports yet"
      description={permissions.execute ? 'Upload an Excel workbook to add records in bulk.' : undefined}
      action={newImportButton}
    />
  )

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Imports"
        description="Excel workbooks uploaded to add records in bulk, with the result of each row. Batches are kept as a record and cannot be edited or deleted."
        actions={newImportButton}
      />
      <ImportBatchTable
        query={query}
        emptyState={emptyState}
        onPageChange={listState.setPage}
        toolbar={
          <>
            <ImportCategoryFilter
              value={entityType}
              onChange={(next) => listState.setFilter('entityType', next)}
              className="sm:w-48"
            />
            <ImportBatchStatusFilter value={status} onChange={(next) => listState.setFilter('status', next)} className="sm:w-48" />
            <DateRangeFilter
              from={createdFrom}
              to={createdTo}
              fromLabel="Uploaded from"
              toLabel="Uploaded to"
              onChange={(key, value) => listState.setFilter(key === 'from' ? 'createdFrom' : 'createdTo', value)}
            />
          </>
        }
      />
    </PageContainer>
  )
}
