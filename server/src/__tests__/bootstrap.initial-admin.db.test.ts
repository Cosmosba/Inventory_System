/**
 * Initial administrator bootstrap — tests
 *
 * Covers:
 *   1. Temporary password generation (length, charset, uniqueness)
 *   2. Input validation (nothing written on invalid input)
 *   3. Refusal: role missing, role permissions incomplete, admin already exists
 *   4. Duplicate employee number / emails / username (pre-checks)
 *   5. Successful creation: Employee + User + role + audit, argon2id hash,
 *      mustChangePassword, no plaintext anywhere in the database
 *   6. Transaction rollback when a failure occurs after every write
 *   7. Concurrent executions create exactly one administrator
 *   8. Real ADMIN role / permission definitions (read-only)
 *   9. CLI refuses non-interactive use and arguments; no HTTP route exists
 *  10. Optional employee number (omitted / blank / null → NULL; email lowercased)
 *
 * IMPORTANT: these tests never bootstrap the real ADMIN role — doing so would
 * create a real administrator in the shared database. Every write-path test
 * runs the identical code against a sentinel role that is granted the same
 * 51 permissions, via the `roleName` test seam.
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";

import prisma from "../config/database.js";
import { verifyPassword } from "../services/passwordService.js";
import {
  bootstrapInitialAdmin,
  generateTemporaryPassword,
  InitialAdminError,
  BOOTSTRAP_AUDIT_ACTION,
  TEMP_PASSWORD_BYTES,
} from "../services/initialAdminService.js";
import {
  ADMIN_ROLE_NAME,
  ADMIN_REQUIRED_PERMISSION_NAMES,
} from "../config/rbacDefinitions.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC = join(HERE, "..");
const SERVER_ROOT = join(SRC, "..");

// ---------------------------------------------------------------------------
// Sentinels
// ---------------------------------------------------------------------------

const TAG = `xb${randomBytes(4).toString("hex")}`; // e.g. xb1a2b3c4d
let seq = 0;

function details(overrides: Partial<Record<string, string>> = {}) {
  const n = ++seq;
  return {
    employeeNumber: `${TAG}-E${n}`,
    firstName: "Boot",
    lastName: `Strap${n}`,
    email: `${TAG}-${n}@example.test`,
    username: `${TAG}_u${n}`,
    ...overrides,
  };
}

let allPermissionIds: string[] = [];

async function makeRole(suffix: string, permissionNames = ADMIN_REQUIRED_PERMISSION_NAMES): Promise<string> {
  const name = `${TAG}_ROLE_${suffix}`;
  const perms = await prisma.permission.findMany({
    where: { name: { in: [...permissionNames] } },
    select: { id: true },
  });
  await prisma.role.create({
    data: {
      name,
      description: "bootstrap test sentinel",
      permissions: { create: perms.map((p) => ({ permissionId: p.id })) },
    },
  });
  return name;
}

async function holders(roleName: string): Promise<number> {
  return prisma.userRole.count({ where: { role: { name: roleName } } });
}

async function sentinelRowCounts() {
  const [employees, users, audits] = await Promise.all([
    prisma.employee.count({ where: { employeeNumber: { startsWith: TAG } } }),
    prisma.user.count({ where: { username: { startsWith: TAG } } }),
    prisma.auditLog.count({
      where: {
        action: BOOTSTRAP_AUDIT_ACTION,
        newValues: { path: ["username"], string_starts_with: TAG },
      },
    }),
  ]);
  return { employees, users, audits };
}

async function expectCode(p: Promise<unknown>, code: string): Promise<InitialAdminError> {
  try {
    await p;
  } catch (err) {
    assert.ok(err instanceof InitialAdminError, `expected InitialAdminError, got ${String(err)}`);
    assert.equal(err.code, code);
    return err;
  }
  assert.fail(`expected rejection with ${code}`);
}

before(async () => {
  const perms = await prisma.permission.findMany({
    where: { name: { in: [...ADMIN_REQUIRED_PERMISSION_NAMES] } },
    select: { id: true },
  });
  allPermissionIds = perms.map((p) => p.id);
  assert.equal(
    allPermissionIds.length,
    ADMIN_REQUIRED_PERMISSION_NAMES.length,
    'permissions not seeded — run "npm run seed:roles"'
  );
});

after(async () => {
  const users = await prisma.user.findMany({
    where: { username: { startsWith: TAG } },
    select: { id: true },
  });
  const userIds = users.map((u) => u.id);
  await prisma.auditLog.deleteMany({
    where: { action: BOOTSTRAP_AUDIT_ACTION, entityId: { in: userIds } },
  });
  await prisma.userRole.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.employee.deleteMany({ where: { employeeNumber: { startsWith: TAG } } });
  await prisma.employee.deleteMany({ where: { email: { startsWith: TAG } } });
  await prisma.role.deleteMany({ where: { name: { startsWith: TAG } } }); // cascades role_permissions
  await prisma.$disconnect();
});

// ---------------------------------------------------------------------------
// 1. Temporary password
// ---------------------------------------------------------------------------

describe("BOOT-1 temporary password generation", () => {
  it("is 24 base64url characters (144 bits)", () => {
    const pw = generateTemporaryPassword();
    assert.equal(TEMP_PASSWORD_BYTES, 18);
    assert.equal(pw.length, 24);
    assert.match(pw, /^[A-Za-z0-9_-]{24}$/);
  });

  it("is unique across 1,000 generations", () => {
    const seen = new Set(Array.from({ length: 1000 }, generateTemporaryPassword));
    assert.equal(seen.size, 1000);
  });

  it("satisfies the change-password minimum length (8)", () => {
    assert.ok(generateTemporaryPassword().length >= 8);
  });
});

// ---------------------------------------------------------------------------
// 2. Validation
// ---------------------------------------------------------------------------

describe("BOOT-2 input validation", () => {
  let role: string;
  before(async () => {
    role = await makeRole("VALID");
  });

  const cases: Array<[string, Record<string, string>, string]> = [
    ["username too short", { username: "ab" }, "username"],
    ["username with spaces", { username: "bad name" }, "username"],
    ["username with formula char", { username: "=cmd" }, "username"],
    ["invalid email", { email: "not-an-email" }, "email"],
    ["blank first name", { firstName: "   " }, "firstName"],
    ["blank last name", { lastName: "" }, "lastName"],
    ["employee number > 50", { employeeNumber: "x".repeat(51) }, "employeeNumber"],
    ["first name > 100", { firstName: "x".repeat(101) }, "firstName"],
  ];

  for (const [label, override, field] of cases) {
    it(`rejects ${label}`, async () => {
      const err = await expectCode(
        bootstrapInitialAdmin(details(override), { roleName: role }),
        "VALIDATION_FAILED"
      );
      assert.ok(
        err.details && !Array.isArray(err.details) && err.details[field],
        `expected a ${field} error`
      );
    });
  }

  it("rejects a non-object / missing fields", async () => {
    await expectCode(bootstrapInitialAdmin(undefined, { roleName: role }), "VALIDATION_FAILED");
    await expectCode(bootstrapInitialAdmin({ username: "valid_name" }, { roleName: role }), "VALIDATION_FAILED");
  });

  it("wrote nothing for any invalid input", async () => {
    assert.equal(await holders(role), 0);
  });
});

// ---------------------------------------------------------------------------
// 3. Refusal conditions
// ---------------------------------------------------------------------------

describe("BOOT-3 refusal conditions", () => {
  it("refuses when the role does not exist", async () => {
    await expectCode(
      bootstrapInitialAdmin(details(), { roleName: `${TAG}_NO_SUCH_ROLE` }),
      "ROLE_MISSING"
    );
  });

  it("refuses when the role lacks reports.export, and names it", async () => {
    const role = await makeRole(
      "NOEXPORT",
      ADMIN_REQUIRED_PERMISSION_NAMES.filter((p) => p !== "reports.export")
    );
    const err = await expectCode(
      bootstrapInitialAdmin(details(), { roleName: role }),
      "PERMISSIONS_MISSING"
    );
    assert.deepEqual(err.details, ["reports.export"]);
    assert.equal(await holders(role), 0);
  });

  it("refuses when the role lacks the ADMIN-only users.* permissions", async () => {
    const role = await makeRole(
      "NOUSERS",
      ADMIN_REQUIRED_PERMISSION_NAMES.filter((p) => !p.startsWith("users."))
    );
    const err = await expectCode(
      bootstrapInitialAdmin(details(), { roleName: role }),
      "PERMISSIONS_MISSING"
    );
    assert.equal((err.details as string[]).length, 5);
  });

  it("refuses when an account already holds the role — even an inactive one", async () => {
    const role = await makeRole("EXISTS");
    const first = await bootstrapInitialAdmin(details(), { roleName: role });
    await prisma.user.update({ where: { id: first.userId }, data: { isActive: false } });

    const attempt = details();
    await expectCode(bootstrapInitialAdmin(attempt, { roleName: role }), "ADMIN_EXISTS");

    assert.equal(await holders(role), 1);
    assert.equal(
      await prisma.employee.count({ where: { employeeNumber: attempt.employeeNumber } }),
      0,
      "refused run must not create an employee"
    );
  });
});

// ---------------------------------------------------------------------------
// 4. Duplicates
// ---------------------------------------------------------------------------

describe("BOOT-4 uniqueness constraints", () => {
  let role: string;
  const existingEmp = { employeeNumber: "", email: "" };
  const existingUser = { username: "", email: "" };

  before(async () => {
    role = await makeRole("DUP");
    existingEmp.employeeNumber = `${TAG}-EXISTING`;
    existingEmp.email = `${TAG}-existing-emp@example.test`;
    await prisma.employee.create({
      data: { ...existingEmp, firstName: "Existing", lastName: "Employee" },
    });
    existingUser.username = `${TAG}_existing`;
    existingUser.email = `${TAG}-existing-user@example.test`;
    await prisma.user.create({
      data: { ...existingUser, passwordHash: "not-a-real-hash", mustChangePassword: true },
    });
  });

  it("rejects an existing employee number", async () => {
    await expectCode(
      bootstrapInitialAdmin(details({ employeeNumber: existingEmp.employeeNumber }), { roleName: role }),
      "DUPLICATE_EMPLOYEE_NUMBER"
    );
  });

  it("rejects an email already used by an employee", async () => {
    await expectCode(
      bootstrapInitialAdmin(details({ email: existingEmp.email }), { roleName: role }),
      "DUPLICATE_EMPLOYEE_EMAIL"
    );
  });

  it("rejects an existing username", async () => {
    await expectCode(
      bootstrapInitialAdmin(details({ username: existingUser.username }), { roleName: role }),
      "DUPLICATE_USERNAME"
    );
  });

  it("rejects an email already used by a user account", async () => {
    await expectCode(
      bootstrapInitialAdmin(details({ email: existingUser.email }), { roleName: role }),
      "DUPLICATE_USER_EMAIL"
    );
  });

  it("wrote nothing for any duplicate", async () => {
    assert.equal(await holders(role), 0);
  });
});

// ---------------------------------------------------------------------------
// 5. Successful creation
// ---------------------------------------------------------------------------

describe("BOOT-5 successful creation", () => {
  let role: string;
  let input: ReturnType<typeof details>;
  let result: Awaited<ReturnType<typeof bootstrapInitialAdmin>>;

  before(async () => {
    role = await makeRole("OK");
    input = details({ firstName: "  Ada  ", lastName: " Lovelace " });
    result = await bootstrapInitialAdmin(input, { roleName: role });
  });

  it("returns the account and a temporary password", () => {
    assert.equal(result.username, input.username);
    assert.equal(result.mustChangePassword, true);
    assert.match(result.temporaryPassword, /^[A-Za-z0-9_-]{24}$/);
  });

  it("creates an active user with mustChangePassword = true", async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: result.userId } });
    assert.equal(u.isActive, true);
    assert.equal(u.mustChangePassword, true);
    assert.equal(u.email, input.email);
    assert.equal(u.employeeId, result.employeeId);
  });

  it("stores only an argon2id hash that verifies against the temporary password", async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: result.userId } });
    assert.ok(u.passwordHash.startsWith("$argon2id$"));
    assert.ok(u.passwordHash.includes("m=65536,t=3,p=4"));
    assert.notEqual(u.passwordHash, result.temporaryPassword);
    assert.ok(!u.passwordHash.includes(result.temporaryPassword));
    assert.equal(await verifyPassword(u.passwordHash, result.temporaryPassword), true);
    assert.equal(await verifyPassword(u.passwordHash, "wrong-password"), false);
  });

  it("does not use the name-based default password", async () => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: result.userId } });
    assert.equal(await verifyPassword(u.passwordHash, "adlovelace"), false);
  });

  it("creates the linked employee with trimmed names", async () => {
    const e = await prisma.employee.findUniqueOrThrow({ where: { id: result.employeeId } });
    assert.equal(e.employeeNumber, input.employeeNumber);
    assert.equal(e.firstName, "Ada");
    assert.equal(e.lastName, "Lovelace");
    assert.equal(e.email, input.email);
    assert.equal(e.status, "ACTIVE");
  });

  it("assigns exactly the target role, with no assigning actor", async () => {
    const roles = await prisma.userRole.findMany({
      where: { userId: result.userId },
      select: { assignedByUserId: true, role: { select: { name: true } } },
    });
    assert.equal(roles.length, 1);
    assert.equal(roles[0]!.role.name, role);
    assert.equal(roles[0]!.assignedByUserId, null);
  });

  it("grants every required permission, including reports.export", async () => {
    const perms = await prisma.permission.findMany({
      where: { roles: { some: { role: { users: { some: { userId: result.userId } } } } } },
      select: { name: true },
    });
    const names = new Set(perms.map((p) => p.name));
    assert.ok(names.has("reports.export"));
    for (const p of ADMIN_REQUIRED_PERMISSION_NAMES) assert.ok(names.has(p), p);
  });

  it("writes one BOOTSTRAP_ADMIN audit entry with no password or hash", async () => {
    const logs = await prisma.auditLog.findMany({
      where: { action: BOOTSTRAP_AUDIT_ACTION, entityId: result.userId },
    });
    assert.equal(logs.length, 1);
    const log = logs[0]!;
    assert.equal(log.entityType, "user");
    assert.equal(log.userId, null);
    const json = JSON.stringify(log);
    assert.ok(!json.includes(result.temporaryPassword), "audit contains plaintext password");
    assert.ok(!json.includes("$argon2"), "audit contains password hash");
    const nv = log.newValues as Record<string, unknown>;
    assert.equal(nv.username, input.username);
    assert.equal(nv.role, role);
    assert.equal(nv.mustChangePassword, true);
  });

  it("the plaintext password appears nowhere in the sentinel rows", async () => {
    const [u, e] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: result.userId } }),
      prisma.employee.findUniqueOrThrow({ where: { id: result.employeeId } }),
    ]);
    assert.ok(!JSON.stringify(u).includes(result.temporaryPassword));
    assert.ok(!JSON.stringify(e).includes(result.temporaryPassword));
  });

  it("a second bootstrap for the same role is refused", async () => {
    await expectCode(bootstrapInitialAdmin(details(), { roleName: role }), "ADMIN_EXISTS");
    assert.equal(await holders(role), 1);
  });
});

// ---------------------------------------------------------------------------
// 6. Transaction rollback
// ---------------------------------------------------------------------------

describe("BOOT-6 transaction rollback", () => {
  it("a failure after every write leaves no employee, user, role link or audit entry", async () => {
    const role = await makeRole("ROLLBACK");
    const input = details();
    const before = await sentinelRowCounts();

    await assert.rejects(
      bootstrapInitialAdmin(input, {
        roleName: role,
        beforeCommit: () => {
          throw new Error("simulated failure after writes");
        },
      }),
      /simulated failure after writes/
    );

    assert.equal(await holders(role), 0);
    assert.equal(await prisma.employee.count({ where: { employeeNumber: input.employeeNumber } }), 0);
    assert.equal(await prisma.user.count({ where: { username: input.username } }), 0);
    assert.deepEqual(await sentinelRowCounts(), before);

    // Nothing left behind: the same details now succeed.
    const ok = await bootstrapInitialAdmin(input, { roleName: role });
    assert.equal(ok.username, input.username);
    assert.equal(await holders(role), 1);
  });

  it("a database-level unique violation inside the transaction is mapped and rolled back", async () => {
    const role = await makeRole("P2002");
    const input = details();
    // A P2002 that slips past the pre-checks (e.g. a row inserted by another
    // connection between check and insert) surfaces as a Prisma error with
    // code P2002. Simulate it after all writes and verify mapping + rollback.
    await expectCode(
      bootstrapInitialAdmin(input, {
        roleName: role,
        beforeCommit: () => {
          throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
        },
      }),
      "DUPLICATE"
    );
    assert.equal(await holders(role), 0);
    assert.equal(await prisma.employee.count({ where: { employeeNumber: input.employeeNumber } }), 0);
  });
});

// ---------------------------------------------------------------------------
// 7. Concurrency
// ---------------------------------------------------------------------------

describe("BOOT-7 concurrent executions", () => {
  it("five simultaneous runs create exactly one administrator", async () => {
    const role = await makeRole("RACE");
    const inputs = Array.from({ length: 5 }, () => details());

    // Each run pauses before commit so that, without the advisory lock, every
    // run would pass the ADMIN-exists check before any of them committed.
    const results = await Promise.allSettled(
      inputs.map((i) =>
        bootstrapInitialAdmin(i, {
          roleName: role,
          beforeCommit: () => new Promise((r) => setTimeout(r, 150)),
        })
      )
    );

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === "rejected");
    assert.equal(fulfilled.length, 1, "exactly one run must succeed");
    assert.equal(rejected.length, 4);
    for (const r of rejected) {
      assert.ok(r.reason instanceof InitialAdminError, String(r.reason));
      assert.equal(r.reason.code, "ADMIN_EXISTS");
    }

    assert.equal(await holders(role), 1);
    const created = await prisma.employee.count({
      where: { employeeNumber: { in: inputs.map((i) => i.employeeNumber) } },
    });
    assert.equal(created, 1, "losing runs must not leave employees behind");
  });
});

// ---------------------------------------------------------------------------
// 8. Real ADMIN role (read-only)
// ---------------------------------------------------------------------------

describe("BOOT-8 ADMIN role definitions (read-only)", () => {
  it("the required set is the 51 seeded permissions, including reports.export", () => {
    assert.equal(ADMIN_REQUIRED_PERMISSION_NAMES.length, 51);
    assert.equal(new Set(ADMIN_REQUIRED_PERMISSION_NAMES).size, 51);
    assert.ok(ADMIN_REQUIRED_PERMISSION_NAMES.includes("reports.export"));
    assert.ok(ADMIN_REQUIRED_PERMISSION_NAMES.includes("users.create"));
  });

  it("the seeded ADMIN role holds every required permission", async () => {
    const role = await prisma.role.findUnique({
      where: { name: ADMIN_ROLE_NAME },
      select: { permissions: { select: { permission: { select: { name: true } } } } },
    });
    assert.ok(role, "ADMIN role not seeded");
    const held = new Set(role.permissions.map((p) => p.permission.name));
    for (const p of ADMIN_REQUIRED_PERMISSION_NAMES) assert.ok(held.has(p), p);
  });
});

// ---------------------------------------------------------------------------
// 9. CLI guards and attack surface
// ---------------------------------------------------------------------------

describe("BOOT-9 CLI guards and attack surface", () => {
  const script = join(SERVER_ROOT, "script", "createInitialAdmin.ts");

  function runCli(args: string[]) {
    return spawnSync(process.execPath, ["--import", "tsx", script, ...args], {
      cwd: SERVER_ROOT,
      input: "E1\nA\nB\na@b.test\nabc\nyes\n", // piped stdin → not a TTY
      encoding: "utf8",
      timeout: 60_000,
    });
  }

  it("refuses to run when not attached to an interactive terminal", () => {
    const before = Date.now();
    const r = runCli([]);
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /interactive terminal/);
    assert.ok(Date.now() - before < 60_000);
  });

  it("refuses command-line arguments", () => {
    const r = runCli(["--password", "x"]);
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /takes no arguments/);
  });

  it("the npm command is registered", () => {
    const pkg = JSON.parse(readFileSync(join(SERVER_ROOT, "package.json"), "utf8"));
    assert.equal(pkg.scripts["bootstrap:admin"], "tsx script/createInitialAdmin.ts");
  });

  it("no route, controller or app module references the bootstrap service", () => {
    const files = [
      join(SRC, "app.ts"),
      ...["routes", "controllers", "middleware"].flatMap((dir) =>
        readdirSync(join(SRC, dir))
          .filter((f) => f.endsWith(".ts"))
          .map((f) => join(SRC, dir, f))
      ),
    ];
    for (const f of files) {
      let text = "";
      try {
        text = readFileSync(f, "utf8");
      } catch {
        continue;
      }
      assert.ok(!/initialAdminService|bootstrapInitialAdmin/.test(text), `${f} references the bootstrap`);
    }
  });

  // Until 2026-12-15 this pinned normal user creation as unchanged by the
  // bootstrap work. F-1/F-2 (owner-approved) changed it on purpose; what must
  // still hold is that ordinary creation can never produce an administrator
  // and never uses the name-based password, leaving ADMIN to this CLI.
  it("normal user creation cannot create ADMIN and does not use name-based passwords (F-1/F-2)", async () => {
    const { ASSIGNABLE_ROLE_NAMES, ADMIN_ROLE_NAME } = await import("../config/rbacDefinitions.js");
    assert.ok(!ASSIGNABLE_ROLE_NAMES.includes(ADMIN_ROLE_NAME));
    const text = readFileSync(join(SRC, "services", "userService.ts"), "utf8");
    const createUserBody = text.slice(text.indexOf("export async function createUser("), text.indexOf("export class UserServiceError"));
    assert.ok(createUserBody.length > 0);
    assert.ok(createUserBody.includes("generateTemporaryPassword()"));
    assert.ok(!createUserBody.includes("generateDefaultPassword("));
  });
});

// ---------------------------------------------------------------------------
// 10. Optional employee number
// ---------------------------------------------------------------------------

describe("BOOT-10 optional employee number", () => {
  for (const [label, value] of [
    ["omitted", undefined],
    ["blank", "   "],
    ["empty", ""],
    ["null", null],
  ] as const) {
    it(`creates the admin with a NULL employee number when ${label}`, async () => {
      const role = await makeRole(`NONUM_${label.toUpperCase()}`);
      const input: Record<string, unknown> = details();
      if (value === undefined) delete input.employeeNumber;
      else input.employeeNumber = value;

      const result = await bootstrapInitialAdmin(input, { roleName: role });
      const e = await prisma.employee.findUniqueOrThrow({ where: { id: result.employeeId } });
      assert.equal(e.employeeNumber, null, "must be NULL, never blank or a placeholder");
      assert.equal(await holders(role), 1);

      const log = await prisma.auditLog.findFirstOrThrow({
        where: { action: BOOTSTRAP_AUDIT_ACTION, entityId: result.userId },
      });
      assert.equal((log.newValues as Record<string, unknown>).employeeNumber, null);
    });
  }

  it("trims a supplied employee number", async () => {
    const role = await makeRole("TRIMNUM");
    const input = details();
    const result = await bootstrapInitialAdmin(
      { ...input, employeeNumber: `  ${input.employeeNumber}  ` },
      { roleName: role }
    );
    const e = await prisma.employee.findUniqueOrThrow({ where: { id: result.employeeId } });
    assert.equal(e.employeeNumber, input.employeeNumber);
  });

  it("still rejects an employee number over 50 characters", async () => {
    const role = await makeRole("LONGNUM");
    await expectCode(
      bootstrapInitialAdmin(details({ employeeNumber: "x".repeat(51) }), { roleName: role }),
      "VALIDATION_FAILED"
    );
  });

  it("does not treat a missing number as a duplicate of other NULL numbers", async () => {
    // Several earlier BOOT-10 runs already created employees with NULL numbers.
    const role = await makeRole("NULLDUP");
    const input: Record<string, unknown> = details();
    delete input.employeeNumber;
    await bootstrapInitialAdmin(input, { roleName: role });
    assert.equal(await holders(role), 1);
  });

  it("lowercases the email for both the employee and the user", async () => {
    const role = await makeRole("LOWER");
    const input = details();
    const mixed = input.email.toUpperCase();
    const result = await bootstrapInitialAdmin({ ...input, email: mixed }, { roleName: role });
    const [u, e] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: result.userId } }),
      prisma.employee.findUniqueOrThrow({ where: { id: result.employeeId } }),
    ]);
    assert.equal(u.email, input.email.toLowerCase());
    assert.equal(e.email, input.email.toLowerCase());
  });
});
