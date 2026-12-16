/**
 * Display labels for backend role names. Roles are informational in the UI:
 * access decisions use permissions, never role names.
 */
const ROLE_LABELS: Record<string, string> = {
  ADMIN: 'Administrator',
  IT_STAFF: 'IT Staff',
}

export function getRoleLabel(roleName: string): string {
  return ROLE_LABELS[roleName] ?? roleName
}

/** The label shown next to the user, e.g. "Administrator" or "No role assigned". */
export function describeRoles(roleNames: readonly string[]): string {
  if (roleNames.length === 0) return 'No role assigned'
  return roleNames.map(getRoleLabel).join(', ')
}
