import { useEffect } from 'react'
import { CircleCheck } from 'lucide-react'
import { useNavigate, useSearchParams } from 'react-router'
import { DetailList } from '@/components/data-display/DetailList'
import { EmptyState } from '@/components/feedback/EmptyState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { RECORD_PATHS, ROUTE_PATHS } from '@/config/routePaths'
import { CreateUserAccountForm } from '../components/CreateUserAccountForm'
import { LeavePasswordScreenDialog } from '../components/LeavePasswordScreenDialog'
import { TemporaryPasswordPanel } from '../components/TemporaryPasswordPanel'
import { useCreateUserAccount } from '../hooks/useUserAccountMutations'
import { useTemporaryPasswordLeaveGuard } from '../hooks/useTemporaryPasswordLeaveGuard'
import { useUserAccountPermissions } from '../hooks/useUserAccountPermissions'
import { formatRoleName } from '../rules/userAccountRules'

/**
 * /administration/users/new — creates an account for an existing employee,
 * then shows its temporary password once. `?employeeId=` preselects the
 * employee (an internal id, not sensitive).
 *
 * The password is read from the mutation's result while this page shows it.
 * "Done" discards it before leaving; leaving any other way asks first, and the
 * mutation is discarded when the page unmounts.
 */
export function NewUserAccountPage() {
  const permissions = useUserAccountPermissions()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const mutation = useCreateUserAccount()
  const { reset: resetMutation } = mutation
  const created = mutation.data
  const { blocker, allowNavigation } = useTemporaryPasswordLeaveGuard(created !== undefined)

  useEffect(() => () => resetMutation(), [resetMutation])

  function finish() {
    if (!created) return
    const accountPath = RECORD_PATHS.userAccount(created.user.id)
    allowNavigation()
    resetMutation()
    // Replace this page in the history, so Back does not return to an empty success screen.
    void navigate(accountPath, { replace: true })
  }

  return (
    <PageContainer>
      <BackLink to={ROUTE_PATHS.userAccounts} label="All user accounts" />
      <PageHeader
        title="Create user account"
        description="Give an existing employee a sign-in account. A temporary password is generated; the employee must change it at first sign-in."
      />
      {!permissions.create ? (
        <EmptyState
          title="You cannot create user accounts"
          description={
            permissions.createWithoutEmployeeAccess
              ? 'Creating an account also requires permission to view employees, to choose the employee it belongs to. Contact an administrator if you need it.'
              : 'Creating user accounts requires the account creation permission. Contact an administrator if you need it.'
          }
        />
      ) : created ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CircleCheck aria-hidden className="size-5 text-emerald-600" />
              Account created
            </CardTitle>
            <CardDescription>
              {created.user.username} can now sign in with the temporary password below.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <DetailList
              items={[
                { label: 'Username', value: created.user.username },
                { label: 'Email address', value: created.user.email },
                { label: 'Role', value: formatRoleName(created.user.role) },
              ]}
              columns={3}
            />
            <TemporaryPasswordPanel password={created.temporaryPassword} accountLabel={created.user.username} />
          </CardContent>
          <CardFooter className="justify-end">
            <Button onClick={finish}>Done — open the account</Button>
          </CardFooter>
        </Card>
      ) : (
        <Card>
          <CardContent className="pt-6">
            <CreateUserAccountForm
              initialEmployeeId={searchParams.get('employeeId') ?? ''}
              isPending={mutation.isPending}
              onSubmit={async (request) => {
                await mutation.mutateAsync(request)
              }}
              onCancel={() => void navigate(ROUTE_PATHS.userAccounts)}
            />
          </CardContent>
        </Card>
      )}
      <LeavePasswordScreenDialog blocker={blocker} />
    </PageContainer>
  )
}
