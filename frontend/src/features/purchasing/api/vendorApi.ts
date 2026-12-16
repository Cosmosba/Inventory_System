import type { LookupOption } from '@/components/forms/LookupCombobox'
import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type { CreateVendorRequest, Vendor } from '../types/purchase.types'

/**
 * Vendors, as far as purchasing needs them: options for the vendor pickers
 * (GET /api/vendors, requires vendors.view) and adding a vendor from the
 * purchase form (POST /api/vendors, requires vendors.create). Vendor
 * management (editing, deactivating) has no screen yet.
 */

export const VENDOR_LOOKUP_PAGE_SIZE = 25

export function toVendorOption(vendor: Pick<Vendor, 'id' | 'name' | 'contactName' | 'email' | 'isActive'>): LookupOption {
  const details = [vendor.contactName, vendor.email].filter(Boolean).join(' · ')
  return {
    value: vendor.id,
    label: vendor.name,
    description: vendor.isActive ? details || undefined : ['Inactive', details].filter(Boolean).join(' · '),
  }
}

export interface VendorLookupResult {
  options: LookupOption[]
  total: number
}

/** GET /api/vendors?search=… as options. `activeOnly` lists only vendors a purchase may be placed with. */
export async function searchVendorOptions(search: string, activeOnly: boolean, signal?: AbortSignal): Promise<VendorLookupResult> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<Vendor>>>('/vendors', {
    query: { search: search.trim(), isActive: activeOnly ? 'true' : undefined, page: 1, pageSize: VENDOR_LOOKUP_PAGE_SIZE },
    signal,
  })
  return { options: response.data.items.map(toVendorOption), total: response.data.total }
}

/** GET /api/vendors/:id as an option, to label a vendor filter that arrived in the URL. */
export async function fetchVendorOption(vendorId: string, signal?: AbortSignal): Promise<LookupOption> {
  const response = await apiClient.get<ApiSuccessResponse<{ vendor: Vendor }>>(`/vendors/${encodeURIComponent(vendorId)}`, { signal })
  return toVendorOption(response.data.vendor)
}

/** POST /api/vendors — requires vendors.create. */
export async function createVendor(body: CreateVendorRequest): Promise<Vendor> {
  const response = await apiClient.post<ApiSuccessResponse<{ vendor: Vendor }>>('/vendors', body)
  return response.data.vendor
}
