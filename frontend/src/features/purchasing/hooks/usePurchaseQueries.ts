import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { getPurchase, listPurchases } from '../api/purchaseApi'
import { purchaseQueryKeys } from '../api/purchaseQueryKeys'
import { fetchVendorOption, searchVendorOptions } from '../api/vendorApi'
import type { PurchaseListParams } from '../types/purchase.types'

export function usePurchaseList(params: PurchaseListParams) {
  return useQuery({
    queryKey: purchaseQueryKeys.list(params),
    queryFn: ({ signal }) => listPurchases(params, signal),
    placeholderData: keepPreviousData,
  })
}

/** A purchase with its lines and receipts. Disabled for ''. */
export function usePurchaseDetails(purchaseId: string) {
  return useQuery({
    queryKey: purchaseQueryKeys.details(purchaseId),
    queryFn: ({ signal }) => getPurchase(purchaseId, signal),
    enabled: purchaseId !== '',
  })
}

export function useVendorLookup(search: string, activeOnly: boolean, enabled: boolean) {
  const normalizedSearch = search.trim()
  return useQuery({
    queryKey: purchaseQueryKeys.vendorSearch(normalizedSearch, activeOnly),
    queryFn: ({ signal }) => searchVendorOptions(normalizedSearch, activeOnly, signal),
    enabled,
    placeholderData: keepPreviousData,
  })
}

export function useVendorOption(vendorId: string) {
  return useQuery({
    queryKey: purchaseQueryKeys.vendorOption(vendorId),
    queryFn: ({ signal }) => fetchVendorOption(vendorId, signal),
    enabled: vendorId !== '',
    staleTime: 5 * 60_000,
  })
}
