/**
 * Initial administrator bootstrap.
 *
 * Creates the very first ADMIN account on a fresh installation, where the
 * normal path (POST /api/users) is unusable because it requires an existing
 * ADMIN. Invoked only from the CLI script src/scripts/createInitialAdmin.ts —
 * there is deliberately NO HTTP route for this.
 *
 * Guarantees
 * ----------
 * - Atomic: the Employee, User, ADMIN UserRole and audit entry are written in
 *   one interactive transaction. Any failure rolls all of them back.
 * - Single-use: refuses when any user already holds the ADMIN role (active or
 *   inactive).
 * - Concurrency-safe: a transaction-scoped Postgres advisory lock serialises
 *   concurrent runs. The ADMIN-exists check runs after the lock is acquired,
 *   so a second run waiting on the lock sees the first run's committed admin
 *   and refuses.
 * - Role integrity: refuses unless the ADMIN role exists and holds every
 *   permission in config/rbacDefinitions.ts (including reports.export).
 * - Password: 144-bit random temporary password from crypto.randomBytes,
 *   hashed with the existing argon2id hashPassword(). Only the hash is
 *   stored. The plaintext is returned to the caller once and never logged,
 *   persisted, or included in the audit entry. mustChangePassword = true, so
 *   requirePasswordChanged blocks the account until it is changed.
 *
 * Normal user creation (userService.createUser) is unchanged by this module.
 */

import { randomBytes } from "node:crypto";
import { z } from "zod";
import prisma from "../config/database.js";
import { hashPassword } from "./passwordService.js";
import { writeAuditTx } from "./auditService.js";
import {
  ADMIN_ROLE_NAME,
  ADMIN_REQUIRED_PERMISSION_NAMES,
} from "../config/rbacDefinitions.js";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** 18 random bytes → 24 base64url characters (144 bits of entropy). */
export const TEMP_PASSWORD_BYTES = 18;

/** Audit action recorded for the bootstrap. */
export const BOOTSTRAP_AUDIT_ACTION = "BOOTSTRAP_ADMIN";

/**
 * Advisory lock key. hashtext() maps the label to a stable int4, which
 * pg_advisory_xact_lock(bigint) accepts. Released automatically at
 * COMMIT/ROLLBACK, so a crashed run can never leave it held.
 */
const ADVISORY_LOCK_LABEL = "inventory_system:initial_admin_bootstrap";

/** Interactive transaction timeout — generous so a run queued behind the
 *  advisory lock does not time out while the first run commits. */
const TX_TIMEOUT_MS = 30_000;
const TX_MAX_WAIT_MS = 10_000;

// ---------------------------------------------------------------------------
// Validation — mirrors the rules of the existing employee and user schemas
// (employeeController.createSchema, userController.createUserSchema).
// ---------------------------------------------------------------------------

export const initialAdminInputSchema = z.object({
  // Optional: omitted, null or blank → NULL. Never a placeholder value.
  employeeNumber: z
    .string()
    .trim()
    .max(50, "employeeNumber must not exceed 50 characters")
    .nullable()
    .optional()
    .transform((v) => (v ? v : null)),
  firstName: z
    .string()
    .trim()
    .min(1, "firstName is required")
    .max(100, "firstName must not exceed 100 characters"),
  lastName: z
    .string()
    .trim()
    .min(1, "lastName is required")
    .max(100, "lastName must not exceed 100 characters"),
  // Lowercased, matching the employee service convention.
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email("email must be a valid email address")
    .max(255, "email must not exceed 255 characters"),
  username: z
    .string()
    .trim()
    .min(3, "username must be at least 3 characters")
    .max(100, "username must not exceed 100 characters")
    .regex(/^[a-zA-Z0-9_.-]+$/, "username may only contain letters, digits, _ . -"),
});

export type InitialAdminInput = z.infer<typeof initialAdminInputSchema>;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export type InitialAdminErrorCode =
  | "VALIDATION_FAILED"
  | "ROLE_MISSING"
  | "PERMISSIONS_MISSING"
  | "ADMIN_EXISTS"
  | "DUPLICATE_EMPLOYEE_NUMBER"
  | "DUPLICATE_EMPLOYEE_EMAIL"
  | "DUPLICATE_USERNAME"
  | "DUPLICATE_USER_EMAIL"
  | "DUPLICATE";

export class InitialAdminError extends Error {
  constructor(
    message: string,
    public readonly code: InitialAdminErrorCode,
    public readonly details?: Record<string, string[] | undefined> | string[]
  ) {
    super(message);
    this.name = "InitialAdminError";
  }
}

// ---------------------------------------------------------------------------
// Result
// ---------------------------------------------------------------------------

export interface InitialAdminResult {
  userId: string;
  employeeId: string;
  username: string;
  email: string;
  mustChangePassword: true;
  /** Plaintext temporary password — display once, never log or persist. */
  temporaryPassword: string;
}

/**
 * Internal options. The CLI passes none. Both exist solely so the test suite
 * can run against an isolated sentinel role (the shared test database has
 * transient ADMIN users from other suites) and prove rollback.
 */
export interface InitialAdminOptions {
  /** Role to bootstrap. Defaults to ADMIN. */
  roleName?: string;
  /** Invoked inside the transaction after every write, before commit. */
  beforeCommit?: () => Promise<void> | void;
}

// ---------------------------------------------------------------------------
// Implementation
// ---------------------------------------------------------------------------

export function generateTemporaryPassword(): string {
  return randomBytes(TEMP_PASSWORD_BYTES).toString("base64url");
}

function isUniqueViolation(err: unknown): err is { code: string; meta?: { target?: unknown } } {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code: string }).code === "P2002"
  );
}

export async function bootstrapInitialAdmin(
  rawInput: unknown,
  options: InitialAdminOptions = {}
): Promise<InitialAdminResult> {
  const roleName = options.roleName ?? ADMIN_ROLE_NAME;

  const parsed = initialAdminInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    throw new InitialAdminError(
      "Validation failed",
      "VALIDATION_FAILED",
      parsed.error.flatten().fieldErrors
    );
  }
  const input = parsed.data;

  // Hash outside the transaction: argon2id is deliberately slow and must not
  // hold the advisory lock or a pooled connection longer than necessary.
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);

  try {
    return await prisma.$transaction(
      async (tx) => {
        // 1. Serialise concurrent bootstraps.
        await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext(${ADVISORY_LOCK_LABEL}))`;

        // 2. Role and permission integrity.
        const role = await tx.role.findUnique({
          where: { name: roleName },
          select: {
            id: true,
            permissions: { select: { permission: { select: { name: true } } } },
          },
        });
        if (!role) {
          throw new InitialAdminError(
            `Role ${roleName} does not exist. Run "npm run seed:roles" first.`,
            "ROLE_MISSING"
          );
        }
        const held = new Set(role.permissions.map((rp) => rp.permission.name));
        const missing = ADMIN_REQUIRED_PERMISSION_NAMES.filter((p) => !held.has(p));
        if (missing.length > 0) {
          throw new InitialAdminError(
            `Role ${roleName} is missing ${missing.length} required permission(s). ` +
              `Run "npm run seed:roles" first.`,
            "PERMISSIONS_MISSING",
            missing
          );
        }

        // 3. Single-use guard — checked only after the lock is held.
        const existingHolders = await tx.userRole.count({ where: { roleId: role.id } });
        if (existingHolders > 0) {
          throw new InitialAdminError(
            `An account holding the ${roleName} role already exists. ` +
              "The bootstrap can only create the first administrator; " +
              "create further accounts through the application.",
            "ADMIN_EXISTS"
          );
        }

        // 4. Friendly duplicate checks. The database unique constraints remain
        //    the authoritative backstop (P2002 is mapped below).
        if (
          input.employeeNumber !== null &&
          (await tx.employee.findUnique({ where: { employeeNumber: input.employeeNumber }, select: { id: true } }))
        ) {
          throw new InitialAdminError("An employee with this employee number already exists.", "DUPLICATE_EMPLOYEE_NUMBER");
        }
        if (await tx.employee.findUnique({ where: { email: input.email }, select: { id: true } })) {
          throw new InitialAdminError("An employee with this email address already exists.", "DUPLICATE_EMPLOYEE_EMAIL");
        }
        if (await tx.user.findUnique({ where: { username: input.username }, select: { id: true } })) {
          throw new InitialAdminError("Username is already taken.", "DUPLICATE_USERNAME");
        }
        if (await tx.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
          throw new InitialAdminError("An account with this email address already exists.", "DUPLICATE_USER_EMAIL");
        }

        // 5. Writes.
        const employee = await tx.employee.create({
          data: {
            employeeNumber: input.employeeNumber,
            firstName: input.firstName,
            lastName: input.lastName,
            email: input.email,
          },
          select: { id: true },
        });

        const user = await tx.user.create({
          data: {
            username: input.username,
            email: input.email,
            passwordHash,
            employeeId: employee.id,
            isActive: true,
            mustChangePassword: true,
          },
          select: { id: true, username: true, email: true },
        });

        await tx.userRole.create({
          data: { userId: user.id, roleId: role.id, assignedByUserId: null },
        });

        // No authenticated actor exists yet, so userId is null (as for any
        // system-initiated entry). Never includes the password or its hash.
        await writeAuditTx(
          {
            userId: null,
            action: BOOTSTRAP_AUDIT_ACTION,
            entityType: "user",
            entityId: user.id,
            newValues: {
              username: user.username,
              email: user.email,
              employeeId: employee.id,
              employeeNumber: input.employeeNumber,
              role: roleName,
              mustChangePassword: true,
              source: "cli:createInitialAdmin",
            },
          },
          tx
        );

        if (options.beforeCommit) await options.beforeCommit();

        return {
          userId: user.id,
          employeeId: employee.id,
          username: user.username,
          email: user.email,
          mustChangePassword: true as const,
          temporaryPassword,
        };
      },
      { timeout: TX_TIMEOUT_MS, maxWait: TX_MAX_WAIT_MS }
    );
  } catch (err) {
    if (err instanceof InitialAdminError) throw err;
    if (isUniqueViolation(err)) {
      throw new InitialAdminError(
        "A record with one of these unique values already exists (employee number, username or email).",
        "DUPLICATE"
      );
    }
    throw err;
  }
}
