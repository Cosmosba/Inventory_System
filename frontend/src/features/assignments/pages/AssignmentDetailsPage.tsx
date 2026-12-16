import { useState } from 'react'
import { Undo2 } from 'lucide-react'
import { useParams } from 'react-router'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { ROUTE_PATHS } from '@/config/routePaths'
import { AssignmentDetailsSections } from '../components/AssignmentDetailsSections'
import { AssignmentStateBadge } from '../components/AssignmentStateBadge'
import { ReturnAssetDialog } from '../components/ReturnAssetDialog'
import { formatRecipientName } from '../formatting/assignmentPresentation'
import { useAssignmentDetails } from '../hooks/useAssignmentQueries'
import { useAssignmentPermissions } from '../hooks/useAssignmentPermissions'
import { isOpenAssignment } from '../rules/assignmentRules'

/** /assignments/:assignmentId */
export function AssignmentDetailsPage() {
  const { assignmentId = '' } = useParams()
  const query = useAssignmentDetails(assignmentId)
  const permissions = useAssignmentPermissions()
  const [isReturning, setIsReturning] = useState(false)
  const assignment = query.data

  return (
    <PageContainer>
      <BackLink to={ROUTE_PATHS.assignments} label="Assignments" />
      {!assignment ? (
        <RecordLoadState
          query={query}
          recordLabel="assignment"
          backPath={ROUTE_PATHS.assignments}
          backLabel="Back to assignments"
        />
      ) : (
        <>
          <PageHeader
            title={`Assignment of ${assignment.asset.assetTag}`}
            description={
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium text-foreground">{formatRecipientName(assignment.employee)}</span>
                <AssignmentStateBadge assignment={assignment} />
              </span>
            }
            actions={
              permissions.return && isOpenAssignment(assignment) ? (
                <Button variant="outline" onClick={() => setIsReturning(true)}>
                  <Undo2 aria-hidden />
                  Return asset
                </Button>
              ) : null
            }
          />
          <AssignmentDetailsSections assignment={assignment} permissions={permissions} />
          {isReturning && isOpenAssignment(assignment) ? (
            <ReturnAssetDialog assignment={assignment} open onOpenChange={setIsReturning} />
          ) : null}
        </>
      )}
    </PageContainer>
  )
}
