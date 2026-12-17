import { StatusBadge } from '@/components/data-display/StatusBadge'
import { ACCOUNT_STATUS_PRESENTATION } from '../formatting/userAccountPresentation'

/** Whether the account can sign in, as a coloured badge. */
export function UserAccountStatusBadge({ isActive, className }: { isActive: boolean; className?: string }) {
  const presentation = ACCOUNT_STATUS_PRESENTATION[isActive ? 'active' : 'inactive']
  return <StatusBadge label={presentation.label} tone={presentation} className={className} />
}
