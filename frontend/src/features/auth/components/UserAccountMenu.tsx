import { ChevronDown, KeyRound, LogOut } from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { ROUTE_PATHS } from '@/config/routePaths'
import { getErrorMessage } from '@/lib/api/apiError'
import { describeRoles } from '@/lib/permissions/roleLabels'
import { useLogout } from '../hooks/useLogout'
import type { CurrentUserSession } from '../types/auth.types'

interface UserAccountMenuProps {
  session: CurrentUserSession
}

function getInitials(username: string): string {
  const parts = username.split(/[._\s-]+/).filter(Boolean)
  const initials = parts.length >= 2 ? `${parts[0]![0]}${parts[1]![0]}` : username.slice(0, 2)
  return initials.toUpperCase()
}

/** Header account menu: who is signed in, their role, password change and sign out. */
export function UserAccountMenu({ session }: UserAccountMenuProps) {
  const logoutMutation = useLogout()
  const { user, roles } = session
  const roleLabel = describeRoles(roles)

  const signOut = () => {
    logoutMutation.mutate(undefined, {
      onError: (error) => {
        toast.error('Sign-out failed', {
          description: `${getErrorMessage(error)} You are still signed in.`,
        })
      },
    })
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2.5 px-1.5 sm:px-2" aria-label={`Account menu for ${user.username}`}>
          <Avatar className="size-8">
            <AvatarFallback className="bg-accent text-xs font-semibold text-accent-foreground">
              {getInitials(user.username)}
            </AvatarFallback>
          </Avatar>
          <span className="hidden min-w-0 flex-col items-start text-left leading-tight md:flex">
            <span className="max-w-40 truncate text-sm font-medium">{user.username}</span>
            <span className="max-w-40 truncate text-xs font-normal text-muted-foreground">{roleLabel}</span>
          </span>
          <ChevronDown className="hidden size-4 text-muted-foreground md:block" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel className="space-y-1.5 py-2 font-normal">
          <p className="truncate text-sm font-medium text-foreground">{user.username}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
          <div className="flex flex-wrap gap-1 pt-0.5">
            {roles.length > 0 ? (
              roles.map((role) => (
                <Badge key={role} variant="secondary">
                  {describeRoles([role])}
                </Badge>
              ))
            ) : (
              <Badge variant="outline">{roleLabel}</Badge>
            )}
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem asChild>
            <Link to={ROUTE_PATHS.changePassword}>
              <KeyRound aria-hidden />
              Change password
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={(event) => {
              event.preventDefault()
              signOut()
            }}
            disabled={logoutMutation.isPending}
          >
            <LogOut aria-hidden />
            {logoutMutation.isPending ? 'Signing out…' : 'Sign out'}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
