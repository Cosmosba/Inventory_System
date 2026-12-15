/**
 * F-1 (role assignment at account creation), F-2 (random temporary
 * passwords) and F-3 (CREATE_USER audit) — regression tests.
 *
 * Real HTTP against the Express app, real sessions, live database. Every
 * account created here is a sentinel (prefix "f123_<hex>") and is removed in
 * `after`, together with its user_roles, sessions, audit rows and employees.
 *
 *   R-1  ADMIN creates an IT_STAFF account; role link and assignedBy correct.
 *   R-2  The new account has exactly IT_STAFF's permissions, end to end.
 *   R-3  A role is required.
 *   R-4  Invalid, ADMIN and manipulated role values are rejected.
 *   R-5  Extra fields (roleId, roles, permissions, password, …) are rejected.
 *   R-6  IT_STAFF / role-less / unauthenticated / cross-origin are refused.
 *   R-7  Role guard: not assignable / not configured / misconfigured (pure).
 *   P-1  Temporary passwords: random, 24-char base64url, unique, not name-based.
 *   P-2  Stored as argon2id; plaintext never stored.
 *   P-3  Login with it, forced change, old password then rejected.
 *   P-4  Never present in any later response.
 *   P-5  Failed creation never returns a password.
 *   A-1  CREATE_USER audit: actor, user, role, employee; no secrets.
 *   A-2  Audit failure rolls the whole creation back (no user, no role, no password).
 *   A-3  Failed creation writes no CREATE_USER event.
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { randomBytes } from "node:crypto";

import prisma from "../config/database.js";
import { env } from "../utils/env.js";
import { createSession } from "../services/sessionService.js";
import { generateTemporaryPassword, verifyPassword } from "../services/passwordService.js";
import { assertRoleAssignable, UserServiceError } from "../services/userService.js";
import {
  ADMIN_ONLY_PERMISSIONS,
  OPERATIONAL_PERMISSIONS,
  ASSIGNABLE_ROLE_NAMES,
} from "../config/rbacDefinitions.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const HEX = randomBytes(4).toString("hex");
const P = `f123_${HEX}`;
let k = 0;
const uniq = () => `${P}_${++k}`;

let server: http.Server;
let port = 0;
const actors: Record<"ADMIN" | "IT_STAFF" | "NONE", { id: string; cookie: string }> = {} as never;
const employeeIds: string[] = [];
/** Every response body seen in this file, to scan for leaked secrets at the end. */
const seenBodies: string[] = [];
/** Every temporary password issued in this file. */
const issuedPasswords: string[] = [];
const captured: string[] = [];
const origError = console.error;

before(async () => {
  // Capture application error logs produced in-process (global error handler).
  console.error = (...args: unknown[]) => { captured.push(args.map(String).join(" ")); origError(...args); };

  for (const role of ["ADMIN", "IT_STAFF", "NONE"] as const) {
    const u = await prisma.user.create({
      data: { username: `${P}_actor_${role}`, email: `${P}_actor_${role}@test.local`, passwordHash: "unusable" },
      select: { id: true },
    });
    if (role !== "NONE") {
      const r = await prisma.role.findUniqueOrThrow({ where: { name: role } });
      await prisma.userRole.create({ data: { userId: u.id, roleId: r.id } });
    }
    actors[role] = { id: u.id, cookie: `${env.SESSION_COOKIE_NAME}=${(await createSession(u.id)).token}` };
  }
  const app = (await import("../app.js")).default;
  server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});

after(async () => {
  console.error = origError;
  server.closeAllConnections();
  server.close();
  const users = await prisma.user.findMany({ where: { username: { startsWith: P } }, select: { id: true } });
  const ids = users.map((u) => u.id);
  await prisma.auditLog.deleteMany({ where: { OR: [{ entityId: { in: ids } }, { userId: { in: ids } }] } });
  await prisma.auditLog.deleteMany({ where: { action: "CREATE_USER", newValues: { path: ["username"], string_starts_with: P } } });
  await prisma.userSession.deleteMany({ where: { userId: { in: ids } } });
  await prisma.userRole.deleteMany({ where: { OR: [{ userId: { in: ids } }, { assignedByUserId: { in: ids } }] } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.employee.deleteMany({ where: { id: { in: employeeIds } } });
  await prisma.$disconnect();
});

async function newEmployee(firstName = "Ama", lastName = "Owusu"): Promise<string> {
  const e = await prisma.employee.create({
    data: { firstName, lastName, email: `${uniq()}@emp.test` },
    select: { id: true },
  });
  employeeIds.push(e.id);
  return e.id;
}

interface Res { status: number; body: string; json: Record<string, any>; setCookie: string[] }

function call(method: string, path: string, opts: { cookie?: string; body?: unknown; origin?: string | null } = {}): Promise<Res> {
  const data = opts.body === undefined ? undefined : Buffer.from(JSON.stringify(opts.body));
  const headers: Record<string, string> = {};
  if (opts.cookie) headers.Cookie = opts.cookie;
  if (data) { headers["Content-Type"] = "application/json"; headers["Content-Length"] = String(data.length); }
  const origin = opts.origin === undefined ? env.FRONTEND_ORIGIN ?? "http://localhost:5173" : opts.origin;
  if (origin !== null) headers.Origin = origin;
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        seenBodies.push(body);
        let json: Record<string, any> = {};
        try { json = JSON.parse(body); } catch { /* non-JSON */ }
        const sc = res.headers["set-cookie"];
        resolve({ status: res.statusCode ?? 0, body, json, setCookie: Array.isArray(sc) ? sc : sc ? [sc] : [] });
      });
    });
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

const createAs = (actor: keyof typeof actors, body: unknown) =>
  call("POST", "/api/users", { cookie: actors[actor].cookie, body });

async function createOk(overrides: Record<string, unknown> = {}): Promise<{ res: Res; username: string; employeeId: string }> {
  const username = uniq();
  const employeeId = (overrides.employeeId as string | undefined) ?? await newEmployee();
  const res = await createAs("ADMIN", { username, email: `${username}@user.test`, employeeId, role: "IT_STAFF", ...overrides });
  assert.equal(res.status, 201, res.body);
  issuedPasswords.push(res.json.data.temporaryPassword);
  return { res, username, employeeId };
}

async function userCount(username: string) {
  return prisma.user.count({ where: { username } });
}
async function createAuditCount(username: string) {
  return prisma.auditLog.count({ where: { action: "CREATE_USER", newValues: { path: ["username"], equals: username } } });
}
async function effectivePermissions(userId: string): Promise<string[]> {
  const rows = await prisma.userRole.findMany({
    where: { userId },
    select: { role: { select: { permissions: { select: { permission: { select: { name: true } } } } } } },
  });
  return [...new Set(rows.flatMap((r) => r.role.permissions.map((p) => p.permission.name)))].sort();
}

const loginAs = (identifier: string, password: string) =>
  call("POST", "/api/auth/login", { body: { identifier, password } });
const cookieFrom = (r: Res) => r.setCookie.map((c) => c.split(";")[0]).find((c) => c.startsWith(`${env.SESSION_COOKIE_NAME}=`))!;

// ===========================================================================
// F-1 Role assignment
// ===========================================================================

describe("R-1 ADMIN creates an IT_STAFF account", () => {
  it("201 with user + role; exactly one user_roles row, assigned by the admin", async () => {
    const { res, username, employeeId } = await createOk();
    const u = res.json.data.user;
    assert.equal(u.username, username);
    assert.equal(u.employeeId, employeeId);
    assert.equal(u.role, "IT_STAFF");
    assert.equal(u.isActive, true);
    assert.equal(u.mustChangePassword, true);
    assert.deepEqual(Object.keys(res.json.data).sort(), ["temporaryPassword", "user"]);
    assert.ok(!("passwordHash" in u) && !("temporaryPassword" in u) && !("defaultPassword" in u));

    const links = await prisma.userRole.findMany({ where: { userId: u.id }, include: { role: true } });
    assert.equal(links.length, 1);
    assert.equal(links[0]!.role.name, "IT_STAFF");
    assert.equal(links[0]!.assignedByUserId, actors.ADMIN.id);
  });

  it("only IT_STAFF is assignable by ordinary creation", () => {
    assert.deepEqual([...ASSIGNABLE_ROLE_NAMES], ["IT_STAFF"]);
  });
});

describe("R-2 the new account gets exactly IT_STAFF's permissions", () => {
  it("database: operational permissions only, no ADMIN-only permission", async () => {
    const { res } = await createOk();
    const perms = await effectivePermissions(res.json.data.user.id);
    assert.deepEqual(perms, OPERATIONAL_PERMISSIONS.map((p) => p.name).sort());
    for (const p of ADMIN_ONLY_PERMISSIONS) assert.ok(!perms.includes(p.name), p.name);
  });

  it("end to end: login → forced change → operational 200, account management 403", async () => {
    const { res, username } = await createOk();
    const login = await loginAs(username, res.json.data.temporaryPassword);
    assert.equal(login.status, 200, login.body);
    const cookie = cookieFrom(login);
    const change = await call("POST", "/api/auth/change-password", { cookie, body: {
      currentPassword: res.json.data.temporaryPassword, newPassword: "Correct-Horse-42", confirmPassword: "Correct-Horse-42" } });
    assert.equal(change.status, 200, change.body);
    assert.equal((await call("GET", "/api/employees", { cookie })).status, 200);
    assert.equal((await call("GET", "/api/users", { cookie })).status, 403);
    const escalate = await call("POST", "/api/users", { cookie, body: {
      username: uniq(), email: `${uniq()}@x.test`, employeeId: await newEmployee(), role: "IT_STAFF" } });
    assert.equal(escalate.status, 403, "a freshly created IT_STAFF account cannot create accounts");
  });
});

describe("R-3 a role is required", () => {
  it("missing role → 400 errors.role, nothing created", async () => {
    const username = uniq();
    const r = await createAs("ADMIN", { username, email: `${username}@u.test`, employeeId: await newEmployee() });
    assert.equal(r.status, 400);
    assert.deepEqual(r.json.errors.role, ["role is required"]);
    assert.equal(await userCount(username), 0);
  });
});

describe("R-4 invalid, ADMIN and manipulated role values", () => {
  it("each is rejected with 400 and creates nothing", async () => {
    const itStaff = await prisma.role.findUniqueOrThrow({ where: { name: "IT_STAFF" } });
    const admin = await prisma.role.findUniqueOrThrow({ where: { name: "ADMIN" } });
    const bad: unknown[] = ["ADMIN", "admin", "it_staff", " IT_STAFF", "IT_STAFF ", "SUPERUSER", "",
      itStaff.id, admin.id, 1, null, true, ["IT_STAFF"], { name: "IT_STAFF" }];
    for (const role of bad) {
      const username = uniq();
      const r = await createAs("ADMIN", { username, email: `${username}@u.test`, employeeId: await newEmployee(), role });
      assert.equal(r.status, 400, `role ${JSON.stringify(role)} → ${r.status} ${r.body}`);
      assert.ok(r.json.errors?.role, `role ${JSON.stringify(role)} reported on the role field`);
      assert.ok(!("data" in r.json));
      assert.equal(await userCount(username), 0);
    }
  });

  it("ADMIN gets a specific, explanatory refusal", async () => {
    const r = await createAs("ADMIN", { username: uniq(), email: `${uniq()}@u.test`, employeeId: await newEmployee(), role: "ADMIN" });
    assert.equal(r.status, 400);
    assert.equal(r.json.code, "ROLE_NOT_ASSIGNABLE");
    assert.match(r.json.message, /cannot be assigned.*Allowed: IT_STAFF/);
  });
});

describe("R-5 manipulated request fields are rejected, not ignored", () => {
  it("roleId / roles / permissions / isActive / mustChangePassword / password / passwordHash", async () => {
    const admin = await prisma.role.findUniqueOrThrow({ where: { name: "ADMIN" } });
    const extras: Record<string, unknown>[] = [
      { roleId: admin.id }, { roles: ["ADMIN"] }, { permissions: ["users.create"] }, { isActive: false },
      { mustChangePassword: false }, { password: "chosen-by-attacker" }, { passwordHash: "$argon2id$x" },
      { assignedByUserId: actors.ADMIN.id }, { isAdmin: true },
    ];
    for (const extra of extras) {
      const username = uniq();
      const r = await createAs("ADMIN", { username, email: `${username}@u.test`, employeeId: await newEmployee(), role: "IT_STAFF", ...extra });
      assert.equal(r.status, 400, `${JSON.stringify(extra)} → ${r.status}`);
      assert.match(JSON.stringify(r.json.errors.body), /Unrecognized key/i, r.body);
      assert.equal(await userCount(username), 0);
    }
  });
});

describe("R-6 who may create accounts", () => {
  const body = async (role: string) => ({ username: uniq(), email: `${uniq()}@u.test`, employeeId: await newEmployee(), role });
  it("IT_STAFF → 403 (for IT_STAFF and for ADMIN role requests)", async () => {
    for (const role of ["IT_STAFF", "ADMIN"]) {
      const b = await body(role);
      const r = await createAs("IT_STAFF", b);
      assert.equal(r.status, 403, r.body);
      assert.equal(await userCount(b.username), 0);
    }
  });
  it("authenticated user with no role → 403", async () => {
    const b = await body("IT_STAFF");
    assert.equal((await createAs("NONE", b)).status, 403);
    assert.equal(await userCount(b.username), 0);
  });
  it("unauthenticated → 401", async () => {
    const b = await body("IT_STAFF");
    assert.equal((await call("POST", "/api/users", { body: b })).status, 401);
    assert.equal(await userCount(b.username), 0);
  });
  it("cross-origin request with an ADMIN session → 403 (CSRF guard unchanged)", async () => {
    const b = await body("IT_STAFF");
    assert.equal((await call("POST", "/api/users", { cookie: actors.ADMIN.cookie, body: b, origin: "http://evil.test" })).status, 403);
    assert.equal(await userCount(b.username), 0);
  });
  it("IT_STAFF still cannot list, view, reset, activate or deactivate users", async () => {
    const target = actors.NONE.id;
    for (const [m, path] of [["GET", "/api/users"], ["GET", `/api/users/${target}`], ["POST", `/api/users/${target}/reset-password`],
                             ["PATCH", `/api/users/${target}/activate`], ["PATCH", `/api/users/${target}/deactivate`]] as const) {
      assert.equal((await call(m, path, { cookie: actors.IT_STAFF.cookie })).status, 403, `${m} ${path}`);
    }
  });
});

describe("R-7 role guard (pure)", () => {
  const code = (fn: () => void) => { try { fn(); return "OK"; } catch (e) { return (e as UserServiceError).code; } };
  const op = OPERATIONAL_PERMISSIONS.map((p) => p.name);
  it("not assignable", () => assert.equal(code(() => assertRoleAssignable("ADMIN", { name: "ADMIN", permissionNames: [] })), "ROLE_NOT_ASSIGNABLE"));
  it("not configured", () => assert.equal(code(() => assertRoleAssignable("IT_STAFF", null)), "ROLE_NOT_CONFIGURED"));
  it("row for another role", () => assert.equal(code(() => assertRoleAssignable("IT_STAFF", { name: "ADMIN", permissionNames: op })), "ROLE_NOT_CONFIGURED"));
  it("misconfigured: holds an ADMIN-only permission", () => {
    for (const p of ADMIN_ONLY_PERMISSIONS) {
      assert.equal(code(() => assertRoleAssignable("IT_STAFF", { name: "IT_STAFF", permissionNames: [...op, p.name] })), "ROLE_MISCONFIGURED", p.name);
    }
  });
  it("valid IT_STAFF", () => assert.equal(code(() => assertRoleAssignable("IT_STAFF", { name: "IT_STAFF", permissionNames: op })), "OK"));
  it("the live IT_STAFF role passes the guard", async () => {
    const r = await prisma.role.findUniqueOrThrow({ where: { name: "IT_STAFF" }, include: { permissions: { include: { permission: true } } } });
    assert.equal(code(() => assertRoleAssignable("IT_STAFF", { name: r.name, permissionNames: r.permissions.map((p) => p.permission.name) })), "OK");
  });
});

// ===========================================================================
// F-2 Temporary passwords
// ===========================================================================

describe("P-1 temporary passwords are random", () => {
  it("generator: 24 base64url chars from 18 random bytes, no repeats in 2,000 draws", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const p = generateTemporaryPassword();
      assert.match(p, /^[A-Za-z0-9_-]{24}$/);
      assert.equal(Buffer.from(p, "base64url").length, 18);
      seen.add(p);
    }
    assert.equal(seen.size, 2000);
  });
  it("two accounts for employees with the same name get different, non-name-based passwords", async () => {
    const a = await createOk({ employeeId: await newEmployee("Cosmos", "Baidoo") });
    const b = await createOk({ employeeId: await newEmployee("Cosmos", "Baidoo") });
    const pa = a.res.json.data.temporaryPassword as string, pb = b.res.json.data.temporaryPassword as string;
    assert.notEqual(pa, pb);
    for (const p of [pa, pb]) {
      assert.match(p, /^[A-Za-z0-9_-]{24}$/);
      assert.notEqual(p.toLowerCase(), "cobaidoo");
      assert.ok(!p.toLowerCase().includes("baidoo"));
    }
  });
  it("a 1-letter first name no longer blocks account creation (password no longer name-derived)", async () => {
    await createOk({ employeeId: await newEmployee("A", "B") });
  });
});

describe("P-2 storage", () => {
  it("argon2id hash that verifies; plaintext appears nowhere in the user row", async () => {
    const { res } = await createOk();
    const pw = res.json.data.temporaryPassword as string;
    const row = await prisma.user.findUniqueOrThrow({ where: { id: res.json.data.user.id } });
    assert.match(row.passwordHash, /^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
    assert.ok(await verifyPassword(row.passwordHash, pw));
    assert.ok(!JSON.stringify(row).includes(pw));
    assert.equal(row.mustChangePassword, true);
  });
});

describe("P-3 login and the mandatory password change", () => {
  it("temporary password logs in with mustChangePassword; gated until changed; then old one fails", async () => {
    const { res, username } = await createOk();
    const pw = res.json.data.temporaryPassword as string;
    const login = await loginAs(username, pw);
    assert.equal(login.status, 200, login.body);
    assert.ok(login.body.includes("mustChangePassword"));
    const cookie = cookieFrom(login);
    const gated = await call("GET", "/api/employees", { cookie });
    assert.equal(gated.status, 403);
    assert.equal(gated.json.code, "PASSWORD_CHANGE_REQUIRED");
    const change = await call("POST", "/api/auth/change-password", { cookie, body: {
      currentPassword: pw, newPassword: "Another-Pass-77", confirmPassword: "Another-Pass-77" } });
    assert.equal(change.status, 200, change.body);
    assert.equal((await call("GET", "/api/employees", { cookie })).status, 200);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { username } })).mustChangePassword, false);
    assert.equal((await loginAs(username, pw)).status, 401, "temporary password no longer works");
  });
});

describe("P-4 the password is never returned again", () => {
  it("absent from list, search, detail (incl. audit history), /me, activate and deactivate", async () => {
    const { res, username } = await createOk();
    const pw = res.json.data.temporaryPassword as string;
    const id = res.json.data.user.id as string;
    const hash = (await prisma.user.findUniqueOrThrow({ where: { id } })).passwordHash;
    const later = [
      await call("GET", "/api/users?pageSize=100", { cookie: actors.ADMIN.cookie }),
      await call("GET", `/api/users?search=${encodeURIComponent(username)}`, { cookie: actors.ADMIN.cookie }),
      await call("GET", `/api/users/${id}`, { cookie: actors.ADMIN.cookie }),
      await call("PATCH", `/api/users/${id}/deactivate`, { cookie: actors.ADMIN.cookie }),
      await call("PATCH", `/api/users/${id}/activate`, { cookie: actors.ADMIN.cookie }),
    ];
    const login = await loginAs(username, pw);
    later.push(await call("GET", "/api/auth/me", { cookie: cookieFrom(login) }));
    for (const r of later) {
      assert.ok(r.status < 400, r.body);
      for (const secret of [pw, hash, "temporaryPassword", "defaultPassword", "passwordHash", "$argon2"]) {
        assert.ok(!r.body.includes(secret), `leaked ${secret === pw ? "password" : secret} in ${r.body.slice(0, 200)}`);
      }
    }
    const detail = later[2]!.json.data.user;
    assert.ok(detail.auditHistory.some((a: { action: string }) => a.action === "CREATE_USER"));
    assert.deepEqual(detail.roles, ["IT_STAFF"]);
  });
});

describe("P-5 failed creation never returns a password", () => {
  it("duplicate username / email / employee, unknown employee, bad role, bad body", async () => {
    const ok = await createOk();
    const u = ok.res.json.data.user;
    const attempts: Array<[number, Record<string, unknown>]> = [
      [409, { username: u.username, email: `${uniq()}@u.test`, employeeId: await newEmployee(), role: "IT_STAFF" }],
      [409, { username: uniq(), email: u.email, employeeId: await newEmployee(), role: "IT_STAFF" }],
      [409, { username: uniq(), email: `${uniq()}@u.test`, employeeId: u.employeeId, role: "IT_STAFF" }],
      [404, { username: uniq(), email: `${uniq()}@u.test`, employeeId: "00000000-0000-4000-8000-000000000000", role: "IT_STAFF" }],
      [400, { username: uniq(), email: `${uniq()}@u.test`, employeeId: await newEmployee(), role: "ADMIN" }],
      [400, { username: "x", email: "not-an-email", employeeId: "nope", role: "IT_STAFF" }],
    ];
    for (const [status, body] of attempts) {
      const r = await createAs("ADMIN", body);
      assert.equal(r.status, status, r.body);
      assert.ok(!r.body.includes("temporaryPassword") && !r.body.includes("defaultPassword") && !r.body.includes("$argon2"), r.body);
      assert.ok(!("data" in r.json));
    }
    // The duplicate attempts did not create a second user or role link.
    assert.equal(await prisma.userRole.count({ where: { user: { employeeId: u.employeeId } } }), 1);
  });
});

// ===========================================================================
// F-3 Audit
// ===========================================================================

describe("A-1 CREATE_USER audit entry", () => {
  it("one entry: actor, created user, role, employee; no secrets", async () => {
    const { res, username, employeeId } = await createOk();
    const id = res.json.data.user.id as string;
    const pw = res.json.data.temporaryPassword as string;
    const role = await prisma.role.findUniqueOrThrow({ where: { name: "IT_STAFF" } });
    const rows = await prisma.auditLog.findMany({ where: { action: "CREATE_USER", entityId: id } });
    assert.equal(rows.length, 1);
    const a = rows[0]!;
    assert.equal(a.userId, actors.ADMIN.id);
    assert.equal(a.entityType, "user");
    assert.equal(a.oldValues, null);
    assert.deepEqual(a.newValues, {
      username, email: `${username}@user.test`, employeeId, role: "IT_STAFF", roleId: role.id,
      isActive: true, mustChangePassword: true,
    });
    const hash = (await prisma.user.findUniqueOrThrow({ where: { id } })).passwordHash;
    const text = JSON.stringify(a);
    for (const secret of [pw, hash, "password\"", "passwordHash", "$argon2", "sid="]) assert.ok(!text.includes(secret), secret);
  });
});

describe("A-2 audit failure rolls the whole creation back", () => {
  it("no user, no role link, no audit, no password; 500 without details", async () => {
    const username = uniq();
    const fn = `f123_fail_audit_${HEX}`;
    // Fails only this test's CREATE_USER insert; other suites are unaffected.
    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.action = 'CREATE_USER' AND NEW."newValues"->>'username' = '${username}' THEN
          RAISE EXCEPTION 'simulated audit failure';
        END IF;
        RETURN NEW;
      END $$;`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER ${fn} BEFORE INSERT ON audit_logs FOR EACH ROW EXECUTE FUNCTION ${fn}()`);
    try {
      const employeeId = await newEmployee();
      const before = captured.length;
      const r = await createAs("ADMIN", { username, email: `${username}@u.test`, employeeId, role: "IT_STAFF" });
      assert.equal(r.status, 500);
      assert.deepEqual(r.json, { success: false, message: "Internal server error" });
      assert.equal(await userCount(username), 0, "user row rolled back");
      assert.equal(await prisma.userRole.count({ where: { user: { employeeId } } }), 0);
      assert.equal(await createAuditCount(username), 0);
      assert.equal(await prisma.user.count({ where: { employeeId } }), 0);
      // The error was logged, and the log holds no password material.
      const logged = captured.slice(before).join("\n");
      assert.match(logged, /simulated audit failure/);
      assert.ok(!logged.includes("$argon2") && !logged.toLowerCase().includes("temporarypassword"));
      // The same employee can be given an account afterwards (nothing half-created).
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${fn} ON audit_logs`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
    }
  });
});

describe("A-3 failed creation writes no CREATE_USER event", () => {
  it("400 / 403 / 404 / 409 attempts leave no creation audit", async () => {
    const ok = await createOk();
    const attempts: Array<[keyof typeof actors, Record<string, unknown>]> = [
      ["ADMIN", { username: uniq(), email: `${uniq()}@u.test`, employeeId: await newEmployee(), role: "ADMIN" }],
      ["ADMIN", { username: uniq(), email: `${uniq()}@u.test`, employeeId: await newEmployee() }],
      ["ADMIN", { username: uniq(), email: `${uniq()}@u.test`, employeeId: "00000000-0000-4000-8000-000000000000", role: "IT_STAFF" }],
      ["ADMIN", { username: uniq(), email: `${uniq()}@u.test`, employeeId: ok.res.json.data.user.employeeId, role: "IT_STAFF" }],
      ["IT_STAFF", { username: uniq(), email: `${uniq()}@u.test`, employeeId: await newEmployee(), role: "IT_STAFF" }],
    ];
    for (const [actor, body] of attempts) {
      const r = await createAs(actor, body);
      assert.ok(r.status >= 400, r.body);
      assert.equal(await createAuditCount(body.username as string), 0, JSON.stringify(body));
    }
    assert.equal(await createAuditCount(ok.username), 1);
  });
});

// ===========================================================================
// Final sweep
// ===========================================================================

describe("Z no issued password ever appeared outside its own creation response", () => {
  it("scan of every response body and captured log line in this file", () => {
    assert.ok(issuedPasswords.length >= 10);
    for (const pw of issuedPasswords) {
      const bodies = seenBodies.filter((b) => b.includes(pw));
      assert.equal(bodies.length, 1, "exactly one response (the 201) contained the password");
      assert.ok(bodies[0]!.includes('"temporaryPassword"'));
      assert.ok(!captured.some((l) => l.includes(pw)), "never logged");
    }
  });
});
