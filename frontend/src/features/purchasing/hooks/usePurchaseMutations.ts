import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ORGANISATION_DEPENDENT_QUERY_ROOTS, PROCUREMENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import { cancelPurchase, confirmPurchase, createPurchase, receivePurchase, updatePurchase } from '../api/purchaseApi'
import { createVendor } from '../api/vendorApi'
import type { CreatePurchaseRequest, CreateVendorRequest, ReceivePurchaseRequest, UpdatePurchaseRequest } from '../types/purchase.types'

/**
 * Purchase changes refetch the purchases (register and details) and the
 * dashboard's reports (outstanding orders, orders by status).
 */
export function refreshAfterPurchaseChange(queryClient: QueryClient): Promise<void> {
  return Promise.all(
    [PROCUREMENT_QUERY_ROOTS.purchases, ORGANISATION_DEPENDENT_QUERY_ROOTS.reports].map((queryKey) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  ).then(() => undefined)
}

/**
 * Receiving also changes stock (PURCHASE movements raise the balances of
 * stock lines) and assets (asset lines register new assets), so those are
 * refetched too. (New assets have no location or department, so the
 * organisation data is unaffected.) Run after a failed attempt as well:
 * part of the screen may be out of date.
 */
export function refreshAfterReceiving(queryClient: QueryClient): Promise<void> {
  return Promise.all(
    [
      PROCUREMENT_QUERY_ROOTS.purchases,
      ORGANISATION_DEPENDENT_QUERY_ROOTS.stock,
      ORGANISATION_DEPENDENT_QUERY_ROOTS.assets,
      ORGANISATION_DEPENDENT_QUERY_ROOTS.reports,
    ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  ).then(() => undefined)
}

export function useCreatePurchase() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreatePurchaseRequest) => createPurchase(body),
    onSettled: () => refreshAfterPurchaseChange(queryClient),
  })
}

export function useUpdatePurchase(purchaseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: UpdatePurchaseRequest) => updatePurchase(purchaseId, body),
    onSettled: () => refreshAfterPurchaseChange(queryClient),
  })
}

export function useConfirmPurchase(purchaseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => confirmPurchase(purchaseId),
    onSettled: () => refreshAfterPurchaseChange(queryClient),
  })
}

export function useCancelPurchase(purchaseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => cancelPurchase(purchaseId),
    onSettled: () => refreshAfterPurchaseChange(queryClient),
  })
}

export function useReceivePurchase(purchaseId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: ReceivePurchaseRequest) => receivePurchase(purchaseId, body),
    // Not awaited: the receiving page navigates to the purchase as soon as the receipt is saved,
    // rather than re-rendering the form for a purchase that may now be fully received.
    onSettled: () => {
      void refreshAfterReceiving(queryClient)
    },
  })
}

export function useCreateVendor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: CreateVendorRequest) => createVendor(body),
    onSettled: () => queryClient.invalidateQueries({ queryKey: PROCUREMENT_QUERY_ROOTS.vendors }),
  })
}
