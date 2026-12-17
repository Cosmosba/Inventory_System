import { useState } from 'react'
import { CheckCircle2, Pencil, Play, XCircle } from 'lucide-react'
import { useParams } from 'react-router'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { ROUTE_PATHS } from '@/config/routePaths'
import { MaintenanceActionDialogs, type MaintenanceActionState } from '../components/MaintenanceActionDialogs'
import { MaintenanceDetailsSections } from '../components/MaintenanceDetailsSections'
import { MaintenanceStatusBadge } from '../components/MaintenanceStatusBadge'
import { useMaintenancePermissions, type MaintenancePermissions } from '../hooks/useMaintenancePermissions'
import { useMaintenanceRecord } from '../hooks/useMaintenanceQueries'
import { getAvailableMaintenanceActions } from '../rules/maintenanceRules'
import type { MaintenanceRecord } from '../types/maintenance.types'

/** /maintenance/:maintenanceId */
export function MaintenanceDetailsPage() {
  const { maintenanceId = '' } = useParams()
  const query = useMaintenanceRecord(maintenanceId)
  const permissions = useMaintenancePermissions()
  const [action, setAction] = useState<MaintenanceActionState>(null)
  const record = query.data

  return (
    <PageContainer>
      <BackLink to={ROUTE_PATHS.maintenance} label="Maintenance" />
      {!record ? (
        <RecordLoadState
          query={query}
          recordLabel="maintenance record"
          backPath={ROUTE_PATHS.maintenance}
          backLabel="Back to maintenance"
        />
      ) : (
        <MaintenanceDetailsContent record={record} permissions={permissions} onAction={setAction} />
      )}
      <MaintenanceActionDialogs action={action} onClose={() => setAction(null)} />
    </PageContainer>
  )
}

function MaintenanceDetailsContent({
  record,
  permissions,
  onAction: setAction,
}: {
  record: MaintenanceRecord
  permissions: MaintenancePermissions
  onAction: (action: MaintenanceActionState) => void
}) {
  const available = getAvailableMaintenanceActions(permissions, record)
  return (
            <>
              <PageHeader
                title={`Maintenance of ${record.asset.assetTag}`}
                description={
                  <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="font-medium text-foreground">{record.asset.name}</span>
                    <MaintenanceStatusBadge status={record.status} />
                  </span>
                }
                actions={
                  <>
                    {available.start ? (
                      <Button variant="outline" onClick={() => setAction({ kind: 'start', record })}>
                        <Play aria-hidden />
                        Start work
                      </Button>
                    ) : null}
                    {available.edit ? (
                      <Button variant="outline" onClick={() => setAction({ kind: 'edit', record })}>
                        <Pencil aria-hidden />
                        Edit details
                      </Button>
                    ) : null}
                    {available.resolve ? (
                      <Button onClick={() => setAction({ kind: 'resolve', record })}>
                        <CheckCircle2 aria-hidden />
                        Resolve
                      </Button>
                    ) : null}
                    {available.cancel ? (
                      <Button
                        variant="outline"
                        className="text-destructive hover:bg-destructive/5 hover:text-destructive"
                        onClick={() => setAction({ kind: 'cancel', record })}
                      >
                        <XCircle aria-hidden />
                        Cancel record
                      </Button>
                    ) : null}
                  </>
                }
              />
              <MaintenanceDetailsSections record={record} linkAsset={permissions.viewAssets} />
            </>
  )
}
