import { PROCUREMENT_QUERY_ROOTS } from '@/features/organisation-lookups'
import type { PurchaseListParams } from '../types/purchase.types'

const PURCHASES = PROCUREMENT_QUERY_ROOTS.purchases
const VENDORS = PROCUREMENT_QUERY_ROOTS.vendors

/** Query keys of the purchasing data: purchases under one root, the vendor pickers' options under another. */
export const purchaseQueryKeys = {
  all: PURCHASES,
  list: (params: PurchaseListParams) => [...PURCHASES, 'list', params] as const,
  details: (purchaseId: string) => [...PURCHASES, 'details', purchaseId] as const,
  vendorSearch: (search: string, activeOnly: boolean) =>
    [...VENDORS, 'lookup', activeOnly ? 'active' : 'all', search] as const,
  vendorOption: (vendorId: string) => [...VENDORS, 'lookup', 'option', vendorId] as const,
}
