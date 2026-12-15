/**
 * Frontend-readiness fixes (final backend milestone, 2026-12-15).
 *
 *   FR-1 Malformed / oversized JSON bodies → 400 / 413 with a stable code, not
 *        500; not logged as server faults; parser details never echoed.
 *   FR-2 Real server errors still → 500 generic body and are logged.
 *   FR-3 CORS: credentialed, exact origin, and Content-Disposition /
 *        Retry-After exposed so the frontend can read download filenames.
 *   FR-4 X-Powered-By is not sent.
 *   FR-5 GET /api/auth/me returns roles and effective permissions
 *        (ADMIN = all, IT_STAFF = operational, role-less = none), also while
 *        a password change is pending.
 *   FR-6 Build/start scripts agree: `npm start` runs the file `npm run build`
 *        emits, and the production build excludes the tests.
 *
 * Sentinel actors use the prefix "fr_<hex>" and are removed in `after`.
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
import { ADMIN_ONLY_PERMISSIONS as ADMIN_ONLY_DEFS, OPERATIONAL_PERMISSIONS as OPERATIONAL_DEFS } from "../config/rbacDefinitions.js";

const ADMIN_ONLY_PERMISSIONS = ADMIN_ONLY_DEFS.map((p) => p.name);
const OPERATIONAL_PERMISSIONS = OPERATIONAL_DEFS.map((p) => p.name);

const HEX = randomBytes(4).toString("hex");
const P = `fr_${HEX}`;
const ORIGIN = env.FRONTEND_ORIGIN ?? "http://localhost:5173";

let server: http.Server;
let port = 0;
const actors: Record<"ADMIN" | "IT_STAFF" | "NONE" | "PENDING", { id: string; cookie: string }> = {} as never;
const captured: string[] = [];
const origError = console.error;

before(async () => {
  console.error = (...args: unknown[]) => { captured.push(args.map(String).join(" ")); };
  for (const kind of ["ADMIN", "IT_STAFF", "NONE", "PENDING"] as const) {
    const u = await prisma.user.create({
      data: {
        username: `${P}_${kind}`, email: `${P}_${kind}@test.local`, passwordHash: "unusable",
        mustChangePassword: kind === "PENDING",
      },
      select: { id: true },
    });
    const roleName = kind === "ADMIN" ? "ADMIN" : kind === "IT_STAFF" || kind === "PENDING" ? "IT_STAFF" : null;
    if (roleName) {
      const r = await prisma.role.findUniqueOrThrow({ where: { name: roleName } });
      await prisma.userRole.create({ data: { userId: u.id, roleId: r.id } });
    }
    actors[kind] = { id: u.id, cookie: `${env.SESSION_COOKIE_NAME}=${(await createSession(u.id)).token}` };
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
  const ids = Object.values(actors).map((a) => a.id);
  await prisma.userSession.deleteMany({ where: { userId: { in: ids } } });
  await prisma.userRole.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
});

interface Res { status: number; body: string; json: Record<string, any>; headers: http.IncomingHttpHeaders }

function raw(method: string, path: string, opts: { body?: string | Buffer; headers?: Record<string, string> } = {}): Promise<Res> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.body !== undefined) headers["Content-Length"] = String(Buffer.byteLength(opts.body));
  return new Promise((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path, method, headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const body = Buffer.concat(chunks).toString("utf8");
        let json: Record<string, any> = {};
        try { json = JSON.parse(body); } catch { /* non-JSON */ }
        resolve({ status: res.statusCode ?? 0, body, json, headers: res.headers });
      });
    });
    req.on("error", reject);
    if (opts.body !== undefined) req.write(opts.body);
    req.end();
  });
}

const jsonPost = (path: string, body: string, extra: Record<string, string> = {}) =>
  raw("POST", path, { body, headers: { "Content-Type": "application/json", Origin: ORIGIN, ...extra } });

// ---------------------------------------------------------------------------

describe("FR-1 request-body errors are client errors", () => {
  it("malformed JSON → 400 INVALID_JSON, nothing echoed, nothing logged", async () => {
    const before = captured.length;
    for (const [path, cookie] of [["/api/auth/login", undefined], ["/api/departments", actors.ADMIN.cookie]] as const) {
      const r = await jsonPost(path, `{"name": SECRET_${HEX}`, cookie ? { Cookie: cookie } : {});
      assert.equal(r.status, 400, r.body);
      assert.deepEqual(r.json, { success: false, code: "INVALID_JSON", message: "Request body is not valid JSON." });
      assert.ok(!r.body.includes(`SECRET_${HEX}`) && !r.body.includes("Unexpected"));
    }
    assert.equal(captured.length, before, "client errors must not be logged as server faults");
  });

  it("body over the JSON limit → 413 PAYLOAD_TOO_LARGE", async () => {
    const r = await jsonPost("/api/auth/login", JSON.stringify({ identifier: "x".repeat(200_000), password: "y" }));
    assert.equal(r.status, 413);
    assert.equal(r.json.code, "PAYLOAD_TOO_LARGE");
    assert.equal(r.json.success, false);
  });

  it("unsupported charset → 415", async () => {
    const r = raw("POST", "/api/auth/login", {
      body: "{}", headers: { "Content-Type": "application/json; charset=klingon", Origin: ORIGIN },
    });
    const res = await r;
    assert.equal(res.status, 415);
    assert.equal(res.json.code, "UNSUPPORTED_ENCODING");
  });

  it("malformed JSON from a foreign origin is rejected (400 or 403) and changes nothing", async () => {
    // express.json runs before validateOrigin, so a parse error is reported
    // first; but no state change can happen either way. Record the behaviour.
    const r = await jsonPost("/api/auth/login", "{bad", { Origin: "http://evil.example" });
    assert.ok(r.status === 400 || r.status === 403, String(r.status));
    assert.equal(r.json.success, false);
  });

  it("valid JSON still works (login validation 400 is the controller's, with field errors)", async () => {
    const r = await jsonPost("/api/auth/login", JSON.stringify({}));
    assert.equal(r.status, 400);
    assert.equal(r.json.message, "Validation failed");
    assert.ok(r.json.errors.identifier);
  });
});

describe("FR-2 genuine server errors are unchanged", () => {
  it("a thrown error → 500 generic body and is logged", async () => {
    const fn = `fr_fail_${HEX}`;
    await prisma.$executeRawUnsafe(`
      CREATE OR REPLACE FUNCTION ${fn}() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.name = '${P}_boom' THEN RAISE EXCEPTION 'simulated server fault'; END IF;
        RETURN NEW;
      END $$;`);
    await prisma.$executeRawUnsafe(`CREATE TRIGGER ${fn} BEFORE INSERT ON departments FOR EACH ROW EXECUTE FUNCTION ${fn}()`);
    try {
      const before = captured.length;
      const r = await jsonPost("/api/departments", JSON.stringify({ name: `${P}_boom`, code: `FR${HEX}` }), { Cookie: actors.ADMIN.cookie });
      assert.equal(r.status, 500, r.body);
      assert.deepEqual(r.json, { success: false, message: "Internal server error" });
      assert.match(captured.slice(before).join("\n"), /simulated server fault/);
    } finally {
      await prisma.$executeRawUnsafe(`DROP TRIGGER IF EXISTS ${fn} ON departments`);
      await prisma.$executeRawUnsafe(`DROP FUNCTION IF EXISTS ${fn}()`);
      await prisma.department.deleteMany({ where: { name: `${P}_boom` } });
    }
  });
});

describe("FR-3 CORS for a separate frontend origin", () => {
  it("preflight allows the configured origin with credentials", async () => {
    const r = await raw("OPTIONS", "/api/assets", {
      headers: { Origin: ORIGIN, "Access-Control-Request-Method": "PATCH", "Access-Control-Request-Headers": "content-type" },
    });
    assert.equal(r.status, 204);
    assert.equal(r.headers["access-control-allow-origin"], ORIGIN);
    assert.equal(r.headers["access-control-allow-credentials"], "true");
    assert.match(String(r.headers["access-control-allow-methods"]), /PATCH/);
  });

  it("actual responses expose Content-Disposition and Retry-After", async () => {
    const r = await raw("GET", "/api/imports/template/departments", { headers: { Origin: ORIGIN, Cookie: actors.ADMIN.cookie } });
    assert.equal(r.status, 200);
    assert.match(String(r.headers["content-disposition"]), /attachment; filename=/);
    const exposed = String(r.headers["access-control-expose-headers"]).toLowerCase();
    assert.ok(exposed.includes("content-disposition") && exposed.includes("retry-after"), exposed);
  });

  it("a foreign origin gets no CORS grant", async () => {
    const r = await raw("GET", "/api/health", { headers: { Origin: "http://evil.example" } });
    assert.notEqual(r.headers["access-control-allow-origin"], "http://evil.example");
  });
});

describe("FR-4 X-Powered-By", () => {
  it("is not sent", async () => {
    const r = await raw("GET", "/api/health");
    assert.equal(r.headers["x-powered-by"], undefined);
  });
});

describe("FR-5 /api/auth/me exposes roles and permissions", () => {
  const me = (cookie: string) => raw("GET", "/api/auth/me", { headers: { Cookie: cookie } });

  it("ADMIN: role ADMIN, every permission", async () => {
    const r = await me(actors.ADMIN.cookie);
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.data.roles, ["ADMIN"]);
    assert.deepEqual(r.json.data.permissions, [...ADMIN_ONLY_PERMISSIONS, ...OPERATIONAL_PERMISSIONS].sort());
    assert.equal(r.json.data.user.id, actors.ADMIN.id);
  });

  it("IT_STAFF: exactly the operational permissions, no account management", async () => {
    const r = await me(actors.IT_STAFF.cookie);
    assert.deepEqual(r.json.data.roles, ["IT_STAFF"]);
    assert.deepEqual(r.json.data.permissions, [...OPERATIONAL_PERMISSIONS].sort());
    for (const p of ADMIN_ONLY_PERMISSIONS) assert.ok(!r.json.data.permissions.includes(p), p);
  });

  it("role-less: empty lists", async () => {
    const r = await me(actors.NONE.cookie);
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.data.roles, []);
    assert.deepEqual(r.json.data.permissions, []);
  });

  it("pending password change: /me still answers, with mustChangePassword true", async () => {
    const r = await me(actors.PENDING.cookie);
    assert.equal(r.status, 200);
    assert.equal(r.json.data.user.mustChangePassword, true);
    assert.deepEqual(r.json.data.roles, ["IT_STAFF"]);
  });

  it("no secrets in the payload; unauthenticated is 401", async () => {
    const r = await me(actors.ADMIN.cookie);
    assert.ok(!r.body.includes("passwordHash") && !r.body.includes("$argon2") && !r.body.includes("tokenHash"));
    assert.equal((await raw("GET", "/api/auth/me")).status, 401);
  });

  it("permissions shown match what requirePermission enforces", async () => {
    const r = await me(actors.IT_STAFF.cookie);
    assert.ok(r.json.data.permissions.includes("employees.view"));
    assert.equal((await raw("GET", "/api/employees", { headers: { Cookie: actors.IT_STAFF.cookie } })).status, 200);
    assert.ok(!r.json.data.permissions.includes("users.view"));
    assert.equal((await raw("GET", "/api/users", { headers: { Cookie: actors.IT_STAFF.cookie } })).status, 403);
  });
});

describe("FR-6 build and start scripts agree", () => {
  const root = fileURLToPath(new URL("../../", import.meta.url));
  const pkg = JSON.parse(readFileSync(`${root}package.json`, "utf8"));
  // tsconfig files may contain comments; strip line comments before parsing.
  const readJsonc = (f: string) => JSON.parse(readFileSync(`${root}${f}`, "utf8").replace(/^\s*\/\/.*$/gm, ""));
  const build = readJsonc("tsconfig.build.json");
  const base = readJsonc("tsconfig.json");

  it("npm run build uses tsconfig.build.json, which excludes the tests", () => {
    assert.equal(pkg.scripts.build, "tsc -p tsconfig.build.json");
    assert.equal(build.extends, "./tsconfig.json");
    assert.ok(build.exclude.includes("src/__tests__"));
  });

  it("npm start runs <outDir>/<rootDir-relative>/src/server.js", () => {
    assert.equal(build.compilerOptions.rootDir, ".");
    assert.equal(pkg.scripts.start, `node ${base.compilerOptions.outDir}/src/server.js`);
  });
});
