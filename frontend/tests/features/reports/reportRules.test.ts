import { describe, expect, it } from 'vitest'
import { REPORT_CATALOGUE, getReportDefinition } from '@/features/reports'
import { sanitizeFilterValue } from '@/features/reports/catalogue/reportFilters'
import { describeExportError } from '@/features/reports/formatting/exportErrors'
import { formatResolutionHours } from '@/features/reports/formatting/reportPresentation'
import { EXPORT_REPORT_TYPES } from '@/features/reports/types/report.types'
import { ApiError } from '@/lib/api/apiError'

describe('report catalogue', () => {
  it('offers every export type of the backend exactly once', () => {
    const types = REPORT_CATALOGUE.flatMap((report) => (report.export ? [report.export.type] : []))
    expect([...types].sort()).toEqual([...EXPORT_REPORT_TYPES].sort())
  })

  it('has unique ids and something to show or download for every report', () => {
    const ids = REPORT_CATALOGUE.map((report) => report.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const report of REPORT_CATALOGUE) expect(report.preview ?? report.export).toBeDefined()
    expect(getReportDefinition('no-such-report')).toBeUndefined()
  })

  it('does not send filters the strict export endpoints refuse', () => {
    for (const id of ['assets-by-category', 'assets-by-department', 'assets-by-location', 'asset-value', 'stock-summary', 'outstanding-purchases']) {
      expect(getReportDefinition(id)!.export!.filters).toEqual([])
    }
  })
})

describe('report filter values from the URL', () => {
  it('keeps only values the backend accepts', () => {
    expect(sanitizeFilterValue('dateFrom', '2026-12-01')).toBe('2026-12-01')
    expect(sanitizeFilterValue('dateFrom', '1/12/2026')).toBe('')
    expect(sanitizeFilterValue('days', '90')).toBe('90')
    expect(sanitizeFilterValue('days', '0')).toBe('')
    expect(sanitizeFilterValue('days', '3651')).toBe('')
    expect(sanitizeFilterValue('vendorId', 'not-a-uuid')).toBe('')
    expect(sanitizeFilterValue('vendorId', '0b9f6b3e-6f1e-4c8a-9d55-2b1f8b7c1a01')).toBe('0b9f6b3e-6f1e-4c8a-9d55-2b1f8b7c1a01')
    expect(sanitizeFilterValue('status', 'RESOLVED', ['REPORTED', 'RESOLVED'])).toBe('RESOLVED')
    expect(sanitizeFilterValue('status', 'ARCHIVED', ['REPORTED', 'RESOLVED'])).toBe('')
    expect(sanitizeFilterValue('technician', `  ${'x'.repeat(200)} `)).toHaveLength(150)
  })
})

describe('export error messages', () => {
  it('explains a refused over-limit export (400 EXPORT_LIMIT_EXCEEDED) and suggests CSV when it would fit', () => {
    const xlsx = describeExportError(
      new ApiError({ status: 400, code: 'EXPORT_LIMIT_EXCEEDED', message: 'Too many rows', data: { rowCount: 23_000, limit: 20_000, format: 'xlsx' } }),
    )
    expect(xlsx.title).toBe('The export is too large')
    expect(xlsx.message).toContain('Excel exports are limited to 20,000')
    expect(xlsx.message).toContain('Export as CSV instead')
    const csv = describeExportError(
      new ApiError({ status: 400, code: 'EXPORT_LIMIT_EXCEEDED', message: 'Too many rows', data: { rowCount: 60_000, limit: 50_000, format: 'csv' } }),
    )
    expect(csv.message).toContain('Nothing was cut off')
  })

  it('explains a busy server (503) with the wait it asked for', () => {
    const busy = describeExportError(new ApiError({ status: 503, code: 'EXPORT_CONCURRENCY_LIMIT', message: 'Busy', retryAfterSeconds: 10 }))
    expect(busy.message).toContain('in about 10 seconds')
  })

  it('explains permission, filter and interrupted-download failures', () => {
    expect(describeExportError(new ApiError({ status: 403, code: 'FORBIDDEN', message: 'Forbidden' })).title).toBe('You cannot export reports')
    expect(
      describeExportError(new ApiError({ status: 400, code: 'VALIDATION_ERROR', message: 'Invalid', fieldErrors: { dateFrom: ['Invalid date'] } })).message,
    ).toBe('dateFrom: Invalid date')
    expect(describeExportError(new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'The download was interrupted before it finished.' })).message).toContain(
      'No file was saved',
    )
    expect(describeExportError(new ApiError({ status: 500, code: 'INTERNAL', message: 'Server error' })).title).toBe('The export failed')
  })
})

describe('report presentation', () => {
  it('shows the backend’s day-granular resolution hours as days', () => {
    expect(formatResolutionHours(null)).toBeNull()
    expect(formatResolutionHours(24)).toBe('1 day')
    expect(formatResolutionHours(84)).toBe('3.5 days')
  })
})
