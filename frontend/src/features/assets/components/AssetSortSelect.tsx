import { ArrowDownUp } from 'lucide-react'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import type { ListSort } from '@/hooks/useListSortState'
import { cn } from '@/lib/utilities/classNames'
import { ASSET_SORT_OPTIONS, getAssetSortFieldLabel, toAssetSortValue } from '../formatting/assetSortOptions'
import type { AssetSortField } from '../types/asset.types'

interface AssetSortSelectProps {
  value: ListSort<AssetSortField>
  onChange: (sort: ListSort<AssetSortField>) => void
  className?: string
}

export function AssetSortSelect({ value, onChange, className }: AssetSortSelectProps) {
  const current = toAssetSortValue(value)
  // A valid sort from the URL that has no preset (e.g. status Z–A) is still shown.
  const options = ASSET_SORT_OPTIONS.some((option) => toAssetSortValue(option) === current)
    ? ASSET_SORT_OPTIONS
    : [...ASSET_SORT_OPTIONS, { ...value, label: `${getAssetSortFieldLabel(value.sortBy)} (${value.sortOrder === 'asc' ? 'ascending' : 'descending'})` }]
  return (
    <Select
      value={current}
      onValueChange={(next) => {
        const option = options.find((candidate) => toAssetSortValue(candidate) === next)
        if (option) onChange({ sortBy: option.sortBy, sortOrder: option.sortOrder })
      }}
    >
      <SelectTrigger
        aria-label="Sort by"
        className={cn('w-full bg-background *:data-[slot=select-value]:flex-1 *:data-[slot=select-value]:text-left', className)}
      >
        <ArrowDownUp aria-hidden className="text-muted-foreground" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((option) => (
          <SelectItem key={toAssetSortValue(option)} value={toAssetSortValue(option)}>
            {option.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
