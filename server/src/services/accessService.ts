import prisma from "../config/database.js";

export interface UserAccess {
  /** Role names assigned to the user, sorted. */
  roles: string[];
  /** Effective permission names (union over all roles), sorted, unique. */
  permissions: string[];
}

/**
 * Returns the roles and effective permissions of a user, resolved from
 * user_roles → roles → role_permissions → permissions: the same source that
 * requirePermission checks.
 *
 * This is for display only (the frontend uses it to show or hide screens and
 * actions). Every route still enforces its own permission server-side.
 */
export async function getUserAccess(userId: string): Promise<UserAccess> {
  const rows = await prisma.userRole.findMany({
    where: { userId },
    select: {
      role: {
        select: {
          name: true,
          permissions: { select: { permission: { select: { name: true } } } },
        },
      },
    },
  });

  const roles = [...new Set(rows.map((r) => r.role.name))].sort();
  const permissions = [
    ...new Set(rows.flatMap((r) => r.role.permissions.map((rp) => rp.permission.name))),
  ].sort();

  return { roles, permissions };
}
