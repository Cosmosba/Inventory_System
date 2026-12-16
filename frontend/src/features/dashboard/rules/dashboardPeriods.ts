import { getTodayAsIsoDate } from '@/lib/formatting/dateFormatting'
import type { DashboardPeriodRange } from '../types/dashboard.types'

/** The periods offered for the dashboard's activity figures. */
export const DASHBOARD_PERIODS = ['all', '30d', '90d', 'year'] as const
export type DashboardPeriod = (typeof DASHBOARD_PERIODS)[number]
export const DEFAULT_DASHBOARD_PERIOD: DashboardPeriod = 'all'

export const DASHBOARD_PERIOD_LABELS: Record<DashboardPeriod, string> = {
  all: 'All time',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  year: 'This year',
}

export function isDashboardPeriod(value: string | null): value is DashboardPeriod {
  return value !== null && (DASHBOARD_PERIODS as readonly string[]).includes(value)
}

/**
 * The period as the backend's inclusive dateFrom/dateTo, ending today in the
 * user's calendar. (The backend applies the dates as UTC days.)
 */
export function getDashboardPeriodRange(period: DashboardPeriod, now: Date = new Date()): DashboardPeriodRange {
  if (period === 'all') return { dateFrom: '', dateTo: '' }
  const dateTo = getTodayAsIsoDate(now)
  if (period === 'year') return { dateFrom: `${now.getFullYear()}-01-01`, dateTo }
  const start = new Date(now)
  start.setDate(start.getDate() - (period === '30d' ? 29 : 89))
  return { dateFrom: getTodayAsIsoDate(start), dateTo }
}
