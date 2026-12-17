import type { MaintenanceRecord } from '@/features/maintenance/types/maintenance.types'
import { LEGACY_LAPTOP } from './assetFixtures'

/** Maintenance records shaped like the /api/maintenance responses. Fixtures for MOCKED tests only. */

const laptopAsset = {
  id: LEGACY_LAPTOP.id,
  assetTag: LEGACY_LAPTOP.assetTag,
  name: LEGACY_LAPTOP.name,
  status: 'UNDER_MAINTENANCE' as const,
  condition: LEGACY_LAPTOP.condition,
  category: { id: LEGACY_LAPTOP.category.id, name: LEGACY_LAPTOP.category.name },
}

/** Reported, not started; the laptop is under maintenance. */
export const REPORTED_RECORD: MaintenanceRecord = {
  id: 'mnt-reported',
  assetId: LEGACY_LAPTOP.id,
  problemDescription: 'Screen flickers after a few minutes',
  repairDescription: null,
  status: 'REPORTED',
  reportedDate: '2026-12-10T00:00:00.000Z',
  startedDate: null,
  resolvedDate: null,
  repairCost: null,
  technician: 'Kwame Ofori',
  assignedToUserId: null,
  notes: 'Reported by the front desk',
  createdByUserId: 'user-1',
  createdAt: '2026-12-10T09:00:00.000Z',
  updatedAt: '2026-12-10T09:00:00.000Z',
  asset: laptopAsset,
  assignedTo: null,
  createdBy: { id: 'user-1', username: 'it.officer' },
}

export const IN_PROGRESS_RECORD: MaintenanceRecord = {
  ...REPORTED_RECORD,
  id: 'mnt-progress',
  status: 'IN_PROGRESS',
  startedDate: '2026-12-11T00:00:00.000Z',
  repairDescription: 'Display cable reseated',
  repairCost: '45.50',
  assignedToUserId: 'user-2',
  assignedTo: { id: 'user-2', username: 'tech.lead' },
  asset: { ...laptopAsset, id: 'asset-internal-9', assetTag: 'LAP-2024-0009', name: 'emP-LAP009' },
  assetId: 'asset-internal-9',
}

/** Closed: the asset is back in service. */
export const RESOLVED_RECORD: MaintenanceRecord = {
  ...REPORTED_RECORD,
  id: 'mnt-resolved',
  status: 'RESOLVED',
  problemDescription: 'Battery does not charge',
  startedDate: '2026-11-02T00:00:00.000Z',
  resolvedDate: '2026-11-04T00:00:00.000Z',
  reportedDate: '2026-11-01T00:00:00.000Z',
  repairDescription: 'Battery replaced',
  repairCost: '120.00',
  notes: null,
  asset: { ...laptopAsset, status: 'AVAILABLE' },
}

export const CANCELLED_RECORD: MaintenanceRecord = {
  ...REPORTED_RECORD,
  id: 'mnt-cancelled',
  status: 'CANCELLED',
  reportedDate: '2026-10-01T00:00:00.000Z',
  problemDescription: 'Keyboard sticky',
  notes: 'Cleaned by the user; no repair needed',
  asset: { ...laptopAsset, status: 'AVAILABLE' },
}
