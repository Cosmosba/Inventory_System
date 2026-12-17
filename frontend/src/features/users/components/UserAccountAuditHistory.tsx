import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { getAuditActionLabel } from '../formatting/userAccountPresentation'
import { formatRoleName } from '../rules/userAccountRules'
import type { UserAccountAuditEntry } from '../types/userAccount.types'

interface UserAccountAuditHistoryProps {
  entries: readonly UserAccountAuditEntry[]
  currentUserId: string | undefined
}

/** The role recorded when the account was created, if the entry carries one. */
function readCreatedRole(entry: UserAccountAuditEntry): string | null {
  if (entry.action !== 'CREATE_USER' || typeof entry.newValues !== 'object' || entry.newValues === null) return null
  const role = (entry.newValues as { role?: unknown }).role
  return typeof role === 'string' ? role : null
}

/**
 * The account's latest audit entries (the backend returns at most 20, newest
 * first). The backend sends only the initiator's id, so other administrators
 * are not named.
 */
export function UserAccountAuditHistory({ entries, currentUserId }: UserAccountAuditHistoryProps) {
  if (entries.length === 0) {
    return <p className="text-sm text-muted-foreground">No account activity has been recorded.</p>
  }
  return (
    <ol className="flex flex-col divide-y">
      {entries.map((entry, index) => {
        const role = readCreatedRole(entry)
        const initiator =
          entry.initiatorId === null
            ? 'By the system'
            : entry.initiatorId === currentUserId
              ? 'By you'
              : 'By another user'
        return (
          <li key={`${entry.createdAt}-${entry.action}-${index}`} className="flex flex-col gap-0.5 py-3 first:pt-0 last:pb-0">
            <span className="text-sm font-medium">{getAuditActionLabel(entry.action)}</span>
            <span className="text-xs text-muted-foreground">
              {formatDateTime(entry.createdAt)} · {initiator}
              {role ? ` · Role: ${formatRoleName(role)}` : ''}
            </span>
          </li>
        )
      })}
    </ol>
  )
}
