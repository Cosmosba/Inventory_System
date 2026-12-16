import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { CurrentUserSession } from '@/features/auth'
import { getRoleLabel } from '@/lib/permissions/roleLabels'

interface AccountSummaryCardProps {
  session: CurrentUserSession
  accessibleModuleCount: number
}

/** Who is signed in and what their account can reach, from GET /api/auth/me. */
export function AccountSummaryCard({ session, accessibleModuleCount }: AccountSummaryCardProps) {
  const { user, roles } = session

  return (
    <Card className="shadow-card">
      <CardHeader>
        <CardTitle className="text-base">Your account</CardTitle>
        <CardDescription>Access is set by your role. Contact an administrator to change it.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid gap-4 text-sm sm:grid-cols-3">
          <div className="space-y-1">
            <dt className="text-muted-foreground">Signed in as</dt>
            <dd className="font-medium break-all">{user.username}</dd>
            <dd className="text-muted-foreground break-all">{user.email}</dd>
          </div>
          <div className="space-y-1.5">
            <dt className="text-muted-foreground">Role</dt>
            <dd className="flex flex-wrap gap-1">
              {roles.length > 0 ? (
                roles.map((role) => (
                  <Badge key={role} variant="secondary">
                    {getRoleLabel(role)}
                  </Badge>
                ))
              ) : (
                <Badge variant="outline">No role assigned</Badge>
              )}
            </dd>
          </div>
          <div className="space-y-1">
            <dt className="text-muted-foreground">Modules available to you</dt>
            <dd className="text-2xl font-semibold tabular-nums">{accessibleModuleCount}</dd>
          </div>
        </dl>
      </CardContent>
    </Card>
  )
}
