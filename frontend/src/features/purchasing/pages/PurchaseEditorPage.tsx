import { Link, useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { ErrorState } from '@/components/feedback/ErrorState'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { RECORD_PATHS, ROUTE_PATHS } from '@/config/routePaths'
import { PurchaseForm } from '../components/PurchaseForm'
import { PurchaseStatusBadge } from '../components/PurchaseStatusBadge'
import { useCreatePurchase, useUpdatePurchase } from '../hooks/usePurchaseMutations'
import { usePurchasePermissions } from '../hooks/usePurchasePermissions'
import { usePurchaseDetails } from '../hooks/usePurchaseQueries'
import { getAvailablePurchaseActions } from '../rules/purchaseRules'
import {
  toCreatePurchaseRequest,
  toUpdatePurchaseRequest,
  type PurchaseFormValues,
} from '../schemas/purchaseFormSchema'
import type { Purchase } from '../types/purchase.types'

/** /purchasing/new */
export function NewPurchasePage() {
  const navigate = useNavigate()
  const permissions = usePurchasePermissions()
  const mutation = useCreatePurchase()

  async function save(values: PurchaseFormValues) {
    const created = await mutation.mutateAsync(toCreatePurchaseRequest(values))
    toast.success('Purchase saved as draft', { description: `${created.referenceNumber} · ${created.vendor.name}` })
    void navigate(RECORD_PATHS.purchase(created.id))
  }

  return (
    <PageContainer>
      <BackLink to={ROUTE_PATHS.purchasing} label="Purchasing" />
      <PageHeader
        title="New purchase"
        description="Saved as a draft. Confirm it once it is ordered; items can be received only after confirmation."
      />
      {permissions.create ? (
        <PurchaseForm
          permissions={permissions}
          onSubmit={save}
          cancelPath={ROUTE_PATHS.purchasing}
          isPending={mutation.isPending}
          submitLabel="Save draft"
        />
      ) : (
        <ErrorState
          title="You cannot create purchases"
          message="Creating a purchase requires permission to create purchases and to look up vendors and asset categories or stock items."
        />
      )}
    </PageContainer>
  )
}

/** /purchasing/:purchaseId/edit */
export function EditPurchasePage() {
  const { purchaseId = '' } = useParams()
  const query = usePurchaseDetails(purchaseId)
  const purchase = query.data
  return (
    <PageContainer>
      <BackLink to={RECORD_PATHS.purchase(purchaseId)} label="Purchase" />
      {!purchase ? (
        <RecordLoadState query={query} recordLabel="purchase" backPath={ROUTE_PATHS.purchasing} backLabel="Back to purchasing" />
      ) : (
        <EditPurchaseContent purchase={purchase} />
      )}
    </PageContainer>
  )
}

function EditPurchaseContent({ purchase }: { purchase: Purchase }) {
  const navigate = useNavigate()
  const permissions = usePurchasePermissions()
  const mutation = useUpdatePurchase(purchase.id)
  const canEdit = getAvailablePurchaseActions(purchase, permissions).edit
  const detailsPath = RECORD_PATHS.purchase(purchase.id)

  async function save(values: PurchaseFormValues) {
    const changes = toUpdatePurchaseRequest(purchase, values)
    if (Object.keys(changes).length === 0) {
      toast.info('No changes to save.')
      void navigate(detailsPath)
      return
    }
    const saved = await mutation.mutateAsync(changes)
    toast.success('Purchase updated', { description: saved.referenceNumber })
    void navigate(detailsPath)
  }

  return (
    <>
      <PageHeader
        title={`Edit ${purchase.referenceNumber}`}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium text-foreground">{purchase.vendor.name}</span>
            <PurchaseStatusBadge status={purchase.status} />
          </span>
        }
      />
      {canEdit ? (
        <PurchaseForm
          key={purchase.updatedAt}
          purchase={purchase}
          permissions={permissions}
          onSubmit={save}
          cancelPath={detailsPath}
          isPending={mutation.isPending}
          submitLabel="Save changes"
        />
      ) : (
        <ErrorState
          title="This purchase cannot be edited"
          message={
            purchase.status === 'RECEIVED' || purchase.status === 'CANCELLED'
              ? 'Received and cancelled purchases cannot be changed.'
              : 'You do not have permission to edit this purchase.'
          }
          actions={
            <Button variant="outline" asChild>
              <Link to={detailsPath}>Back to the purchase</Link>
            </Button>
          }
        />
      )}
    </>
  )
}
