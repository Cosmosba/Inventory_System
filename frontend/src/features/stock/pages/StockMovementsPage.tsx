import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { ROUTE_PATHS } from '@/config/routePaths'
import { StockMovementLedger } from '../components/StockMovementLedger'

/** /stock/movements: the movement ledger of all stock items. */
export function StockMovementsPage() {
  return (
    <PageContainer width="wide">
      <BackLink to={ROUTE_PATHS.stock} label="Stock" />
      <PageHeader
        title="Stock movements"
        description="Every change of a stock balance: purchase receipts, issues, returns, adjustments and disposals. Entries cannot be edited or deleted."
      />
      <StockMovementLedger />
    </PageContainer>
  )
}
