import { ShieldX } from 'lucide-react'
import { Link } from 'react-router'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { Button } from '@/components/ui/button'
import { ROUTE_PATHS } from '@/config/routePaths'

/** Shown inside the shell when the user's permissions do not cover the requested page. */
export function AccessDeniedPage({ moduleLabel }: { moduleLabel?: string }) {
  return (
    <PageContainer>
      <div className="rounded-xl border bg-card shadow-card">
        <EmptyState
          icon={ShieldX}
          title="You do not have access to this page"
          description={
            <>
              Your account does not include permission to use {moduleLabel ? <strong>{moduleLabel}</strong> : 'this page'}.
              If you need access, contact a system administrator.
            </>
          }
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
