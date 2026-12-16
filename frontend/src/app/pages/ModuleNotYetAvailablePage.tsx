import { Construction } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { getModule, type ModuleId } from '@/config/moduleRegistry'
import { ROUTE_PATHS } from '@/config/routePaths'

/**
 * Route content for a module that is in the navigation but not built yet.
 * States plainly that the module is not available: no sample or placeholder
 * data is shown.
 */
export function ModuleNotYetAvailablePage({ moduleId }: { moduleId: ModuleId }) {
  const appModule = getModule(moduleId)

  return (
    <PageContainer>
      <PageHeader title={appModule.label} description={appModule.description} />
      <div className="rounded-xl border bg-card shadow-card">
        <EmptyState
          icon={Construction}
          title="This module is not available yet"
          description={`${appModule.label} is planned for a later release of the application. Nothing on this page is in use yet.`}
          action={
            <Button asChild variant="outline">
              <Link to={ROUTE_PATHS.dashboard}>Back to the dashboard</Link>
            </Button>
          }
        />
      </div>
    </PageContainer>
  )
}
