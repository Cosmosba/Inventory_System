import { useCallback, useState } from 'react'
import { useParams } from 'react-router'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { ROUTE_PATHS } from '@/config/routePaths'
import { ImportBatchOverview } from '../components/ImportBatchOverview'
import { ImportExecutionPanel } from '../components/ImportExecutionPanel'
import { ImportRowDetailsDialog, type ImportRowSelection } from '../components/ImportRowDetailsDialog'
import { ImportRowResultsTable } from '../components/ImportRowResultsTable'
import { ImportBatchStatusBadge } from '../components/ImportStatusBadges'
import { ImportValidationReview } from '../components/ImportValidationReview'
import { getImportCategoryLabel } from '../formatting/importPresentation'
import { useImportPermissions } from '../hooks/useImportPermissions'
import { useImportBatchSummary, useImportValidation } from '../hooks/useImportQueries'

/** /imports/:batchId: one batch, its validation or import results, and the actions its state allows. */
export function ImportBatchDetailsPage() {
  const { batchId = '' } = useParams()
  const permissions = useImportPermissions()
  const query = useImportBatchSummary(batchId)
  const validation = useImportValidation(batchId)
  const [selectedRow, setSelectedRow] = useState<ImportRowSelection | null>(null)
  const openRow = useCallback((selection: ImportRowSelection) => setSelectedRow(selection), [])
  const batch = query.data

  // A validation is shown while the batch is still waiting to be imported; afterwards the rows show their results.
  const showValidation = batch?.status === 'PENDING' && validation !== undefined && validation.preview.batchId === batch.id

  return (
    <PageContainer width="wide">
      <BackLink to={ROUTE_PATHS.imports} label="Imports" />
      {!batch ? (
        <RecordLoadState query={query} recordLabel="import batch" backPath={ROUTE_PATHS.imports} backLabel="Back to imports" />
      ) : (
        <div className="space-y-6">
          <PageHeader
            title={batch.fileName}
            description={
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium text-foreground">{getImportCategoryLabel(batch.entityType)} import</span>
                <ImportBatchStatusBadge status={batch.status} />
              </span>
            }
          />
          <ImportExecutionPanel
            batch={batch}
            batchReadAt={query.dataUpdatedAt}
            isRefreshing={query.isFetching}
            onRefresh={() => void query.refetch()}
            mayExecute={permissions.execute}
            validation={validation}
          />
          <ImportBatchOverview batch={batch} />
          {showValidation ? (
            <ImportValidationReview key={validation.validatedAt} validation={validation} onOpenRow={openRow} />
          ) : (
            <section aria-labelledby="rows-heading" className="space-y-3">
              <h2 id="rows-heading" className="text-lg font-semibold">
                Rows
              </h2>
              <ImportRowResultsTable
                batchId={batch.id}
                entityType={batch.entityType}
                permissions={permissions}
                onOpenRow={openRow}
              />
            </section>
          )}
          <ImportRowDetailsDialog
            batchId={batch.id}
            entityType={batch.entityType}
            selection={selectedRow}
            permissions={permissions}
            onClose={() => setSelectedRow(null)}
          />
        </div>
      )}
    </PageContainer>
  )
}
