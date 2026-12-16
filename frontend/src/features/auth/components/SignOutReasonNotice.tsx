import { Clock, LogOut } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import type { SignOutReason } from '../types/auth.types'

const NOTICES: Record<SignOutReason, { icon: typeof Clock; text: string }> = {
  'session-expired': {
    icon: Clock,
    text: 'Your session has ended. Sign in again to continue.',
  },
  'signed-out': {
    icon: LogOut,
    text: 'You have been signed out.',
  },
}

/** Tells the user why they are on the sign-in page. */
export function SignOutReasonNotice({ reason }: { reason: SignOutReason | null }) {
  if (!reason) return null
  const { icon: Icon, text } = NOTICES[reason]
  return (
    <Alert role="status" className="bg-muted/60">
      <Icon aria-hidden />
      <AlertDescription className="text-foreground">{text}</AlertDescription>
    </Alert>
  )
}
