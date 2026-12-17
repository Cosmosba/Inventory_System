/**
 * Public entry point of the stock feature: the stock register, the item
 * page, the movement ledger, and the stock item picker used by purchasing.
 * Quantities change only through the movement endpoints (and purchase
 * receiving); this feature never sends a quantity in an item update.
 */
export { StockListPage } from './pages/StockListPage'
export { StockItemDetailsPage } from './pages/StockItemDetailsPage'
export { StockMovementsPage } from './pages/StockMovementsPage'
export { StockItemCombobox } from './components/StockLookupComboboxes'
export { refreshAfterStockChange } from './hooks/useStockMutations'
export { StockItemFilterCombobox } from './components/StockLookupComboboxes'
export { STOCK_MOVEMENT_TYPE_PRESENTATION } from './formatting/stockPresentation'
export { STOCK_MOVEMENT_TYPES, type StockMovementType } from './types/stock.types'
