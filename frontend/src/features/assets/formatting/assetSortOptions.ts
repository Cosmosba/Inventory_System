import type { ListSort } from '@/hooks/useListSortState'
import type { AssetSortField } from '../types/asset.types'

/**
 * Sort orders offered for the asset register; all are applied by the
 * backend (sortBy/sortOrder). Status and condition sort in the order the
 * backend declares them (Available … Disposed; New … Damaged).
 */
export const ASSET_SORT_OPTIONS: readonly (ListSort<AssetSortField> & { label: string })[] = [
  { sortBy: 'createdAt', sortOrder: 'desc', label: 'Newest registered' },
  { sortBy: 'createdAt', sortOrder: 'asc', label: 'Oldest registered' },
  { sortBy: 'updatedAt', sortOrder: 'desc', label: 'Recently updated' },
  { sortBy: 'assetTag', sortOrder: 'asc', label: 'Asset tag (A–Z)' },
  { sortBy: 'assetTag', sortOrder: 'desc', label: 'Asset tag (Z–A)' },
  { sortBy: 'name', sortOrder: 'asc', label: 'Name (A–Z)' },
  { sortBy: 'name', sortOrder: 'desc', label: 'Name (Z–A)' },
  { sortBy: 'status', sortOrder: 'asc', label: 'Status' },
  { sortBy: 'condition', sortOrder: 'asc', label: 'Condition (best first)' },
  { sortBy: 'condition', sortOrder: 'desc', label: 'Condition (worst first)' },
]

/** The backend's default order. */
export const DEFAULT_ASSET_SORT: ListSort<AssetSortField> = { sortBy: 'createdAt', sortOrder: 'desc' }

const FIELD_LABELS: Record<AssetSortField, string> = {
  assetTag: 'Asset tag',
  name: 'Name',
  status: 'Status',
  condition: 'Condition',
  createdAt: 'Registered',
  updatedAt: 'Updated',
}

/** The select value of a sort, e.g. "name:asc". */
export const toAssetSortValue = (sort: ListSort<AssetSortField>) => `${sort.sortBy}:${sort.sortOrder}`

export function getAssetSortFieldLabel(field: AssetSortField): string {
  return FIELD_LABELS[field]
}

