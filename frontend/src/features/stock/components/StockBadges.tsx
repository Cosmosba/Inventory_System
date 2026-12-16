import { StatusBadge } from '@/components/data-display/StatusBadge'
import { STOCK_LEVEL_PRESENTATION, STOCK_MOVEMENT_TYPE_PRESENTATION } from '../formatting/stockPresentation'
import { getStockLevel } from '../rules/stockRules'
import type { StockItem, StockMovementType } from '../types/stock.types'

export function StockLevelBadge({ item }: { item: Pick<StockItem, 'currentQuantity' | 'minimumQuantity'> }) {
  const presentation = STOCK_LEVEL_PRESENTATION[getStockLevel(item)]
  return <StatusBadge label={presentation.label} tone={presentation} />
}

export function StockMovementTypeBadge({ type }: { type: StockMovementType }) {
  const presentation = STOCK_MOVEMENT_TYPE_PRESENTATION[type]
  return <StatusBadge label={presentation.label} tone={presentation} />
}
