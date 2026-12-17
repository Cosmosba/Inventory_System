import { Link } from 'react-router'
import { DetailList } from '@/components/data-display/DetailList'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { RECORD_PATHS } from '@/config/routePaths'
import { AssetConditionBadge, AssetStatusBadge, AssetTagValue } from '@/features/assets'
import { formatCalendarDate, formatDateTime } from '@/lib/formatting/dateFormatting'
import { MAINTENANCE_STATUS_PRESENTATION, formatRepairCost } from '../formatting/maintenancePresentation'
import type { MaintenanceRecord } from '../types/maintenance.types'
import { MaintenanceStatusBadge } from './MaintenanceStatusBadge'

interface MaintenanceDetailsSectionsProps {
  record: MaintenanceRecord
  /** Link the asset to its page (requires assets.view). */
  linkAsset: boolean
}

function multiline(text: string | null) {
  return text ? <span className="whitespace-pre-line">{text}</span> : null
}

/** The maintenance record page body: only the fields the backend records. */
export function MaintenanceDetailsSections({ record, linkAsset }: MaintenanceDetailsSectionsProps) {
  const assetTag = <AssetTagValue assetTag={record.asset.assetTag} className="font-medium" />

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="flex flex-col gap-6 lg:col-span-2">
        <Card>
          <CardHeader>
            <CardTitle>Reported problem</CardTitle>
            <CardDescription>As recorded when the asset was sent for maintenance; it cannot be changed.</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm whitespace-pre-line">{record.problemDescription}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Work and resolution</CardTitle>
            <CardDescription>
              {record.status === 'RESOLVED'
                ? 'The work recorded when the asset was returned to service.'
                : record.status === 'CANCELLED'
                  ? 'The record was cancelled without a resolution.'
                  : 'Recorded while the work is under way and when it is resolved.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DetailList
              items={[
                { label: 'Work performed', value: multiline(record.repairDescription), emptyText: 'Not recorded yet', fullWidth: true },
                {
                  label: 'Repair cost',
                  value: formatRepairCost(record.repairCost),
                  emptyText: 'Not recorded',
                },
                { label: 'Notes', value: multiline(record.notes), emptyText: 'None', fullWidth: true },
              ]}
            />
            {formatRepairCost(record.repairCost) ? (
              <p className="mt-4 text-xs text-muted-foreground">Amounts are shown without a currency; none is recorded.</p>
            ) : null}
          </CardContent>
        </Card>
      </div>
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Asset</CardTitle>
            <CardDescription>The asset’s current status and condition.</CardDescription>
          </CardHeader>
          <CardContent>
            <DetailList
              columns={1}
              items={[
                {
                  label: 'Asset tag',
                  value: linkAsset ? (
                    <Link to={RECORD_PATHS.asset(record.asset.id)} className="text-primary hover:underline">
                      {assetTag}
                    </Link>
                  ) : (
                    assetTag
                  ),
                },
                { label: 'Name', value: record.asset.name },
                { label: 'Category', value: record.asset.category.name },
                { label: 'Status', value: <AssetStatusBadge status={record.asset.status} /> },
                { label: 'Condition', value: <AssetConditionBadge condition={record.asset.condition} /> },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Progress</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col gap-2 text-sm">
              <MaintenanceStatusBadge status={record.status} />
              <p className="text-muted-foreground">{MAINTENANCE_STATUS_PRESENTATION[record.status].description}</p>
            </div>
            <DetailList
              columns={1}
              items={[
                { label: 'Reported on', value: formatCalendarDate(record.reportedDate) },
                { label: 'Work started', value: record.startedDate ? formatCalendarDate(record.startedDate) : null, emptyText: 'Not started' },
                { label: 'Resolved on', value: record.resolvedDate ? formatCalendarDate(record.resolvedDate) : null, emptyText: 'Not resolved' },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Responsibility</CardTitle>
          </CardHeader>
          <CardContent>
            <DetailList
              columns={1}
              items={[
                { label: 'Technician', value: record.technician, emptyText: 'Not recorded' },
                { label: 'Assigned to', value: record.assignedTo?.username ?? null, emptyText: 'Nobody' },
              ]}
            />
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
                { label: 'Recorded by', value: record.createdBy?.username ?? null, emptyText: 'Unknown' },
                { label: 'Recorded', value: formatDateTime(record.createdAt) },
                { label: 'Last updated', value: formatDateTime(record.updatedAt) },
              ]}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
