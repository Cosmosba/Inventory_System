import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { DetailList } from '@/components/data-display/DetailList'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { RECORD_PATHS } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { formatCalendarDate, formatDateTime, getTodayAsIsoDate } from '@/lib/formatting/dateFormatting'
import { PERMISSIONS, type PermissionName } from '@/lib/permissions/permissionNames'
import { ASSET_STATUS_PRESENTATION } from '../formatting/assetStatusPresentation'
import { formatAssigneeName, formatPurchaseCost, getWarrantyState } from '../formatting/assetValueFormatting'
import { getLifecycleBlockReason } from '../rules/assetLifecycleRules'
import type { AssetDetails } from '../types/asset.types'
import type { AssetAssignmentSectionRenderer, AssetMaintenanceSectionRenderer } from '../types/assetDetailsExtension.types'
import { AssetAssignmentHistory } from './AssetAssignmentHistory'
import { AssetConditionBadge, AssetStatusBadge } from './AssetStatusBadge'
import { AssetTagValue } from './AssetTagValue'

/** The asset's details page body. */
interface AssetDetailsSectionsProps {
  asset: AssetDetails
  renderAssignmentSection?: AssetAssignmentSectionRenderer
  renderMaintenanceSection?: AssetMaintenanceSectionRenderer
}

export function AssetDetailsSections({ asset, renderAssignmentSection, renderMaintenanceSection }: AssetDetailsSectionsProps) {
  const { can } = usePermissions()

  /** A related record's name, linked to its page when the user may open it. */
  function relatedRecord(
    record: { id: string; name: string } | null,
    path: (id: string) => string,
    permission: PermissionName,
  ): ReactNode {
    if (!record) return null
    if (!can(permission)) return record.name
    return (
      <Link to={path(record.id)} className="font-medium text-primary hover:underline">
        {record.name}
      </Link>
    )
  }

  const warranty = getWarrantyState(asset.warrantyExpiryDate, getTodayAsIsoDate())
  const lifecycleBlockReason = getLifecycleBlockReason(asset.status)
  const assignee = asset.currentAssignee
  const recentHistory = (
    <Card>
      <CardHeader>
        <CardTitle>Assignment history</CardTitle>
        <CardDescription>The most recent completed assignments (up to five), newest first.</CardDescription>
      </CardHeader>
      <CardContent>
        <AssetAssignmentHistory assignments={asset.assignments} />
      </CardContent>
    </Card>
  )

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="flex flex-col gap-6 lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>Identification</CardTitle>
            <CardDescription>The asset tag is the system identifier; the serial number is the manufacturer’s.</CardDescription>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: 'Asset tag', value: <AssetTagValue assetTag={asset.assetTag} className="font-medium" /> },
                { label: 'Asset name', value: asset.name },
                {
                  label: 'Serial number',
                  value: asset.serialNumber ? <span className="font-mono text-xs">{asset.serialNumber}</span> : null,
                },
                {
                  label: 'Category',
                  value: asset.category.tagPrefix
                    ? `${asset.category.name} (prefix ${asset.category.tagPrefix})`
                    : asset.category.name,
                },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Equipment</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: 'Manufacturer', value: asset.manufacturer },
                { label: 'Model', value: asset.model },
                { label: 'Condition', value: <AssetConditionBadge condition={asset.condition} /> },
                { label: 'Notes', value: asset.notes ? <span className="whitespace-pre-line">{asset.notes}</span> : null, fullWidth: true, emptyText: 'None' },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Purchase and warranty</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              columns={3}
              items={[
                { label: 'Purchase date', value: asset.purchaseDate ? formatCalendarDate(asset.purchaseDate) : null },
                { label: 'Purchase cost', value: formatPurchaseCost(asset.purchaseCost) },
                {
                  label: 'Warranty expiry',
                  value: asset.warrantyExpiryDate ? (
                    <span className="flex flex-wrap items-center gap-2">
                      {formatCalendarDate(asset.warrantyExpiryDate)}
                      {warranty === 'active' ? (
                        <Badge variant="secondary">Under warranty</Badge>
                      ) : (
                        <Badge variant="outline">Expired</Badge>
                      )}
                    </span>
                  ) : null,
                },
              ]}
            />
          </CardContent>
        </Card>
        {renderAssignmentSection ? renderAssignmentSection(asset, recentHistory) : recentHistory}
        {renderMaintenanceSection ? renderMaintenanceSection(asset) : null}
      </div>
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Current placement</CardTitle>
            <CardDescription>
              {assignee
                ? 'Assigned to an employee. Assignment and return are recorded as assignments.'
                : 'Not assigned to an employee.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DetailList
              columns={1}
              items={[
                {
                  label: 'Assigned employee',
                  value: assignee
                    ? can(PERMISSIONS.employeesView)
                      ? (
                          <Link to={RECORD_PATHS.employee(assignee.id)} className="font-medium text-primary hover:underline">
                            {formatAssigneeName(assignee)}
                          </Link>
                        )
                      : formatAssigneeName(assignee)
                    : null,
                  emptyText: 'None',
                },
                {
                  label: 'Department',
                  value: relatedRecord(asset.currentDepartment, RECORD_PATHS.department, PERMISSIONS.departmentsView),
                  emptyText: 'None',
                },
                {
                  label: 'Location',
                  value: relatedRecord(asset.currentLocation, RECORD_PATHS.location, PERMISSIONS.locationsView),
                  emptyText: 'None',
                },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Lifecycle</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3 text-sm">
            <AssetStatusBadge status={asset.status} />
            <p className="text-muted-foreground">{ASSET_STATUS_PRESENTATION[asset.status].description}</p>
            {lifecycleBlockReason && (can(PERMISSIONS.assetsRetire) || can(PERMISSIONS.assetsDispose)) ? (
              <p className="text-muted-foreground">{lifecycleBlockReason}</p>
            ) : null}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Record</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              columns={1}
              items={[
                { label: 'Registered', value: formatDateTime(asset.createdAt) },
                { label: 'Last updated', value: formatDateTime(asset.updatedAt) },
                {
                  label: 'Purchase order',
                  value: asset.purchaseItemId ? 'Registered from a purchase order' : null,
                  emptyText: 'Not linked',
                },
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
