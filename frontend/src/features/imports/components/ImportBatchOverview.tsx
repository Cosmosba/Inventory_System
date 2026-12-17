import { DetailList } from '@/components/data-display/DetailList'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { getImportCategoryLabel } from '../formatting/importPresentation'
import { IMPORT_MAX_EXECUTION_ATTEMPTS } from '../rules/importLimits'
import type { ImportBatchSummary } from '../types/import.types'

/** The batch's recorded details and row counts, as the backend reports them. */
export function ImportBatchOverview({ batch }: { batch: ImportBatchSummary }) {
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Batch</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailList
            items={[
              { label: 'Import type', value: getImportCategoryLabel(batch.entityType) },
              { label: 'File', value: <span className="break-all">{batch.fileName}</span> },
              { label: 'Uploaded', value: formatDateTime(batch.createdAt) },
              { label: 'Uploaded by', value: batch.importedBy?.username, emptyText: 'Not recorded' },
              { label: 'Finished', value: batch.completedAt ? formatDateTime(batch.completedAt) : null, emptyText: 'Not finished' },
              {
                label: 'Import attempts',
                value: `${batch.executionAttempts} of ${IMPORT_MAX_EXECUTION_ATTEMPTS}`,
              },
            ]}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Rows</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailList
            columns={2}
            items={[
              { label: 'Rows in the file', value: formatCount(batch.totalRows) },
              { label: 'Imported', value: formatCount(batch.successfulRows) },
              {
                label: 'Failed',
                value: <span className={batch.failedRows > 0 ? 'font-medium text-destructive' : undefined}>{formatCount(batch.failedRows)}</span>,
              },
              { label: 'Skipped', value: formatCount(batch.skippedRows) },
              { label: 'Not imported yet', value: formatCount(batch.pendingRows) },
              {
                label: 'Processed',
                value: batch.progressPercent === null ? null : `${batch.progressPercent}%`,
                emptyText: 'Not started',
              },
            ]}
          />
        </CardContent>
      </Card>
    </div>
  )
}
