import { describe, expect, it } from 'vitest'
import { isAssignmentOverdue, canAssignAssetInStatus } from '@/features/assignments/rules/assignmentRules'
import {
  assignAssetFormSchema,
  getAssignAssetFormDefaults,
  toAssignAssetRequest,
} from '@/features/assignments/schemas/assignAssetFormSchema'
import {
  getReturnAssetFormDefaults,
  returnAssetFormSchema,
  toReturnAssetRequest,
} from '@/features/assignments/schemas/returnAssetFormSchema'
import { formatRecipientName } from '@/features/assignments/formatting/assignmentPresentation'
import { OPEN_ASSIGNMENT, OVERDUE_ASSIGNMENT, RETURNED_ASSIGNMENT } from '../../support/assignmentFixtures'

describe('assignment form schema', () => {
  it('requires the asset and the employee', () => {
    const result = assignAssetFormSchema.safeParse(getAssignAssetFormDefaults())
    expect(result.success).toBe(false)
    const messages = result.error!.issues.map((issue) => issue.message)
    expect(messages).toContain('Select the asset to assign.')
    expect(messages).toContain('Select the employee who receives the asset.')
  })

  it('rejects an impossible expected return date and over-long notes', () => {
    const result = assignAssetFormSchema.safeParse({
      ...getAssignAssetFormDefaults('a'),
      employeeId: 'e',
      expectedReturnDate: '2026-02-30',
      notes: 'x'.repeat(2001),
    })
    expect(result.success).toBe(false)
    expect(result.error!.issues.map((issue) => issue.path[0])).toEqual(['expectedReturnDate', 'notes'])
  })

  it('sends only the filled-in optional fields, trimmed', () => {
    const values = assignAssetFormSchema.parse({
      ...getAssignAssetFormDefaults('asset-1'),
      employeeId: 'emp-1',
      notes: '   ',
    })
    expect(toAssignAssetRequest(values)).toEqual({ assetId: 'asset-1', employeeId: 'emp-1' })
    const full = assignAssetFormSchema.parse({
      assetId: 'asset-1',
      employeeId: 'emp-1',
      locationId: 'loc-1',
      expectedReturnDate: '2026-12-31',
      notes: ' Spare charger ',
    })
    expect(toAssignAssetRequest(full)).toEqual({
      assetId: 'asset-1',
      employeeId: 'emp-1',
      locationId: 'loc-1',
      expectedReturnDate: '2026-12-31',
      notes: 'Spare charger',
    })
  })
})

describe('return form schema', () => {
  it('starts from the asset’s current condition and requires a known condition', () => {
    expect(getReturnAssetFormDefaults('FAIR').returnCondition).toBe('FAIR')
    expect(returnAssetFormSchema.safeParse({ returnCondition: 'BROKEN', returnNotes: '' }).success).toBe(false)
  })

  it('omits blank return notes', () => {
    expect(toReturnAssetRequest(returnAssetFormSchema.parse({ returnCondition: 'GOOD', returnNotes: '  ' }))).toEqual({
      returnCondition: 'GOOD',
    })
    expect(
      toReturnAssetRequest(returnAssetFormSchema.parse({ returnCondition: 'DAMAGED', returnNotes: ' Cracked ' })),
    ).toEqual({ returnCondition: 'DAMAGED', returnNotes: 'Cracked' })
  })
})

describe('assignment rules', () => {
  it('allows assigning available assets only', () => {
    expect(canAssignAssetInStatus('AVAILABLE')).toBe(true)
    for (const status of ['ASSIGNED', 'UNDER_MAINTENANCE', 'RETIRED', 'DISPOSED'] as const) {
      expect(canAssignAssetInStatus(status)).toBe(false)
    }
  })

  it('treats an open assignment past its expected return date as overdue, and nothing else', () => {
    expect(isAssignmentOverdue(OVERDUE_ASSIGNMENT, '2026-01-16')).toBe(true)
    // Due today is not overdue.
    expect(isAssignmentOverdue(OVERDUE_ASSIGNMENT, '2026-01-15')).toBe(false)
    // No due date recorded: never overdue.
    expect(isAssignmentOverdue(OPEN_ASSIGNMENT, '2030-01-01')).toBe(false)
    // Returned: never overdue.
    expect(isAssignmentOverdue({ ...RETURNED_ASSIGNMENT, expectedReturnDate: '2025-01-10T00:00:00.000Z' }, '2026-01-01')).toBe(false)
  })

  it('names the recipient with the employee number when there is one', () => {
    expect(formatRecipientName(OPEN_ASSIGNMENT.employee)).toBe('Ama Mensah (No. GH-0042)')
    expect(formatRecipientName(RETURNED_ASSIGNMENT.employee)).toBe('Kofi Asare')
  })
})
