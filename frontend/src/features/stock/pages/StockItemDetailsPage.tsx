import { useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, Pencil, SlidersHorizontal, Trash2 } from 'lucide-react'
import { useParams } from 'react-router'
import { DetailList } from '@/components/data-display/DetailList'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ROUTE_PATHS } from '@/config/routePaths'
import { formatCount } from '@/lib/formatting/numberFormatting'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { StockActionDialogs, type StockActionState } from '../components/StockActionDialogs'
import { StockLevelBadge } from '../components/StockBadges'
import { StockMovementLedger } from '../components/StockMovementLedger'
import { STOCK_LEVEL_PRESENTATION } from '../formatting/stockPresentation'
import { useStockPermissions, type StockPermissions } from '../hooks/useStockPermissions'
import { useStockItemDetails } from '../hooks/useStockQueries'
import { getStockLevel } from '../rules/stockRules'
import type { StockItemDetails } from '../types/stock.types'

/** /stock/:stockItemId */
export function StockItemDetailsPage() {
  const { stockItemId = '' } = useParams()
  const query = useStockItemDetails(stockItemId)
  const permissions = useStockPermissions()
  const [action, setAction] = useState<StockActionState>(null)
  const item = query.data

  return (
    <PageContainer width="wide">
      <BackLink to={ROUTE_PATHS.stock} label="Stock" />
      {!item ? (
        <RecordLoadState query={query} recordLabel="stock item" backPath={ROUTE_PATHS.stock} backLabel="Back to stock" />
      ) : (
        <>
          <PageHeader
            title={item.name}
            description={
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-mono font-medium text-foreground">{item.sku}</span>
                <StockLevelBadge item={item} />
              </span>
            }
            actions={<StockItemActions item={item} permissions={permissions} onAction={setAction} />}
          />
          <StockItemSummary item={item} />
          <section aria-labelledby="stock-movements-heading" className="space-y-3">
            <div>
              <h2 id="stock-movements-heading" className="text-base font-semibold">
                Movement history
              </h2>
              <p className="text-sm text-muted-foreground">
                Each change of the balance, with the quantity before and after. Entries cannot be edited or deleted.
              </p>
            </div>
            <StockMovementLedger stockItemId={item.id} />
          </section>
          <StockActionDialogs action={action} onClose={() => setAction(null)} />
        </>
      )}
    </PageContainer>
  )
}

function StockItemActions({
  item,
  permissions,
  onAction,
}: {
  item: StockItemDetails
  permissions: StockPermissions
  onAction: (action: NonNullable<StockActionState>) => void
}) {
  const hasUnits = item.currentQuantity > 0
  return (
    <>
      {permissions.movement.issue ? (
        <Button
          onClick={() => onAction({ kind: 'issue', item })}
          disabled={!hasUnits}
          title={hasUnits ? undefined : 'Nothing in stock to issue'}
        >
          <ArrowUpFromLine aria-hidden />
          Issue
        </Button>
      ) : null}
      {permissions.movement.return ? (
        <Button variant="outline" onClick={() => onAction({ kind: 'return', item })}>
          <ArrowDownToLine aria-hidden />
          Return
        </Button>
      ) : null}
      {permissions.movement.adjust ? (
        <Button variant="outline" onClick={() => onAction({ kind: 'adjust', item })}>
          <SlidersHorizontal aria-hidden />
          Adjust
        </Button>
      ) : null}
      {permissions.updateItem ? (
        <Button variant="outline" onClick={() => onAction({ kind: 'edit', item })}>
          <Pencil aria-hidden />
          Edit details
        </Button>
      ) : null}
      {permissions.movement.dispose && hasUnits ? (
        <Button
          variant="outline"
          className="text-destructive hover:bg-destructive/5 hover:text-destructive"
          onClick={() => onAction({ kind: 'dispose', item })}
        >
          <Trash2 aria-hidden />
          Dispose
        </Button>
      ) : null}
    </>
  )
}

function StockItemSummary({ item }: { item: StockItemDetails }) {
  const level = STOCK_LEVEL_PRESENTATION[getStockLevel(item)]
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle>Quantity</CardTitle>
          <CardDescription>{level.description}</CardDescription>
        </CardHeader>
        <CardContent>
          <DetailList
            columns={2}
            items={[
              {
                label: 'In stock',
                value: (
                  <span className="text-2xl font-semibold tabular-nums">
                    {formatCount(item.currentQuantity)} <span className="text-base font-normal text-muted-foreground">{item.unit}</span>
                  </span>
                ),
              },
              {
                label: 'Minimum quantity',
                value: item.minimumQuantity > 0 ? `${formatCount(item.minimumQuantity)} ${item.unit}` : null,
                emptyText: 'No minimum set',
              },
              { label: 'Stock level', value: <StockLevelBadge item={item} /> },
              { label: 'Recorded movements', value: formatCount(item._count.stockMovements) },
            ]}
          />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Details</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailList
            columns={2}
            items={[
              { label: 'Category', value: item.category?.name ?? null, emptyText: 'No category' },
              { label: 'Unit', value: item.unit },
              { label: 'Created', value: formatDateTime(item.createdAt) },
              { label: 'Last changed', value: formatDateTime(item.updatedAt) },
              {
                label: 'Notes',
                value: item.notes ? <span className="whitespace-pre-line">{item.notes}</span> : null,
                emptyText: 'None',
                fullWidth: true,
              },
            ]}
          />
        </CardContent>
      </Card>
    </div>
  )
}
