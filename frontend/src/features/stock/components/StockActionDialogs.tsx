import type { StockItem, StockMovementKind } from '../types/stock.types'
import { StockItemFormDialog } from './StockItemFormDialog'
import { StockMovementDialog } from './StockMovementDialog'

/** The stock dialog that is open, if any, and the item it acts on. */
export type StockActionState = { kind: 'edit'; item: StockItem } | { kind: StockMovementKind; item: StockItem } | null

/** Renders the open stock dialog. Each opening mounts a fresh form. */
export function StockActionDialogs({ action, onClose }: { action: StockActionState; onClose: () => void }) {
  if (!action) return null
  const onOpenChange = (open: boolean) => {
    if (!open) onClose()
  }
  if (action.kind === 'edit') {
    return <StockItemFormDialog key={`edit-${action.item.id}`} item={action.item} open onOpenChange={onOpenChange} />
  }
  return (
    <StockMovementDialog
      key={`${action.kind}-${action.item.id}`}
      item={action.item}
      kind={action.kind}
      open
      onOpenChange={onOpenChange}
    />
  )
}
