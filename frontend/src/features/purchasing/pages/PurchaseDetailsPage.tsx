import { useState } from 'react'
import { Ban, CheckCircle2, PackageCheck, Pencil } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { DetailList } from '@/components/data-display/DetailList'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { RECORD_PATHS, ROUTE_PATHS } from '@/config/routePaths'
import { formatAmount, formatCount } from '@/lib/formatting/numberFormatting'
import { formatCalendarDate, formatDateTime } from '@/lib/formatting/dateFormatting'
import { PurchaseItemsTable } from '../components/PurchaseItemsTable'
import { PurchaseReceiptsList } from '../components/PurchaseReceiptsList'
import { PurchaseStatusBadge, ReceivingProgressBar } from '../components/PurchaseStatusBadge'
import { PurchaseStatusDialogs, type PurchaseStatusAction } from '../components/PurchaseStatusDialogs'
import { PURCHASE_STATUS_PRESENTATION } from '../formatting/purchasePresentation'
import { usePurchasePermissions } from '../hooks/usePurchasePermissions'
import { usePurchaseDetails } from '../hooks/usePurchaseQueries'
import { getAvailablePurchaseActions, getReceivingProgress } from '../rules/purchaseRules'
import type { PurchaseDetails } from '../types/purchase.types'

/** /purchasing/:purchaseId */
export function PurchaseDetailsPage() {
  const { purchaseId = '' } = useParams()
  const query = usePurchaseDetails(purchaseId)
  const purchase = query.data
  return (
    <PageContainer width="wide">
      <BackLink to={ROUTE_PATHS.purchasing} label="Purchasing" />
      {!purchase ? (
        <RecordLoadState query={query} recordLabel="purchase" backPath={ROUTE_PATHS.purchasing} backLabel="Back to purchasing" />
      ) : (
        <PurchaseDetailsContent purchase={purchase} />
      )}
    </PageContainer>
  )
}

function PurchaseDetailsContent({ purchase }: { purchase: PurchaseDetails }) {
  const permissions = usePurchasePermissions()
  const [statusAction, setStatusAction] = useState<PurchaseStatusAction>(null)
  const available = getAvailablePurchaseActions(purchase, permissions)
  const progress = getReceivingProgress(purchase.purchaseItems)
  const receivingRelevant = purchase.status === 'CONFIRMED' || purchase.status === 'RECEIVED'

  return (
    <>
      <PageHeader
        title={purchase.referenceNumber}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-foreground">{purchase.vendor.name}</span>
            <PurchaseStatusBadge status={purchase.status} />
          </span>
        }
        actions={
          <>
            {available.receive ? (
              <Button asChild>
                <Link to={RECORD_PATHS.purchaseReceive(purchase.id)}>
                  <PackageCheck aria-hidden />
                  Receive items
                </Link>
              </Button>
            ) : null}
            {available.confirm ? (
              <Button onClick={() => setStatusAction('confirm')}>
                <CheckCircle2 aria-hidden />
                Confirm purchase
              </Button>
            ) : null}
            {available.edit ? (
              <Button variant="outline" asChild>
                <Link to={RECORD_PATHS.purchaseEdit(purchase.id)}>
                  <Pencil aria-hidden />
                  Edit
                </Link>
              </Button>
            ) : null}
            {available.cancel ? (
              <Button
                variant="outline"
                className="text-destructive hover:bg-destructive/5 hover:text-destructive"
                onClick={() => setStatusAction('cancel')}
              >
                <Ban aria-hidden />
                Cancel purchase
              </Button>
            ) : null}
          </>
        }
      />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Order</CardTitle>
            <CardDescription>{PURCHASE_STATUS_PRESENTATION[purchase.status].description}</CardDescription>
          </CardHeader>
          <CardContent>
            <DetailList
              columns={2}
              items={[
                {
                  label: 'Vendor',
                  value: (
                    <>
                      {purchase.vendor.name}
                      {!purchase.vendor.isActive ? <span className="ml-2 text-xs text-muted-foreground">(inactive)</span> : null}
                    </>
                  ),
                },
                { label: 'Purchase date', value: formatCalendarDate(purchase.purchaseDate) },
                { label: 'Document reference', value: purchase.documentReference, emptyText: 'None' },
                { label: 'Total', value: <span className="font-semibold tabular-nums">{formatAmount(purchase.totalAmount)}</span> },
                { label: 'Created', value: formatDateTime(purchase.createdAt) },
                { label: 'Last changed', value: formatDateTime(purchase.updatedAt) },
                {
                  label: 'Notes',
                  value: purchase.notes ? <span className="whitespace-pre-line">{purchase.notes}</span> : null,
                  emptyText: 'None',
                  fullWidth: true,
                },
              ]}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Receiving</CardTitle>
            <CardDescription>
              {receivingRelevant
                ? progress.outstanding > 0
                  ? `${formatCount(progress.outstanding)} ${progress.outstanding === 1 ? 'unit' : 'units'} outstanding on ${formatCount(progress.openLines)} ${progress.openLines === 1 ? 'line' : 'lines'}.`
                  : 'Everything ordered has been received.'
                : purchase.status === 'DRAFT'
                  ? 'Items can be received once the purchase is confirmed.'
                  : 'Cancelled purchases are not received.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ReceivingProgressBar progress={progress} />
            <DetailList
              columns={2}
              items={[
                { label: 'Ordered', value: formatCount(progress.ordered) },
                { label: 'Received', value: formatCount(progress.received) },
                { label: 'Outstanding', value: formatCount(progress.outstanding) },
                { label: 'Receipts', value: formatCount(purchase.receipts.length) },
              ]}
            />
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="purchase-lines-heading" className="space-y-3">
        <h2 id="purchase-lines-heading" className="text-base font-semibold">
          Lines
        </h2>
        <PurchaseItemsTable purchase={purchase} permissions={permissions} />
      </section>

      <section aria-labelledby="purchase-receipts-heading" className="space-y-3">
        <div>
          <h2 id="purchase-receipts-heading" className="text-base font-semibold">
            Receipts
          </h2>
          <p className="text-sm text-muted-foreground">
            Each delivery received against this purchase. Receipts cannot be edited or reversed here.
          </p>
        </div>
        <PurchaseReceiptsList purchase={purchase} permissions={permissions} />
      </section>

      <PurchaseStatusDialogs purchase={purchase} action={statusAction} onClose={() => setStatusAction(null)} />
    </>
  )
}
