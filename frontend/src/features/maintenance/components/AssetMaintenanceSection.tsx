import { useState, type ReactNode } from 'react'
import { ArrowRight, Wrench } from 'lucide-react'
import { Link } from 'react-router'
import { ErrorState } from '@/components/feedback/ErrorState'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { RECORD_PATHS, ROUTE_PATHS, buildFilteredListPath } from '@/config/routePaths'
import type { AssetDetails } from '@/features/assets'
import { getErrorMessage } from '@/lib/api/apiError'
import { useMaintenancePermissions } from '../hooks/useMaintenancePermissions'
import { useAssetMaintenanceHistory } from '../hooks/useMaintenanceQueries'
import { canSendAssetForMaintenance, getMaintenanceBlockReason, isOpenMaintenance } from '../rules/maintenanceRules'
import { MaintenanceHistoryList } from './MaintenanceHistoryList'
import { ReportMaintenanceDialog } from './ReportMaintenanceDialog'

/**
 * The maintenance card on an asset's page: every maintenance record of the
 * asset (GET /api/maintenance/asset/:assetId) and the "report maintenance"
 * action. Shown only to users who may view maintenance.
 */
export function AssetMaintenanceSection({ asset }: { asset: AssetDetails }) {
  const permissions = useMaintenancePermissions()
  const history = useAssetMaintenanceHistory(asset.id, permissions.view)
  const [isReporting, setIsReporting] = useState(false)

  if (!permissions.view) return null

  const records = history.data ?? []
  const openRecord = records.find(isOpenMaintenance)
  const canReport = permissions.reportKnownAsset && canSendAssetForMaintenance(asset.status)
  const blockReason = permissions.reportKnownAsset ? getMaintenanceBlockReason(asset.status) : null

  let body: ReactNode
  if (history.isPending) {
    body = (
      <div className="space-y-3" aria-label="Loading maintenance history">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    )
  } else if (history.isError) {
    body = (
      <ErrorState
        title="The maintenance history could not be loaded"
        message={getErrorMessage(history.error)}
        onRetry={() => void history.refetch()}
      />
    )
  } else {
    body = <MaintenanceHistoryList records={records} />
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Maintenance</CardTitle>
        <CardDescription>
          {records.length > 0
            ? `Every maintenance record of this asset, most recently reported first (${records.length}).`
            : 'Every maintenance record of this asset, most recently reported first.'}
        </CardDescription>
        {canReport ? (
          <CardAction>
            <Button size="sm" variant="outline" onClick={() => setIsReporting(true)}>
              <Wrench aria-hidden />
              Report maintenance
            </Button>
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {openRecord ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
            This asset is under maintenance (
            <Link to={RECORD_PATHS.maintenance(openRecord.id)} className="font-medium underline">
              open record
            </Link>
            ). It returns to service when that record is resolved or cancelled.
          </p>
        ) : blockReason && asset.status !== 'UNDER_MAINTENANCE' ? (
          <p className="text-sm text-muted-foreground">{blockReason}</p>
        ) : null}
        {body}
        {records.length > 0 ? (
          <Link
            to={buildFilteredListPath(ROUTE_PATHS.maintenance, { assetId: asset.id })}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Open in the maintenance register
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        ) : null}
      </CardContent>
      {canReport ? (
        <ReportMaintenanceDialog
          open={isReporting}
          onOpenChange={setIsReporting}
          asset={{ id: asset.id, assetTag: asset.assetTag, name: asset.name, condition: asset.condition }}
        />
      ) : null}
    </Card>
  )
}
