import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utilities/classNames'
import { getAssetStatusLabel } from '../formatting/assetStatusPresentation'
import { ASSET_STATUSES, type AssetStatus } from '../types/asset.types'

const ALL_STATUSES = 'all'

interface AssetStatusFilterProps {
  /** '' for all statuses. */
  value: AssetStatus | ''
  onChange: (status: AssetStatus | '') => void
  className?: string
}

/** List filter by lifecycle status (the backend's `status` query parameter). */
export function AssetStatusFilter({ value, onChange, className }: AssetStatusFilterProps) {
  return (
    <Select
      value={value || ALL_STATUSES}
      onValueChange={(next) => onChange(next === ALL_STATUSES ? '' : (next as AssetStatus))}
    >
      <SelectTrigger aria-label="Filter by status" className={cn('w-full bg-background', className)}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL_STATUSES}>All statuses</SelectItem>
        {ASSET_STATUSES.map((status) => (
          <SelectItem key={status} value={status}>
            {getAssetStatusLabel(status)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
