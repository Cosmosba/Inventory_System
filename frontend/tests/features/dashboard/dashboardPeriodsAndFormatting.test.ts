import { describe, expect, it } from 'vitest'
import {
  formatAmount,
  formatResolutionTime,
  formatShare,
  getStatusLabel,
  MAINTENANCE_STATUS_LABELS,
} from '@/features/dashboard/formatting/dashboardFormatting'
import { getDashboardPeriodRange, isDashboardPeriod } from '@/features/dashboard/rules/dashboardPeriods'

describe('dashboard periods', () => {
  const now = new Date(2026, 11, 16, 10, 0) // 16 Dec 2026, local time

  it('sends no dates for all time', () => {
    expect(getDashboardPeriodRange('all', now)).toEqual({ dateFrom: '', dateTo: '' })
  })

  it('counts the last 30 and 90 days including today, in the user’s calendar', () => {
    expect(getDashboardPeriodRange('30d', now)).toEqual({ dateFrom: '2026-11-17', dateTo: '2026-12-16' })
    expect(getDashboardPeriodRange('90d', now)).toEqual({ dateFrom: '2026-09-18', dateTo: '2026-12-16' })
  })

  it('starts this year on 1 January', () => {
    expect(getDashboardPeriodRange('year', now)).toEqual({ dateFrom: '2026-01-01', dateTo: '2026-12-16' })
  })

  it('accepts only known periods', () => {
    expect(isDashboardPeriod('30d')).toBe(true)
    expect(isDashboardPeriod('7d')).toBe(false)
    expect(isDashboardPeriod(null)).toBe(false)
  })
})

describe('dashboard formatting', () => {
  it('formats decimal strings with two decimals and keeps unreadable values as sent', () => {
    expect(formatAmount('284500.5')).toMatch(/284.500[.,]50/)
    expect(formatAmount('n/a')).toBe('n/a')
  })

  it('gives shares of a whole, and 0% of an empty whole', () => {
    expect(formatShare(1, 4)).toMatch(/25\s?%/)
    expect(formatShare(0, 0)).toMatch(/0\s?%/)
  })

  it('shows resolution time in days, as the backend measures whole days', () => {
    expect(formatResolutionTime(0)).toBe('Same day')
    expect(formatResolutionTime(24)).toBe('1 day')
    expect(formatResolutionTime(84)).toBe('3.5 days')
  })

  it('labels known statuses and passes unknown ones through', () => {
    expect(getStatusLabel(MAINTENANCE_STATUS_LABELS, 'IN_PROGRESS')).toBe('In progress')
    expect(getStatusLabel(MAINTENANCE_STATUS_LABELS, 'ON_HOLD')).toBe('ON_HOLD')
  })
})
