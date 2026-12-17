import { useState } from 'react'
import { KeyRound, UserCheck, UserX } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { DetailList } from '@/components/data-display/DetailList'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ROUTE_PATHS } from '@/config/routePaths'
import { useCurrentUserSession } from '@/features/auth'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { formatPersonName } from '@/lib/formatting/personNameFormatting'
import { AccountStatusDialog } from '../components/AccountStatusDialog'
import { ResetPasswordDialog } from '../components/ResetPasswordDialog'
import { UserAccountAuditHistory } from '../components/UserAccountAuditHistory'
import { UserAccountStatusBadge } from '../components/UserAccountStatusBadge'
import { useUserAccountPermissions } from '../hooks/useUserAccountPermissions'
import { useUserAccountDetails } from '../hooks/useUserAccountQueries'
import { formatRoleName, isOwnAccount } from '../rules/userAccountRules'
import type { UserAccountDetails } from '../types/userAccount.types'

type AccountAction = 'reset' | 'status' | null

/** /administration/users/:userId */
export function UserAccountDetailsPage() {
  const { userId = '' } = useParams()
  const query = useUserAccountDetails(userId)
  const account = query.data

  return (
    <PageContainer>
      <BackLink to={ROUTE_PATHS.userAccounts} label="All user accounts" />
      {!account ? (
        <RecordLoadState
          query={query}
          recordLabel="user account"
          backPath={ROUTE_PATHS.userAccounts}
          backLabel="Back to user accounts"
        />
      ) : (
        <UserAccountDetailsContent account={account} />
      )}
    </PageContainer>
  )
}

function UserAccountDetailsContent({ account }: { account: UserAccountDetails }) {
  const permissions = useUserAccountPermissions()
  const session = useCurrentUserSession()
  const currentUserId = session.data?.user.id
  const ownAccount = isOwnAccount(account.id, currentUserId)
  const [action, setAction] = useState<AccountAction>(null)

  // Your own password is changed with "Change password", and you cannot deactivate yourself here.
  const canReset = permissions.resetPassword && !ownAccount
  const canChangeStatus = account.isActive ? permissions.deactivate && !ownAccount : permissions.activate

  return (
    <>
      <PageHeader
        title={account.username}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <UserAccountStatusBadge isActive={account.isActive} />
            {account.employee ? <span>{formatPersonName(account.employee)}</span> : null}
            {account.roles.length > 0 ? <span>{account.roles.map(formatRoleName).join(', ')}</span> : null}
          </span>
        }
        actions={
          <>
            {canReset ? (
              <Button variant="outline" onClick={() => setAction('reset')}>
                <KeyRound aria-hidden />
                Reset password
              </Button>
            ) : null}
            {canChangeStatus ? (
              <Button variant="outline" onClick={() => setAction('status')}>
                {account.isActive ? <UserX aria-hidden /> : <UserCheck aria-hidden />}
                {account.isActive ? 'Deactivate account' : 'Activate account'}
              </Button>
            ) : null}
          </>
        }
      />

      {ownAccount ? (
        <p className="rounded-lg border bg-muted/40 p-4 text-sm">
          This is your own account. To change your password, use{' '}
          <Link to={ROUTE_PATHS.changePassword} className="font-medium text-primary hover:underline">
            Change password
          </Link>
          . Resetting or deactivating your own account is not offered here, because it would sign you out.
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-6 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Account</CardTitle>
            </CardHeader>
            <CardContent>
              <DetailList
                items={[
                  { label: 'Username', value: account.username },
                  { label: 'Email address', value: account.email },
                  { label: 'Status', value: <UserAccountStatusBadge isActive={account.isActive} /> },
                  {
                    label: 'Password',
                    value: account.mustChangePassword ? (
                      <Badge variant="outline">Temporary — must be changed at next sign-in</Badge>
                    ) : (
                      'Set by the user'
                    ),
                  },
                  { label: 'Created', value: formatDateTime(account.createdAt) },
                  {
                    label: 'Last sign-in',
                    value: account.lastLoginAt ? formatDateTime(account.lastLoginAt) : null,
                    emptyText: 'Never',
                  },
                ]}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Activity</CardTitle>
              <CardDescription>The latest changes to this account, newest first.</CardDescription>
            </CardHeader>
            <CardContent>
              <UserAccountAuditHistory entries={account.auditHistory} currentUserId={currentUserId} />
            </CardContent>
          </Card>
        </div>
        <div className="flex flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>Employee</CardTitle>
              <CardDescription>The person this account belongs to.</CardDescription>
            </CardHeader>
            <CardContent>
              {account.employee ? (
                <DetailList
                  columns={1}
                  items={[
                    { label: 'Name', value: formatPersonName(account.employee) },
                    { label: 'Email address', value: account.employee.email },
                    { label: 'Job title', value: account.employee.jobTitle },
                  ]}
                />
              ) : (
                <p className="text-sm text-muted-foreground">No employee record is linked to this account.</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Role</CardTitle>
              <CardDescription>What the account is allowed to do.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {account.roles.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {account.roles.map((role) => (
                    <li key={role}>
                      <Badge variant="secondary" title={role}>
                        {formatRoleName(role)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">No role is assigned.</p>
              )}
              <p className="text-xs text-muted-foreground">
                The role is set when the account is created. Changing it afterwards is not supported yet.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>

      {action === 'reset' ? <ResetPasswordDialog account={account} onClose={() => setAction(null)} /> : null}
      {action === 'status' ? <AccountStatusDialog account={account} onClose={() => setAction(null)} /> : null}
    </>
  )
}
