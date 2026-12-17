import { AssetTagValue } from '@/features/assets'
import { formatCalendarDate } from '@/lib/formatting/dateFormatting'
import type { MaintenanceRecord } from '../types/maintenance.types'

/** One line naming a record in dialog descriptions: asset tag, name and reported date. */
export function MaintenanceRecordSummary({ record }: { record: MaintenanceRecord }) {
  return (
    <>
      <AssetTagValue assetTag={record.asset.assetTag} className="font-medium text-foreground" /> · {record.asset.name},
      reported {formatCalendarDate(record.reportedDate)}.
    </>
  )
}
