import { FileQuestion } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { Button } from '@/components/ui/button'
import { ROUTE_PATHS } from '@/config/routePaths'

/** Unknown URL inside the application. */
export function NotFoundPage() {
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card shadow-card">
        <EmptyState
          icon={FileQuestion}
          title="Page not found"
          description="The address may be mistyped, or the page may have moved."
          action={
            <Button asChild variant="outline">
              <Link to={ROUTE_PATHS.dashboard}>Go to the dashboard</Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}
