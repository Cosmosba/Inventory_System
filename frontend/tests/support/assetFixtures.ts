import type { Asset, AssetDetails } from '@/features/assets/types/asset.types'

/**
 * Asset records shaped like the responses of /api/assets
 * (server/src/services/assetService.ts). Fixtures for MOCKED tests only.
 *
 * LEGACY_LAPTOP mirrors a record from the organisation's Excel register: its
 * historical Computer Name is held in `name`, separate from the generated
 * asset tag and the manufacturer's serial number.
 */
export const LEGACY_LAPTOP: Asset = {
  id: 'asset-internal-1',
  assetTag: 'LAP-2024-0001',
  serialNumber: '5CG2340XYZ',
  name: 'emP-LAP001',
  categoryId: 'cat-laptops',
  manufacturer: 'HP',
  model: 'EliteBook 840 G9',
  purchaseItemId: null,
  purchaseDate: '2024-03-15T00:00:00.000Z',
  purchaseCost: '1250',
  warrantyExpiryDate: '2027-03-15T00:00:00.000Z',
  condition: 'GOOD',
  status: 'AVAILABLE',
  currentLocationId: 'loc-1',
  currentDepartmentId: 'dept-1',
  currentAssigneeId: null,
  notes: null,
  createdAt: '2024-03-20T09:00:00.000Z',
  updatedAt: '2026-01-10T09:00:00.000Z',
  category: { id: 'cat-laptops', name: 'Laptops', tagPrefix: 'LAP', isSerialized: true },
  currentLocation: { id: 'loc-1', name: 'Head Office', building: 'Main', room: '101' },
  currentDepartment: { id: 'dept-1', name: 'Information Technology', code: 'IT' },
  currentAssignee: null,
}

/** An assigned server: department and location come from the open assignment. */
export const ASSIGNED_SERVER: Asset = {
  ...LEGACY_LAPTOP,
  id: 'asset-internal-2',
  assetTag: 'SVR-2025-0003',
  serialNumber: null,
  name: 'emP-VMHOST01',
  categoryId: 'cat-servers',
  manufacturer: 'Dell',
  model: 'PowerEdge R750',
  purchaseCost: null,
  purchaseDate: null,
  warrantyExpiryDate: null,
  condition: 'FAIR',
  status: 'ASSIGNED',
  currentAssigneeId: 'emp-1',
  category: { id: 'cat-servers', name: 'Servers', tagPrefix: 'SVR', isSerialized: true },
  currentAssignee: { id: 'emp-1', firstName: 'Ama', lastName: 'Mensah', employeeNumber: 'GH-0042' },
}

export const RETIRED_MONITOR: Asset = {
  ...LEGACY_LAPTOP,
  id: 'asset-internal-3',
  assetTag: 'MON-2023-0010',
  serialNumber: 'CN-0J1234-ABCDE',
  name: 'Dell UltraSharp 24',
  categoryId: 'cat-monitors',
  status: 'RETIRED',
  condition: 'POOR',
  currentDepartment: null,
  currentDepartmentId: null,
  category: { id: 'cat-monitors', name: 'Monitors', tagPrefix: 'MON', isSerialized: true },
}

export function withHistory(asset: Asset, assignments: AssetDetails['assignments'] = []): AssetDetails {
  return { ...asset, assignments }
}
