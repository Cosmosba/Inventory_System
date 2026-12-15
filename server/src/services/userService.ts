import prisma from "../config/database.js";
import { hashPassword, generateTemporaryPassword } from "./passwordService.js";
import { revokeAllSessionsTx } from "./sessionService.js";
import { writeAuditTx } from "./auditService.js";
import { ADMIN_ONLY_PERMISSIONS, ASSIGNABLE_ROLE_NAMES } from "../config/rbacDefinitions.js";

export interface CreateUserInput {
  username: string;
  email: string;
  employeeId: string;
  /** Role name requested by the administrator. Must be in ASSIGNABLE_ROLE_NAMES. */
  role: string;
}

export interface CreatedUserResult {
  id: string;
  username: string;
  email: string;
  employeeId: string;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: Date;
  /** Name of the single role assigned at creation. */
  role: string;
  /**
   * Plaintext temporary password — returned once, to the administrator, after
   * the transaction has committed. Never stored, logged or audited.
   */
  temporaryPassword: string;
}

/**
 * Refuses a role that ordinary account creation must not assign:
 * not in ASSIGNABLE_ROLE_NAMES, absent from the database, or holding any
 * ADMIN-only (account-management) permission. Pure — exported for tests.
 */
export function assertRoleAssignable(
  requested: string,
  roleRow: { name: string; permissionNames: string[] } | null
): void {
  if (!ASSIGNABLE_ROLE_NAMES.includes(requested)) {
    throw new UserServiceError(
      `Role "${requested}" cannot be assigned when creating an account. Allowed: ${ASSIGNABLE_ROLE_NAMES.join(", ")}.`,
      "ROLE_NOT_ASSIGNABLE"
    );
  }
  if (!roleRow || roleRow.name !== requested) {
    throw new UserServiceError(
      `Role "${requested}" is not configured. Run the roles and permissions seed.`,
      "ROLE_NOT_CONFIGURED"
    );
  }
  const adminOnly = new Set(ADMIN_ONLY_PERMISSIONS.map((p) => p.name));
  const leaked = roleRow.permissionNames.filter((n) => adminOnly.has(n));
  if (leaked.length > 0) {
    throw new UserServiceError(
      `Role "${requested}" holds account-management permissions (${leaked.join(", ")}) and cannot be assigned. Correct the role configuration.`,
      "ROLE_MISCONFIGURED"
    );
  }
}

/**
 * Creates a new user account linked to an existing employee (F-1, F-2, F-3).
 *
 * - The requested role must be one ordinary creation may assign (IT_STAFF);
 *   ADMIN is refused — administrators come from the bootstrap CLI only.
 * - The role is looked up in the roles table (never trusted from the client)
 *   and refused if it holds any ADMIN-only permission, so a misconfigured
 *   role cannot hand out account-management rights.
 * - The temporary password is 144-bit random (never name-derived), hashed
 *   with argon2id before the transaction; only the hash is stored.
 * - User row, user_roles link (assignedByUserId = acting admin) and the
 *   CREATE_USER audit entry are written in one transaction: if any of them
 *   fails, nothing is created and no password is returned.
 */
export async function createUser(
  input: CreateUserInput,
  actorUserId: string
): Promise<CreatedUserResult> {
  const { username, email, employeeId, role } = input;

  // Fail fast (before the deliberately slow hash) on a role that may never be assigned.
  if (!ASSIGNABLE_ROLE_NAMES.includes(role)) assertRoleAssignable(role, null);

  // Generate and hash before any DB writes (argon2 is deliberately slow).
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  const created = await prisma.$transaction(async (tx) => {
    const roleRow = await tx.role.findUnique({
      where: { name: role },
      select: {
        id: true,
        name: true,
        permissions: { select: { permission: { select: { name: true } } } },
      },
    });
    assertRoleAssignable(role, roleRow && {
      name: roleRow.name,
      permissionNames: roleRow.permissions.map((rp) => rp.permission.name),
    });
    if (!roleRow) throw new Error("unreachable"); // narrowed by assertRoleAssignable

    const employee = await tx.employee.findUnique({
      where: { id: employeeId },
      select: { id: true, status: true },
    });
    if (!employee) {
      throw new UserServiceError("Employee not found.", "EMPLOYEE_NOT_FOUND");
    }
    // Only ACTIVE employees may be given a new account. INACTIVE, TRANSFERRED
    // and TERMINATED are refused. Checked inside the transaction so a status
    // change cannot slip in between check and insert. The employee's status
    // is never changed here, and existing accounts are not affected.
    if (employee.status !== "ACTIVE") {
      throw new UserServiceError(
        `Employee is not eligible for a user account. Only ACTIVE employees can be given an account; current status: ${employee.status}.`,
        "EMPLOYEE_NOT_ACTIVE"
      );
    }

    // DB unique constraints on username, email and employeeId raise P2002;
    // the controller maps it to 409 and the whole transaction rolls back.
    const user = await tx.user.create({
      data: {
        username,
        email,
        passwordHash,
        employeeId,
        isActive: true,
        mustChangePassword: true,
      },
      select: {
        id: true,
        username: true,
        email: true,
        employeeId: true,
        isActive: true,
        mustChangePassword: true,
        createdAt: true,
      },
    });

    await tx.userRole.create({
      data: { userId: user.id, roleId: roleRow.id, assignedByUserId: actorUserId },
    });

    await writeAuditTx(
      {
        userId:     actorUserId,
        action:     "CREATE_USER",
        entityType: "user",
        entityId:   user.id,
        // Never the password or its hash.
        newValues: {
          username:           user.username,
          email:              user.email,
          employeeId:         user.employeeId,
          role:               roleRow.name,
          roleId:             roleRow.id,
          isActive:           user.isActive,
          mustChangePassword: user.mustChangePassword,
        },
      },
      tx
    );

    return { ...user, role: roleRow.name };
  });

  // Reached only after COMMIT.
  return {
    ...created,
    employeeId: created.employeeId as string,
    temporaryPassword,
  };
}

export class UserServiceError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = "UserServiceError";
  }
}

export interface ResetPasswordResult {
  /**
   * Plaintext temporary password (random, see generateTemporaryPassword).
   * Returned to the administrator once only. Never stored, logged or audited.
   */
  temporaryPassword: string;
}

/**
 * Resets a user account's password to a new random temporary password.
 *
 * - Confirms the target user exists and is linked to an employee record
 *   (existing preconditions, unchanged).
 * - Generates the password with the shared generateTemporaryPassword()
 *   (144-bit random, never name-derived) and hashes it with argon2id before
 *   the transaction; only the hash is stored.
 * - In ONE transaction: stores the hash, sets mustChangePassword = true,
 *   revokes every active session of the target user, and writes the
 *   RESET_PASSWORD audit entry. If any step fails (including revocation)
 *   everything rolls back and no password is returned.
 * - Only the target user's sessions are revoked, so an administrator
 *   resetting someone else keeps their own session; a self-reset revokes the
 *   administrator's own sessions too (unchanged behaviour).
 */
export async function resetUserPassword(
  targetUserId: string,
  initiatorUserId: string
): Promise<ResetPasswordResult> {
  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, employeeId: true },
  });

  if (!user) {
    throw new UserServiceError("User not found.", "USER_NOT_FOUND");
  }

  if (!user.employeeId) {
    throw new UserServiceError(
      "This user account is not linked to an employee record.",
      "NO_EMPLOYEE_RECORD"
    );
  }

  const employee = await prisma.employee.findUnique({
    where: { id: user.employeeId },
    select: { id: true },
  });

  if (!employee) {
    throw new UserServiceError(
      "The linked employee record could not be found.",
      "EMPLOYEE_NOT_FOUND"
    );
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: targetUserId },
      data: { passwordHash, mustChangePassword: true },
    });

    // Revocation errors propagate and roll the reset back.
    await revokeAllSessionsTx(targetUserId, tx);

    await tx.auditLog.create({
      data: {
        userId: initiatorUserId,
        action: "RESET_PASSWORD",
        entityType: "user",
        entityId: targetUserId,
        // Never the password or its hash.
        newValues: { mustChangePassword: true },
      },
    });
  });

  // Reached only after COMMIT.
  return { temporaryPassword };
}

// ---------------------------------------------------------------------------
// List / search users
// ---------------------------------------------------------------------------

export interface ListUsersInput {
  search?: string;
  isActive?: boolean;
  page: number;
  pageSize: number;
}

export interface UserListItem {
  id: string;
  username: string;
  email: string;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: Date;
  lastLoginAt: Date | null;
  employee: { firstName: string; lastName: string } | null;
  roles: string[];
}

export interface ListUsersResult {
  users: UserListItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function listUsers(input: ListUsersInput): Promise<ListUsersResult> {
  const { search, isActive, page, pageSize } = input;

  const where: NonNullable<Parameters<typeof prisma.user.findMany>[0]>["where"] = {};

  if (isActive !== undefined) {
    where.isActive = isActive;
  }

  if (search) {
    const term = search.trim();
    where.OR = [
      { username: { contains: term, mode: "insensitive" } },
      { email: { contains: term, mode: "insensitive" } },
      {
        employee: {
          OR: [
            { firstName: { contains: term, mode: "insensitive" } },
            { lastName: { contains: term, mode: "insensitive" } },
          ],
        },
      },
    ];
  }

  const [users, total] = await prisma.$transaction([
    prisma.user.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        username: true,
        email: true,
        isActive: true,
        mustChangePassword: true,
        createdAt: true,
        lastLoginAt: true,
        employee: { select: { firstName: true, lastName: true } },
        roles: { select: { role: { select: { name: true } } } },
      },
    }),
    prisma.user.count({ where }),
  ]);

  return {
    users: users.map((u) => ({
      id: u.id,
      username: u.username,
      email: u.email,
      isActive: u.isActive,
      mustChangePassword: u.mustChangePassword,
      createdAt: u.createdAt,
      lastLoginAt: u.lastLoginAt,
      employee: u.employee,
      roles: u.roles.map((r) => r.role.name),
    })),
    total,
    page,
    pageSize,
    totalPages: Math.ceil(total / pageSize),
  };
}

// ---------------------------------------------------------------------------
// Get single user
// ---------------------------------------------------------------------------

export interface UserDetail {
  id: string;
  username: string;
  email: string;
  isActive: boolean;
  mustChangePassword: boolean;
  createdAt: Date;
  lastLoginAt: Date | null;
  employee: { firstName: string; lastName: string; email: string; jobTitle: string | null } | null;
  roles: string[];
  auditHistory: Array<{
    action: string;
    initiatorId: string | null;
    createdAt: Date;
    newValues: unknown;
  }>;
}

export async function getUserById(targetUserId: string): Promise<UserDetail> {
  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true,
      username: true,
      email: true,
      isActive: true,
      mustChangePassword: true,
      createdAt: true,
      lastLoginAt: true,
      employee: {
        select: { firstName: true, lastName: true, email: true, jobTitle: true },
      },
      roles: { select: { role: { select: { name: true } } } },
    },
  });

  if (!user) {
    throw new UserServiceError("User not found.", "USER_NOT_FOUND");
  }

  const auditHistory = await prisma.auditLog.findMany({
    where: { entityType: "user", entityId: targetUserId },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { action: true, userId: true, createdAt: true, newValues: true },
  });

  return {
    id: user.id,
    username: user.username,
    email: user.email,
    isActive: user.isActive,
    mustChangePassword: user.mustChangePassword,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
    employee: user.employee,
    roles: user.roles.map((r) => r.role.name),
    auditHistory: auditHistory.map((a) => ({
      action: a.action,
      initiatorId: a.userId,
      createdAt: a.createdAt,
      newValues: a.newValues,
    })),
  };
}

// ---------------------------------------------------------------------------
// Activate user
// ---------------------------------------------------------------------------

export async function activateUser(
  targetUserId: string,
  initiatorUserId: string
): Promise<{ alreadyActive: boolean }> {
  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: { id: true, isActive: true },
  });

  if (!user) {
    throw new UserServiceError("User not found.", "USER_NOT_FOUND");
  }

  if (user.isActive) {
    return { alreadyActive: true };
  }

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: targetUserId },
      data: { isActive: true },
    });

    await tx.auditLog.create({
      data: {
        userId: initiatorUserId,
        action: "ACTIVATE_USER",
        entityType: "user",
        entityId: targetUserId,
        newValues: { isActive: true },
      },
    });
  });

  return { alreadyActive: false };
}

// ---------------------------------------------------------------------------
// Deactivate user
// ---------------------------------------------------------------------------

export async function deactivateUser(
  targetUserId: string,
  initiatorUserId: string
): Promise<{ alreadyInactive: boolean }> {
  const user = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true,
      isActive: true,
      roles: { select: { role: { select: { name: true } } } },
    },
  });

  if (!user) {
    throw new UserServiceError("User not found.", "USER_NOT_FOUND");
  }

  // Already-inactive: revoke any outstanding sessions (idempotent safety net
  // for retry after a prior partial failure) but do NOT create a duplicate
  // audit entry. Session revocation is still inside a transaction so a
  // revocation failure does not silently succeed.
  if (!user.isActive) {
    await prisma.$transaction(async (tx) => {
      await revokeAllSessionsTx(targetUserId, tx);
    });
    return { alreadyInactive: true };
  }

  const isAdmin = user.roles.some((r) => r.role.name === "ADMIN");

  if (isAdmin) {
    // Concurrency-safe check: use Serializable isolation so two concurrent
    // deactivations of the last two admins cannot both succeed.
    // No schema migration required — this is a transaction isolation strategy.
    await prisma.$transaction(
      async (tx) => {
        const activeAdminCount = await tx.user.count({
          where: {
            isActive: true,
            roles: { some: { role: { name: "ADMIN" } } },
          },
        });

        if (activeAdminCount <= 1) {
          throw new UserServiceError(
            "Cannot deactivate the last active administrator account.",
            "LAST_ADMIN"
          );
        }

        await tx.user.update({
          where: { id: targetUserId },
          data: { isActive: false },
        });

        await tx.auditLog.create({
          data: {
            userId: initiatorUserId,
            action: "DEACTIVATE_USER",
            entityType: "user",
            entityId: targetUserId,
            newValues: { isActive: false },
          },
        });

        await revokeAllSessionsTx(targetUserId, tx);
      },
      { isolationLevel: "Serializable" }
    );
  } else {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetUserId },
        data: { isActive: false },
      });

      await tx.auditLog.create({
        data: {
          userId: initiatorUserId,
          action: "DEACTIVATE_USER",
          entityType: "user",
          entityId: targetUserId,
          newValues: { isActive: false },
        },
      });

      await revokeAllSessionsTx(targetUserId, tx);
    });
  }

  return { alreadyInactive: false };
}
