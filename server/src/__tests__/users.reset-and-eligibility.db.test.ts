/**
 * Follow-up to F-1/F-2/F-3:
 *   Part A — password reset issues a random temporary password (shared
 *            generateTemporaryPassword), atomically with session revocation
 *            and the RESET_PASSWORD audit entry.
 *   Part B — a new account may only be created for an ACTIVE employee.
 *
 * Real HTTP against the Express app, real sessions, live database. Every
 * account and employee created here is a sentinel (prefix "rpe_<hex>") and is
 * removed in `after`, together with sessions, role links and audit rows.
 *
 *   RS-1  Reset returns a random 24-char base64url password, not name-based.
 *   RS-2  The shared generator is reused; the name-based generator is gone.
 *   RS-3  Stored as argon2id; plaintext never stored; mustChangePassword = true.
 *   RS-4  Login with it → forced change → old and temporary passwords rejected.
 *   RS-5  All target sessions revoked; admin's and other users' sessions kept.
 *   RS-6  Self-reset (existing behaviour) revokes the admin's own sessions.
 *   RS-7  Revocation failure: 500, nothing changed, no password, no audit.
 *   RS-8  RESET_PASSWORD audit unchanged and secret-free; failures write none.
 *   RS-9  IT_STAFF / role-less / unauthenticated / cross-origin refused.
 *   RS-10 Existing 400 / 404 / 422 responses preserved, without a password.
 *   EL-1  ACTIVE employee: account created.
 *   EL-2  INACTIVE / TRANSFERRED / TERMINATED: 422 EMPLOYEE_NOT_ACTIVE, nothing written.
 *   EL-3  ACTIVE employee without an official Employee Number: account created.
 *   EL-4  Existing account keeps authenticating after the employee's status changes.
 *   EL-5  Unknown employee is still 404.
 *   Z     Every issued password appeared in exactly one response, and no log.
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import prisma from "../config/database.js";
import { env } from "../utils/env.js";
import { createSession } from "../services/sessionService.js";
import { hashPassword, verifyPassword } from "../services/passwordService.js";
import * as userService from "../services/userService.js";

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const HEX = randomBytes(4).toString("hex");
const P = `rpe_${HEX}`;
let k = 0;
const uniq = () => `${P}_${++k}`;
const ORIGINAL_PASSWORD = "Original-pw-for-tests-1";

let server: http.Server;
let port = 0;
const actors: Record<"ADMIN" | "IT_STAFF" | "NONE", { id: string; cookie: string }> = {} as never;
const employeeIds: string[] = [];
const seenBodies: string[] = [];
const issuedPasswords: string[] = [];
const captured: string[] = [];
const origError = console.error;
let originalHash = "";

before(async () => {
  console.error = (...args: unknown[]) => { captured.push(args.map(String).join(" ")); origError(...args); };
  originalHash = await hashPassword(ORIGINAL_PASSWORD);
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
  await prisma.auditLog.deleteMany({ where: { entityId: { in: employeeIds } } });
  await prisma.employee.deleteMany({ where: { id: { in: employeeIds } } });
  await prisma.$disconnect();
});

type Status = "ACTIVE" | "INACTIVE" | "TRANSFERRED" | "TERMINATED";

async function newEmployee(opts: { firstName?: string; lastName?: string; status?: Status; employeeNumber?: string | null } = {}): Promise<string> {
  const e = await prisma.employee.create({
    data: {
      firstName: opts.firstName ?? "Ama",
      lastName: opts.lastName ?? "Owusu",
      email: `${uniq()}@emp.test`,
      status: opts.status ?? "ACTIVE",
      employeeNumber: opts.employeeNumber === undefined ? null : opts.employeeNumber,
    },
    select: { id: true },
  });
  employeeIds.push(e.id);
  return e.id;
}

/** A sentinel IT_STAFF account with a known password, as if it had been in use. */
async function newTarget(name: { firstName?: string; lastName?: string } = {}): Promise<{ id: string; username: string }> {
  const username = uniq();
  const employeeId = await newEmployee(name);
  const u = await prisma.user.create({
    data: { username, email: `${username}@user.test`, passwordHash: originalHash, employeeId, mustChangePassword: false },
    select: { id: true },
  });
  const r = await prisma.role.findUniqueOrThrow({ where: { name: "IT_STAFF" } });
  await prisma.userRole.create({ data: { userId: u.id, roleId: r.id } });
  return { id: u.id, username };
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

const resetAs = (cookie: string | undefined, userId: string, origin?: string | null) =>
  call("POST", `/api/users/${userId}/reset-password`, { cookie, origin });

async function resetOk(userId: string, cookie = actors.ADMIN.cookie): Promise<string> {
  const r = await resetAs(cookie, userId);
  assert.equal(r.status, 200, r.body);
  const pw = r.json.data.temporaryPassword as string;
  issuedPasswords.push(pw);
  return pw;
}

const loginAs = (identifier: string, password: string) =>
  call("POST", "/api/auth/login", { body: { identifier, password } });
const cookieFrom = (r: Res) => r.setCookie.map((c) => c.split(";")[0]).find((c) => c.startsWith(`${env.SESSION_COOKIE_NAME}=`))!;
const resetAuditCount = (targetId: string) => prisma.auditLog.count({ where: { action: "RESET_PASSWORD", entityId: targetId } });
const activeSessions = (userId: string) => prisma.userSession.count({ where: { userId, revokedAt: null } });
const sessionCookie = async (userId: string) => `${env.SESSION_COOKIE_NAME}=${(await createSession(userId)).token}`;

// ===========================================================================
// Part A — password reset
// ===========================================================================

describe("RS-1 reset returns a random, non-name-based temporary password", () => {
  it("24-char base64url; same-named employees get different passwords", async () => {
    const a = await newTarget({ firstName: "Cosmos", lastName: "Baidoo" });
    const b = await newTarget({ firstName: "Cosmos", lastName: "Baidoo" });
    const pa = await resetOk(a.id);
    const pb = await resetOk(b.id);
    for (const pw of [pa, pb]) {
      assert.match(pw, /^[A-Za-z0-9_-]{24}$/);
      assert.notEqual(pw, "cobaidoo");
      assert.ok(!pw.toLowerCase().includes("baidoo") && !pw.toLowerCase().startsWith("co" + "baid"));
    }
    assert.notEqual(pa, pb);
    // Resetting the same account twice gives a different password each time.
    const pa2 = await resetOk(a.id);
    assert.notEqual(pa, pa2);
  });

  it("an employee with a one-letter first name can now be reset (no name rule)", async () => {
    const t = await newTarget({ firstName: "A", lastName: "Mensah" });
    const pw = await resetOk(t.id);
    assert.match(pw, /^[A-Za-z0-9_-]{24}$/);
  });

  it("response data holds only the password; no hash or user fields", async () => {
    const t = await newTarget();
    const r = await resetAs(actors.ADMIN.cookie, t.id);
    assert.equal(r.status, 200);
    issuedPasswords.push(r.json.data.temporaryPassword);
    assert.deepEqual(Object.keys(r.json).sort(), ["data", "message", "success"]);
    assert.deepEqual(Object.keys(r.json.data), ["temporaryPassword"]);
    assert.ok(!r.body.includes("defaultPassword"), "old key no longer sent");
    assert.ok(!r.body.includes("$argon2") && !r.body.includes("passwordHash"));
  });
});

describe("RS-2 the shared generator is reused", () => {
  const here = fileURLToPath(new URL(".", import.meta.url));
  const userSrc = readFileSync(`${here}../services/userService.ts`, "utf8");
  const ctrlSrc = readFileSync(`${here}../controllers/userController.ts`, "utf8");
  const resetBody = userSrc.slice(userSrc.indexOf("export async function resetUserPassword"), userSrc.indexOf("// List / search users"));

  it("resetUserPassword calls generateTemporaryPassword() from passwordService", () => {
    assert.match(userSrc, /import \{[^}]*\bgenerateTemporaryPassword\b[^}]*\} from "\.\/passwordService\.js"/);
    assert.ok(resetBody.includes("generateTemporaryPassword()"));
  });

  it("no name-based or duplicate generator remains", () => {
    assert.equal("generateDefaultPassword" in userService, false);
    assert.ok(!userSrc.includes("generateDefaultPassword"));
    assert.ok(!userSrc.includes("randomBytes"), "userService must not roll its own random generator");
    assert.ok(!resetBody.includes("firstName") && !resetBody.includes("lastName"));
    assert.ok(!ctrlSrc.includes("first name") && !ctrlSrc.includes("last name"));
  });
});

describe("RS-3 storage", () => {
  it("argon2id hash that verifies; plaintext not stored; mustChangePassword = true", async () => {
    const t = await newTarget();
    const pw = await resetOk(t.id);
    const row = await prisma.user.findUniqueOrThrow({ where: { id: t.id } });
    assert.match(row.passwordHash, /^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
    assert.notEqual(row.passwordHash, originalHash);
    assert.ok(await verifyPassword(row.passwordHash, pw));
    assert.ok(!(await verifyPassword(row.passwordHash, ORIGINAL_PASSWORD)));
    assert.equal(row.mustChangePassword, true);
    assert.ok(!JSON.stringify(row).includes(pw), "plaintext must not appear in the user row");
  });
});

describe("RS-4 login and the mandatory password change", () => {
  it("temporary password logs in, is gated until changed, then old passwords fail", async () => {
    const t = await newTarget();
    assert.equal((await loginAs(t.username, ORIGINAL_PASSWORD)).status, 200, "original works before reset");
    const pw = await resetOk(t.id);

    assert.equal((await loginAs(t.username, ORIGINAL_PASSWORD)).status, 401, "previous password rejected");
    const login = await loginAs(t.username, pw);
    assert.equal(login.status, 200, login.body);
    const cookie = cookieFrom(login);

    const gated = await call("GET", "/api/employees", { cookie });
    assert.equal(gated.status, 403);
    assert.equal(gated.json.code, "PASSWORD_CHANGE_REQUIRED");

    const newPw = `Chosen-${randomBytes(6).toString("hex")}`;
    const change = await call("POST", "/api/auth/change-password", { cookie, body: { currentPassword: pw, newPassword: newPw, confirmPassword: newPw } });
    assert.equal(change.status, 200, change.body);
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: t.id } })).mustChangePassword, false);

    assert.equal((await loginAs(t.username, pw)).status, 401, "temporary password rejected after change");
    assert.equal((await loginAs(t.username, ORIGINAL_PASSWORD)).status, 401);
    const fresh = await loginAs(t.username, newPw);
    assert.equal(fresh.status, 200);
    assert.equal((await call("GET", "/api/employees", { cookie: cookieFrom(fresh) })).status, 200);
  });
});

describe("RS-5 session revocation when resetting another user", () => {
  it("every target session revoked; admin and other users unaffected", async () => {
    const t = await newTarget();
    const other = await newTarget();
    const c1 = await sessionCookie(t.id);
    const c2 = await sessionCookie(t.id);
    const otherCookie = await sessionCookie(other.id);
    assert.equal((await call("GET", "/api/auth/me", { cookie: c1 })).status, 200);
    assert.equal(await activeSessions(t.id), 2);

    await resetOk(t.id);

    assert.equal(await activeSessions(t.id), 0);
    assert.equal((await call("GET", "/api/auth/me", { cookie: c1 })).status, 401);
    assert.equal((await call("GET", "/api/auth/me", { cookie: c2 })).status, 401);
    // The administrator's session is still valid and still privileged.
    assert.equal((await call("GET", "/api/users", { cookie: actors.ADMIN.cookie })).status, 200);
    // An unrelated user's session is untouched.
    assert.equal((await call("GET", "/api/auth/me", { cookie: otherCookie })).status, 200);
  });
});

describe("RS-6 self-reset (existing behaviour preserved)", () => {
  it("an admin resetting themself gets a password and loses all their own sessions", async () => {
    const username = uniq();
    const emp = await newEmployee();
    const admin2 = await prisma.user.create({
      data: { username, email: `${username}@user.test`, passwordHash: originalHash, employeeId: emp },
      select: { id: true },
    });
    const adminRole = await prisma.role.findUniqueOrThrow({ where: { name: "ADMIN" } });
    await prisma.userRole.create({ data: { userId: admin2.id, roleId: adminRole.id } });
    const own = await sessionCookie(admin2.id);
    const second = await sessionCookie(admin2.id);

    const pw = await resetOk(admin2.id, own);
    assert.equal(await activeSessions(admin2.id), 0);
    assert.equal((await call("GET", "/api/auth/me", { cookie: own })).status, 401);
    assert.equal((await call("GET", "/api/auth/me", { cookie: second })).status, 401);
    assert.equal((await loginAs(username, pw)).status, 200);
    // The primary sentinel admin is untouched.
    assert.equal((await call("GET", "/api/users", { cookie: actors.ADMIN.cookie })).status, 200);
  });
});

describe("RS-7 revocation failure", () => {
  it("500 generic body; hash, flag and sessions unchanged; no audit; nothing leaked", async () => {
    const t = await newTarget();
    const c1 = await sessionCookie(t.id);
    const fn = `rpe_fail_revoke_${HEX}`;
    // Fails only the revocation of this test's target; other suites are unaffected.
    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF OLD."userId" = '${t.id}'::uuid AND NEW."revokedAt" IS NOT NULL THEN
          RAISE EXCEPTION 'simulated revocation failure';
        END IF;
        RETURN NEW;
      END $$;`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER ${fn} BEFORE UPDATE ON user_sessions FOR EACH ROW EXECUTE FUNCTION ${fn}()`);
    try {
      const before = captured.length;
      const r = await resetAs(actors.ADMIN.cookie, t.id);
      assert.equal(r.status, 500);
      assert.deepEqual(r.json, { success: false, message: "Internal server error" });

      const row = await prisma.user.findUniqueOrThrow({ where: { id: t.id } });
      assert.equal(row.passwordHash, originalHash, "password update rolled back");
      assert.equal(row.mustChangePassword, false, "flag rolled back");
      assert.equal(await activeSessions(t.id), 1, "session still active (nothing half-done)");
      assert.equal(await resetAuditCount(t.id), 0, "no RESET_PASSWORD audit");

      const logged = captured.slice(before).join("\n");
      assert.match(logged, /simulated revocation failure/);
      assert.ok(!logged.includes("$argon2") && !/defaultPassword|temporaryPassword/i.test(logged));
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${fn} ON user_sessions`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
    }
    // With the fault gone the original credentials still work, and a reset succeeds.
    assert.equal((await loginAs(t.username, ORIGINAL_PASSWORD)).status, 200);
    assert.equal((await call("GET", "/api/auth/me", { cookie: c1 })).status, 200);
    await resetOk(t.id);
    assert.equal(await activeSessions(t.id), 0);
  });
});

describe("RS-8 RESET_PASSWORD audit", () => {
  it("exactly one entry: actor, target, entityType, safe values only", async () => {
    const t = await newTarget();
    const pw = await resetOk(t.id);
    const rows = await prisma.auditLog.findMany({ where: { action: "RESET_PASSWORD", entityId: t.id } });
    assert.equal(rows.length, 1);
    const a = rows[0];
    assert.equal(a.userId, actors.ADMIN.id);
    assert.equal(a.entityType, "user");
    assert.deepEqual(a.newValues, { mustChangePassword: true });
    const hash = (await prisma.user.findUniqueOrThrow({ where: { id: t.id } })).passwordHash;
    const text = JSON.stringify(a);
    for (const secret of [pw, hash, "passwordHash", "$argon2", "defaultPassword", "temporaryPassword"]) {
      assert.ok(!text.includes(secret), secret);
    }
  });

  it("refused and failed attempts write no RESET_PASSWORD entry", async () => {
    const t = await newTarget();
    await resetAs(actors.IT_STAFF.cookie, t.id);
    await resetAs(actors.NONE.cookie, t.id);
    await resetAs(undefined, t.id);
    await resetAs(actors.ADMIN.cookie, t.id, "http://evil.example");
    assert.equal(await resetAuditCount(t.id), 0);
    const ghost = "00000000-0000-4000-8000-000000000000";
    await resetAs(actors.ADMIN.cookie, ghost);
    assert.equal(await resetAuditCount(ghost), 0);
  });
});

describe("RS-9 authorization", () => {
  it("IT_STAFF 403, role-less 403, unauthenticated 401, cross-origin 403; nothing changes", async () => {
    const t = await newTarget();
    const cases: Array<[string | undefined, string | null | undefined, number]> = [
      [actors.IT_STAFF.cookie, undefined, 403],
      [actors.NONE.cookie, undefined, 403],
      [undefined, undefined, 401],
      [actors.ADMIN.cookie, "http://evil.example", 403],
    ];
    for (const [cookie, origin, expected] of cases) {
      const r = await resetAs(cookie, t.id, origin);
      assert.equal(r.status, expected, r.body);
      assert.equal(r.json.data, undefined);
    }
    const row = await prisma.user.findUniqueOrThrow({ where: { id: t.id } });
    assert.equal(row.passwordHash, originalHash);
    assert.equal(row.mustChangePassword, false);
  });
});

describe("RS-10 existing error responses preserved", () => {
  it("invalid UUID 400, unknown user 404, user without employee 422 — no password", async () => {
    const bad = await resetAs(actors.ADMIN.cookie, "not-a-uuid");
    assert.equal(bad.status, 400);
    const unknown = await resetAs(actors.ADMIN.cookie, "00000000-0000-4000-8000-000000000000");
    assert.equal(unknown.status, 404);
    const username = uniq();
    const orphan = await prisma.user.create({
      data: { username, email: `${username}@user.test`, passwordHash: originalHash },
      select: { id: true },
    });
    const noEmp = await resetAs(actors.ADMIN.cookie, orphan.id);
    assert.equal(noEmp.status, 422);
    for (const r of [bad, unknown, noEmp]) {
      assert.equal(r.json.success, false);
      assert.ok(!("data" in r.json) && !r.body.includes("temporaryPassword") && !r.body.includes("defaultPassword"));
    }
    assert.equal((await prisma.user.findUniqueOrThrow({ where: { id: orphan.id } })).passwordHash, originalHash);
  });
});

// ===========================================================================
// Part B — employee eligibility at account creation
// ===========================================================================

const createAs = (body: unknown, cookie = actors.ADMIN.cookie) => call("POST", "/api/users", { cookie, body });
const createAuditCount = (username: string) =>
  prisma.auditLog.count({ where: { action: "CREATE_USER", newValues: { path: ["username"], equals: username } } });

describe("EL-1 ACTIVE employee", () => {
  it("201: account, IT_STAFF link and CREATE_USER audit", async () => {
    const employeeId = await newEmployee({ status: "ACTIVE", employeeNumber: `RPE-${HEX}-1` });
    const username = uniq();
    const r = await createAs({ username, email: `${username}@user.test`, employeeId, role: "IT_STAFF" });
    assert.equal(r.status, 201, r.body);
    issuedPasswords.push(r.json.data.temporaryPassword);
    assert.equal(r.json.data.user.role, "IT_STAFF");
    assert.equal(await prisma.userRole.count({ where: { user: { employeeId } } }), 1);
    assert.equal(await createAuditCount(username), 1);
  });
});

describe("EL-2 non-ACTIVE employees are refused", () => {
  for (const status of ["INACTIVE", "TRANSFERRED", "TERMINATED"] as const) {
    it(`${status}: 422 EMPLOYEE_NOT_ACTIVE; no user, role link, audit or password; status unchanged`, async () => {
      const employeeId = await newEmployee({ status });
      const username = uniq();
      const r = await createAs({ username, email: `${username}@user.test`, employeeId, role: "IT_STAFF" });
      assert.equal(r.status, 422, r.body);
      assert.equal(r.json.success, false);
      assert.equal(r.json.code, "EMPLOYEE_NOT_ACTIVE");
      assert.match(r.json.message, /not eligible for a user account/);
      assert.match(r.json.message, new RegExp(`current status: ${status}`));
      assert.deepEqual(r.json.errors, { employeeId: [r.json.message] });
      assert.ok(!("data" in r.json) && !r.body.includes("temporaryPassword") && !r.body.includes("$argon2"));
      assert.equal(await prisma.user.count({ where: { OR: [{ username }, { employeeId }] } }), 0);
      assert.equal(await prisma.userRole.count({ where: { user: { employeeId } } }), 0);
      assert.equal(await createAuditCount(username), 0);
      assert.equal((await prisma.employee.findUniqueOrThrow({ where: { id: employeeId } })).status, status);
    });
  }

  it("the employee becomes eligible again once an administrator sets them ACTIVE", async () => {
    const employeeId = await newEmployee({ status: "INACTIVE" });
    const username = uniq();
    const body = { username, email: `${username}@user.test`, employeeId, role: "IT_STAFF" };
    assert.equal((await createAs(body)).status, 422);
    await prisma.employee.update({ where: { id: employeeId }, data: { status: "ACTIVE" } });
    const r = await createAs(body);
    assert.equal(r.status, 201, r.body);
    issuedPasswords.push(r.json.data.temporaryPassword);
  });
});

describe("EL-3 ACTIVE employee with no official Employee Number (e.g. NSS)", () => {
  it("201", async () => {
    const employeeId = await newEmployee({ status: "ACTIVE", employeeNumber: null });
    assert.equal((await prisma.employee.findUniqueOrThrow({ where: { id: employeeId } })).employeeNumber, null);
    const username = uniq();
    const r = await createAs({ username, email: `${username}@user.test`, employeeId, role: "IT_STAFF" });
    assert.equal(r.status, 201, r.body);
    issuedPasswords.push(r.json.data.temporaryPassword);
    assert.equal(r.json.data.user.employeeId, employeeId);
  });
});

describe("EL-4 existing accounts are not blocked by a later status change", () => {
  it("account created while ACTIVE still logs in after the employee is TERMINATED", async () => {
    const employeeId = await newEmployee({ status: "ACTIVE" });
    const username = uniq();
    const r = await createAs({ username, email: `${username}@user.test`, employeeId, role: "IT_STAFF" });
    assert.equal(r.status, 201, r.body);
    const pw = r.json.data.temporaryPassword as string;
    issuedPasswords.push(pw);
    await prisma.employee.update({ where: { id: employeeId }, data: { status: "TERMINATED" } });
    assert.equal((await loginAs(username, pw)).status, 200);
    const u = await prisma.user.findUniqueOrThrow({ where: { username } });
    assert.equal(u.isActive, true, "account not deactivated automatically");
  });
});

describe("EL-5 unknown employee", () => {
  it("still 404 EMPLOYEE_NOT_FOUND", async () => {
    const username = uniq();
    const r = await createAs({ username, email: `${username}@user.test`, employeeId: "00000000-0000-4000-8000-000000000000", role: "IT_STAFF" });
    assert.equal(r.status, 404);
    assert.equal(await createAuditCount(username), 0);
  });
});

// ===========================================================================
// Final sweep
// ===========================================================================

describe("Z every issued password appeared in exactly one response and in no log", () => {
  it("sweep", async () => {
    // Exercise the read endpoints once more so they are part of the sweep.
    await call("GET", "/api/users?pageSize=100", { cookie: actors.ADMIN.cookie });
    const targets = await prisma.user.findMany({ where: { username: { startsWith: P } }, select: { id: true } });
    for (const t of targets.slice(0, 10)) await call("GET", `/api/users/${t.id}`, { cookie: actors.ADMIN.cookie });

    assert.ok(issuedPasswords.length >= 10);
    const logs = captured.join("\n");
    for (const pw of issuedPasswords) {
      assert.equal(seenBodies.filter((b) => b.includes(pw)).length, 1, "password seen in more than one response");
      assert.ok(!logs.includes(pw), "password found in logs");
    }
    const audits = await prisma.auditLog.findMany({
      where: { action: { in: ["RESET_PASSWORD", "CREATE_USER"] }, entityId: { in: targets.map((t) => t.id) } },
    });
    const auditText = JSON.stringify(audits);
    for (const pw of issuedPasswords) assert.ok(!auditText.includes(pw));
    assert.ok(!auditText.includes("$argon2"));
  });
});
