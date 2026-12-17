/** Labels and badge colours for account states, and labels for the account audit actions. */

export const ACCOUNT_STATUS_PRESENTATION = {
  active: {
    label: 'Active',
    badgeClassName: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    dotClassName: 'bg-emerald-500',
  },
  inactive: {
    label: 'Deactivated',
    badgeClassName: 'border-slate-200 bg-slate-100 text-slate-700',
    dotClassName: 'bg-slate-400',
  },
} as const

/** Audit actions recorded for user accounts (server/src/services/userService.ts and initialAdminService.ts). */
const AUDIT_ACTION_LABELS: Record<string, string> = {
  CREATE_USER: 'Account created',
  RESET_PASSWORD: 'Password reset',
  ACTIVATE_USER: 'Account activated',
  DEACTIVATE_USER: 'Account deactivated',
  BOOTSTRAP_ADMIN: 'Initial administrator created',
}

/** A readable label for an audit action; unknown actions are shown in sentence case. */
export function getAuditActionLabel(action: string): string {
  const known = AUDIT_ACTION_LABELS[action]
  if (known) return known
  const words = action.toLowerCase().split('_').filter(Boolean).join(' ')
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : action
}
