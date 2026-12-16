import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router'
import {
  DEFAULT_DASHBOARD_PERIOD,
  getDashboardPeriodRange,
  isDashboardPeriod,
  type DashboardPeriod,
} from '../rules/dashboardPeriods'

const PERIOD_PARAM = 'period'

/** The activity period, kept in the URL (?period=30d) so it survives a refresh. */
export function useDashboardPeriod() {
  const [searchParams, setSearchParams] = useSearchParams()
  const raw = searchParams.get(PERIOD_PARAM)
  const period: DashboardPeriod = isDashboardPeriod(raw) ? raw : DEFAULT_DASHBOARD_PERIOD
  const range = useMemo(() => getDashboardPeriodRange(period), [period])

  const setPeriod = useCallback(
    (next: DashboardPeriod) => {
      setSearchParams(
        (previous) => {
          const params = new URLSearchParams(previous)
          if (next === DEFAULT_DASHBOARD_PERIOD) params.delete(PERIOD_PARAM)
          else params.set(PERIOD_PARAM, next)
          return params
        },
        { replace: true },
      )
    },
    [setSearchParams],
  )

  return { period, range, setPeriod }
}
