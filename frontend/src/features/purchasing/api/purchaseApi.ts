import { apiClient } from '@/lib/api/apiClient'
import type { ApiSuccessResponse, PaginatedResult } from '@/lib/api/apiResponse.types'
import type {
  CreatePurchaseRequest,
  Purchase,
  PurchaseDetails,
  PurchaseListParams,
  ReceivePurchaseRequest,
  ReceivePurchaseResult,
  UpdatePurchaseRequest,
} from '../types/purchase.types'

/**
 * Calls to /api/purchases: list, details, create, update (including the
 * lines, while DRAFT), confirm, cancel and receive. Receiving has its own
 * endpoint; a purchase's received quantities are never sent in an update.
 */

type PurchaseResponse = ApiSuccessResponse<{ purchase: Purchase }>

function purchasePath(purchaseId: string, suffix = ''): string {
  return `/purchases/${encodeURIComponent(purchaseId)}${suffix}`
}

/** GET /api/purchases — requires purchases.view. Searches reference, document reference and notes. */
export async function listPurchases(params: PurchaseListParams, signal?: AbortSignal): Promise<PaginatedResult<Purchase>> {
  const response = await apiClient.get<ApiSuccessResponse<PaginatedResult<Purchase>>>('/purchases', {
    query: {
      search: params.search.trim(),
      vendorId: params.vendorId,
      status: params.status,
      dateFrom: params.dateFrom,
      dateTo: params.dateTo,
      sortBy: params.sortBy,
      sortOrder: params.sortOrder,
      page: params.page,
      pageSize: params.pageSize,
    },
    signal,
  })
  return response.data
}

/** GET /api/purchases/:id — requires purchases.view. Includes the receipts. */
export async function getPurchase(purchaseId: string, signal?: AbortSignal): Promise<PurchaseDetails> {
  const response = await apiClient.get<ApiSuccessResponse<{ purchase: PurchaseDetails }>>(purchasePath(purchaseId), { signal })
  return response.data.purchase
}

/** POST /api/purchases — requires purchases.create. New purchases are DRAFT. */
export async function createPurchase(body: CreatePurchaseRequest): Promise<Purchase> {
  const response = await apiClient.post<PurchaseResponse>('/purchases', body)
  return response.data.purchase
}

/** PATCH /api/purchases/:id — requires purchases.update. */
export async function updatePurchase(purchaseId: string, body: UpdatePurchaseRequest): Promise<Purchase> {
  const response = await apiClient.patch<PurchaseResponse>(purchasePath(purchaseId), body)
  return response.data.purchase
}

/** POST /api/purchases/:id/confirm — requires purchases.confirm. DRAFT → CONFIRMED. */
export async function confirmPurchase(purchaseId: string): Promise<Purchase> {
  const response = await apiClient.post<PurchaseResponse>(purchasePath(purchaseId, '/confirm'))
  return response.data.purchase
}

/** POST /api/purchases/:id/cancel — requires purchases.cancel. Rejected once anything was received. */
export async function cancelPurchase(purchaseId: string): Promise<Purchase> {
  const response = await apiClient.post<PurchaseResponse>(purchasePath(purchaseId, '/cancel'))
  return response.data.purchase
}

/**
 * POST /api/purchases/:id/receive — requires purchases.receive. Records one
 * receipt for the chosen lines: asset lines register one asset per unit,
 * stock lines add PURCHASE movements. Only CONFIRMED purchases can receive.
 */
export async function receivePurchase(purchaseId: string, body: ReceivePurchaseRequest): Promise<ReceivePurchaseResult> {
  const response = await apiClient.post<ApiSuccessResponse<ReceivePurchaseResult>>(purchasePath(purchaseId, '/receive'), body)
  return response.data
}
