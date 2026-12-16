import { useState, type ReactNode } from 'react'
import { ArrowRight, Undo2, UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { ErrorState } from '@/components/feedback/ErrorState'
import { Button } from '@/components/ui/button'
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { ROUTE_PATHS, buildFilteredListPath } from '@/config/routePaths'
import type { AssetDetails } from '@/features/assets'
import { getErrorMessage } from '@/lib/api/apiError'
import { useAssetAssignmentHistory } from '../hooks/useAssignmentQueries'
import { useAssignmentPermissions } from '../hooks/useAssignmentPermissions'
import { canAssignAssetInStatus, isOpenAssignment } from '../rules/assignmentRules'
import { AssignAssetDialog } from './AssignAssetDialog'
import { AssignmentHistoryList } from './AssignmentHistoryList'
import { ReturnAssetDialog } from './ReturnAssetDialog'

interface AssetAssignmentSectionProps {
  asset: AssetDetails
  /** The asset page's own (last five) history, shown to users who may not view assignments. */
  fallback: ReactNode
}

/**
 * The assignments card on an asset's page: the complete assignment history
 * (GET /api/assignments/asset/:assetId) with the assign and return actions.
 */
export function AssetAssignmentSection({ asset, fallback }: AssetAssignmentSectionProps) {
  const permissions = useAssignmentPermissions()
  const history = useAssetAssignmentHistory(asset.id, permissions.view)
  const [dialog, setDialog] = useState<'assign' | 'return' | null>(null)

  if (!permissions.view) return fallback

  const assignments = history.data ?? []
  const openAssignment = assignments.find(isOpenAssignment)
  const canAssign = permissions.assignKnownAsset && canAssignAssetInStatus(asset.status)
  const canReturn = permissions.return && openAssignment !== undefined

  let body: ReactNode
  if (history.isPending) {
    body = (
      <div className="space-y-3" aria-label="Loading assignment history">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    )
  } else if (history.isError) {
    body = (
      <ErrorState
        title="The assignment history could not be loaded"
        message={getErrorMessage(history.error)}
        onRetry={() => void history.refetch()}
      />
    )
  } else {
    body = <AssignmentHistoryList assignments={assignments} linkEmployees={permissions.viewEmployees} />
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Assignments</CardTitle>
        <CardDescription>
          {assignments.length > 0
            ? `Every assignment of this asset, newest first (${assignments.length}).`
            : 'Every assignment of this asset, newest first.'}
        </CardDescription>
        {canAssign || canReturn ? (
          <CardAction className="flex gap-2">
            {canAssign ? (
              <Button size="sm" onClick={() => setDialog('assign')}>
                <UserPlus aria-hidden />
                Assign asset
              </Button>
            ) : null}
            {canReturn ? (
              <Button size="sm" variant="outline" onClick={() => setDialog('return')}>
                <Undo2 aria-hidden />
                Return asset
              </Button>
            ) : null}
          </CardAction>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {body}
        {assignments.length > 0 ? (
          <Link
            to={buildFilteredListPath(ROUTE_PATHS.assignments, { assetId: asset.id })}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Open in the assignment list
            <ArrowRight className="size-4" aria-hidden />
          </Link>
        ) : null}
      </CardContent>
      {canAssign ? (
        <AssignAssetDialog
          open={dialog === 'assign'}
          onOpenChange={(open) => setDialog(open ? 'assign' : null)}
          asset={{ id: asset.id, assetTag: asset.assetTag, name: asset.name }}
        />
      ) : null}
      {openAssignment && dialog === 'return' ? (
        <ReturnAssetDialog
          key={openAssignment.id}
          assignment={openAssignment}
          open
          onOpenChange={(open) => setDialog(open ? 'return' : null)}
        />
      ) : null}
    </Card>
  )
}
