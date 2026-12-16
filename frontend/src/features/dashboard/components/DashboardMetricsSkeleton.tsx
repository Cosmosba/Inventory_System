import { Skeleton } from '@/components/ui/skeleton'

/** Placeholder in the dashboard's layout while the figures load. */
export function DashboardMetricsSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading inventory figures">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-32 rounded-xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-64 rounded-xl" />
        ))}
      </div>
    </div>
  )
}
