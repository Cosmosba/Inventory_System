import { useState } from 'react'
import { Archive, Pencil, Trash2 } from 'lucide-react'
import { useParams } from 'react-router'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { ROUTE_PATHS } from '@/config/routePaths'
import { AssetActionDialogs, type AssetActionState } from '../components/AssetActionDialogs'
import { AssetDetailsSections } from '../components/AssetDetailsSections'
import { AssetConditionBadge, AssetStatusBadge } from '../components/AssetStatusBadge'
import {
  getAvailableAssetActions,
  useAssetActionPermissions,
  type AssetActionKind,
} from '../hooks/useAssetActionPermissions'
import { useAssetDetails } from '../hooks/useAssetDetails'
import type { AssetDetails } from '../types/asset.types'
import type { AssetAssignmentSectionRenderer, AssetMaintenanceSectionRenderer } from '../types/assetDetailsExtension.types'

interface AssetDetailsPageProps {
  /** The assignment section (history and assign/return actions), supplied by the application. */
  renderAssignmentSection?: AssetAssignmentSectionRenderer
  /** The maintenance section (history and "report maintenance"), supplied by the application. */
  renderMaintenanceSection?: AssetMaintenanceSectionRenderer
}

/** /assets/:assetId */
export function AssetDetailsPage({ renderAssignmentSection, renderMaintenanceSection }: AssetDetailsPageProps = {}) {
  const { assetId = '' } = useParams()
  const query = useAssetDetails(assetId)
  const permittedActions = useAssetActionPermissions()
  const [action, setAction] = useState<AssetActionState>(null)
  const asset = query.data

  return (
    <PageContainer>
      <BackLink to={ROUTE_PATHS.assets} label="Asset register" />
      {!asset ? (
        <RecordLoadState query={query} recordLabel="asset" backPath={ROUTE_PATHS.assets} backLabel="Back to assets" />
      ) : (
        <AssetDetailsContent
          asset={asset}
          permittedActions={permittedActions}
          action={action}
          setAction={setAction}
          renderAssignmentSection={renderAssignmentSection}
          renderMaintenanceSection={renderMaintenanceSection}
        />
      )}
    </PageContainer>
  )
}

function AssetDetailsContent({
  asset,
  permittedActions,
  action,
  setAction,
  renderAssignmentSection,
  renderMaintenanceSection,
}: {
  renderAssignmentSection?: AssetAssignmentSectionRenderer
  renderMaintenanceSection?: AssetMaintenanceSectionRenderer
  asset: AssetDetails
  permittedActions: Record<AssetActionKind, boolean>
  action: AssetActionState
  setAction: (action: AssetActionState) => void
}) {
  const available = getAvailableAssetActions(permittedActions, asset.status)
  return (
    <>
      <PageHeader
        title={asset.assetTag}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-foreground">{asset.name}</span>
            <AssetStatusBadge status={asset.status} />
            <AssetConditionBadge condition={asset.condition} />
          </span>
        }
        actions={
          <>
            {available.edit ? (
              <Button variant="outline" onClick={() => setAction({ kind: 'edit', asset })}>
                <Pencil aria-hidden />
                Edit details
              </Button>
            ) : null}
            {available.retire ? (
              <Button variant="outline" onClick={() => setAction({ kind: 'retire', asset })}>
                <Archive aria-hidden />
                Retire
              </Button>
            ) : null}
            {available.dispose ? (
              <Button
                variant="outline"
                className="text-destructive hover:bg-destructive/5 hover:text-destructive"
                onClick={() => setAction({ kind: 'dispose', asset })}
              >
                <Trash2 aria-hidden />
                Dispose
              </Button>
            ) : null}
          </>
        }
      />
      <AssetDetailsSections
        asset={asset}
        renderAssignmentSection={renderAssignmentSection}
        renderMaintenanceSection={renderMaintenanceSection}
      />
      <AssetActionDialogs action={action} onClose={() => setAction(null)} />
    </>
  )
}
