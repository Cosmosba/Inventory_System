import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { DASHBOARD_PERIOD_LABELS, DASHBOARD_PERIODS, type DashboardPeriod } from '../rules/dashboardPeriods'

/** The period of the activity figures (current-state figures ignore it). */
export function DashboardPeriodSelect({
  value,
  onChange,
}: {
  value: DashboardPeriod
  onChange: (period: DashboardPeriod) => void
}) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as DashboardPeriod)}>
      <SelectTrigger aria-label="Activity period" className="w-full bg-background sm:w-44">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {DASHBOARD_PERIODS.map((period) => (
          <SelectItem key={period} value={period}>
            {DASHBOARD_PERIOD_LABELS[period]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
