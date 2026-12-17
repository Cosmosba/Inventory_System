import { describe, expect, it } from 'vitest'
import { formatRepairCost } from '@/features/maintenance/formatting/maintenancePresentation'
import {
  canSendAssetForMaintenance,
  getAvailableMaintenanceActions,
  getMaintenanceBlockReason,
  isOpenMaintenance,
} from '@/features/maintenance/rules/maintenanceRules'
import {
  cancelMaintenanceFormSchema,
  getCancelMaintenanceFormDefaults,
  getResolveMaintenanceFormDefaults,
  resolveMaintenanceFormSchema,
  toCancelMaintenanceRequest,
  toResolveMaintenanceRequest,
} from '@/features/maintenance/schemas/closeMaintenanceFormSchemas'
import {
  createReportMaintenanceFormSchema,
  getReportMaintenanceFormDefaults,
  toOpenMaintenanceRequest,
} from '@/features/maintenance/schemas/reportMaintenanceFormSchema'
import {
  getUpdateMaintenanceFormDefaults,
  toUpdateMaintenanceRequest,
  updateMaintenanceFormSchema,
} from '@/features/maintenance/schemas/updateMaintenanceFormSchema'
import { CANCELLED_RECORD, IN_PROGRESS_RECORD, REPORTED_RECORD, RESOLVED_RECORD } from '../../support/maintenanceFixtures'

const ALL = { update: true, close: true }

describe('maintenance workflow rules', () => {
  it('offers start only for reported records, and edit, resolve and cancel for open ones', () => {
    expect(getAvailableMaintenanceActions(ALL, REPORTED_RECORD)).toEqual({ edit: true, start: true, resolve: true, cancel: true })
    expect(getAvailableMaintenanceActions(ALL, IN_PROGRESS_RECORD)).toEqual({ edit: true, start: false, resolve: true, cancel: true })
    for (const closed of [RESOLVED_RECORD, CANCELLED_RECORD]) {
      expect(isOpenMaintenance(closed)).toBe(false)
      expect(getAvailableMaintenanceActions(ALL, closed)).toEqual({ edit: false, start: false, resolve: false, cancel: false })
    }
  })

  it('follows the permissions: maintenance.update edits and starts, maintenance.close resolves and cancels', () => {
    expect(getAvailableMaintenanceActions({ update: true, close: false }, REPORTED_RECORD)).toEqual({
      edit: true,
      start: true,
      resolve: false,
      cancel: false,
    })
    expect(getAvailableMaintenanceActions({ update: false, close: true }, REPORTED_RECORD)).toEqual({
      edit: false,
      start: false,
      resolve: true,
      cancel: true,
    })
  })

  it('accepts only available assets, as the backend does, and says why others are refused', () => {
    expect(canSendAssetForMaintenance('AVAILABLE')).toBe(true)
    for (const status of ['ASSIGNED', 'UNDER_MAINTENANCE', 'RETIRED', 'DISPOSED'] as const) {
      expect(canSendAssetForMaintenance(status)).toBe(false)
      expect(getMaintenanceBlockReason(status)).toBeTruthy()
    }
    expect(getMaintenanceBlockReason('ASSIGNED')).toMatch(/return/i)
  })
})

describe('report maintenance form', () => {
  const schema = createReportMaintenanceFormSchema('2026-12-17')

  it('requires the asset, the problem and a reported date that is not in the future', () => {
    const result = schema.safeParse({ ...getReportMaintenanceFormDefaults('', '2026-12-17'), reportedDate: '2026-12-18', problemDescription: '   ' })
    expect(result.success).toBe(false)
    const messages = result.error!.issues.map((issue) => issue.message)
    expect(messages).toContain('Select the asset that needs maintenance.')
    expect(messages).toContain('Describe the problem.')
    expect(messages).toContain('The reported date cannot be in the future.')
    expect(schema.safeParse({ ...getReportMaintenanceFormDefaults('a', '2026-12-17'), problemDescription: 'x', reportedDate: '2026-02-30' }).success).toBe(false)
  })

  it('trims text and leaves out optional fields left blank', () => {
    const values = schema.parse({
      assetId: 'asset-1',
      problemDescription: '  Fan noise  ',
      reportedDate: '2026-12-17',
      technician: '   ',
      assignedToUserId: '',
      notes: '  Urgent ',
    })
    expect(toOpenMaintenanceRequest(values)).toEqual({
      assetId: 'asset-1',
      problemDescription: 'Fan noise',
      reportedDate: '2026-12-17',
      notes: 'Urgent',
    })
  })

  it('enforces the backend text limits', () => {
    const result = schema.safeParse({
      ...getReportMaintenanceFormDefaults('asset-1', '2026-12-17'),
      problemDescription: 'x'.repeat(5001),
      technician: 't'.repeat(151),
    })
    expect(result.success).toBe(false)
    expect(result.error!.issues.map((issue) => issue.path[0])).toEqual(['problemDescription', 'technician'])
  })
})

describe('edit maintenance form', () => {
  it('sends only changed fields, clearing as null and costs as numbers', () => {
    const values = updateMaintenanceFormSchema.parse({
      ...getUpdateMaintenanceFormDefaults(IN_PROGRESS_RECORD),
      technician: '',
      repairCost: '60',
    })
    expect(toUpdateMaintenanceRequest(IN_PROGRESS_RECORD, values, true)).toEqual({ technician: null, repairCost: 60 })
  })

  it('sends nothing when nothing changed, and never the responsible user without users.view', () => {
    const unchanged = updateMaintenanceFormSchema.parse(getUpdateMaintenanceFormDefaults(IN_PROGRESS_RECORD))
    expect(toUpdateMaintenanceRequest(IN_PROGRESS_RECORD, unchanged, true)).toEqual({})
    const cleared = updateMaintenanceFormSchema.parse({ ...unchanged, assignedToUserId: '' })
    expect(toUpdateMaintenanceRequest(IN_PROGRESS_RECORD, cleared, true)).toEqual({ assignedToUserId: null })
    expect(toUpdateMaintenanceRequest(IN_PROGRESS_RECORD, cleared, false)).toEqual({})
  })

  it('rejects negative, over-precise and too-large costs (DECIMAL(10,2))', () => {
    const base = getUpdateMaintenanceFormDefaults(REPORTED_RECORD)
    for (const repairCost of ['-5', '12.345', '100000000', '12,50', 'GHS 20']) {
      expect(updateMaintenanceFormSchema.safeParse({ ...base, repairCost }).success).toBe(false)
    }
    expect(updateMaintenanceFormSchema.safeParse({ ...base, repairCost: '99999999.99' }).success).toBe(true)
  })
})

describe('resolve and cancel forms', () => {
  it('always sends the condition; other fields only when changed, so existing notes are kept', () => {
    const defaults = getResolveMaintenanceFormDefaults(IN_PROGRESS_RECORD)
    expect(defaults).toMatchObject({ resolvedCondition: 'GOOD', repairDescription: 'Display cable reseated', repairCost: '45.50' })
    expect(toResolveMaintenanceRequest(IN_PROGRESS_RECORD, resolveMaintenanceFormSchema.parse(defaults))).toEqual({
      resolvedCondition: 'GOOD',
    })
    const changed = resolveMaintenanceFormSchema.parse({ ...defaults, resolvedCondition: 'FAIR', repairCost: '80' })
    expect(toResolveMaintenanceRequest(IN_PROGRESS_RECORD, changed)).toEqual({ resolvedCondition: 'FAIR', repairCost: 80 })
  })

  it('cancels without touching the notes unless they were changed', () => {
    const defaults = getCancelMaintenanceFormDefaults(REPORTED_RECORD)
    expect(toCancelMaintenanceRequest(REPORTED_RECORD, cancelMaintenanceFormSchema.parse(defaults))).toEqual({})
    expect(toCancelMaintenanceRequest(REPORTED_RECORD, cancelMaintenanceFormSchema.parse({ notes: ' Duplicate report ' }))).toEqual({
      notes: 'Duplicate report',
    })
    expect(toCancelMaintenanceRequest(REPORTED_RECORD, cancelMaintenanceFormSchema.parse({ notes: '' }))).toEqual({ notes: null })
  })

  it('formats repair costs with two decimals and no currency', () => {
    expect(formatRepairCost('120')).toBe((120).toLocaleString(undefined, { minimumFractionDigits: 2 }))
    expect(formatRepairCost(null)).toBeNull()
  })
})
