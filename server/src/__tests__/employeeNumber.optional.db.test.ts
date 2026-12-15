/**
 * Optional Employee Number — tests
 *
 * Project decision: Employee Number is optional throughout the system.
 *
 * Covers:
 *   EN-1  Database: nullable column, many NULLs allowed, non-null unique,
 *         blank strings rejected by CHECK, existing constraint names intact
 *   EN-2  normalizeEmployeeNumber / formatEmployeeLabel units
 *   EN-3  Employee creation (service): omitted / blank / null → NULL; trimmed;
 *         duplicate non-null rejected
 *   EN-4  Employee update (service): set, change, clear, unchanged when
 *         omitted; audit old/new values; duplicate rejected
 *   EN-5  Employee HTTP handlers: Zod validation and 409 mapping
 *   EN-6  Assets can be assigned to an employee without a number; lifecycle
 *         text never shows "(null)"
 *   EN-7  Excel import of employees: optional column, blank → NULL, old and
 *         new template headers, duplicates (batch and database)
 *   EN-8  Department import manager matching: blank never matches, numbers
 *         resolve to exactly the right employee, unknown is an error
 *   EN-9  Template header
 */

import "dotenv/config";
import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import type { Request, Response } from "express";

import prisma from "../config/database.js";
import {
  createEmployee,
  updateEmployee,
  normalizeEmployeeNumber,
} from "../services/employeeService.js";
import { createEmployeeHandler, updateEmployeeHandler } from "../controllers/employeeController.js";
import { assignAsset } from "../services/assignmentService.js";
import { getAssetLifecycle } from "../services/reportingService.js";
import { formatEmployeeLabel } from "../utils/employeeLabel.js";
import { buildXlsxBuffer } from "../utils/xlsxBuilder.js";
import { parseXlsx } from "../utils/xlsxParser.js";
import { validateBatch, type ValidationPreview } from "../services/importValidationService.js";
import { executeBatch } from "../services/importExecutionService.js";
import { getTemplateSpec } from "../services/importTemplateService.js";
import type { RowDetail } from "../services/importBatchService.js";

// ---------------------------------------------------------------------------
// Sentinels and cleanup tracking
// ---------------------------------------------------------------------------

const TAG = `en${randomBytes(4).toString("hex")}`;
let seq = 0;
const n = () => ++seq;

const num = (label: string) => `${TAG}-${label}`;              // employee numbers
const mail = (label: string) => `${TAG}-${label}@example.test`; // emails (lowercase)

const batchIds: string[] = [];
const extraDepartmentIds: string[] = [];
let actorUserId = "";

function isUnique(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: string }).code === "P2002";
}

async function rawInsertEmployee(employeeNumber: string | null, label: string) {
  return prisma.employee.create({
    data: { employeeNumber, firstName: "Raw", lastName: label, email: mail(`raw-${label}`) },
    select: { id: true },
  });
}

before(async () => {
  const u = await prisma.user.create({
    data: {
      username: `${TAG}_actor`,
      email: mail("actor"),
      passwordHash: "not-a-real-hash",
    },
    select: { id: true },
  });
  actorUserId = u.id;
});

after(async () => {
  const emps = await prisma.employee.findMany({
    where: { email: { startsWith: TAG } },
    select: { id: true },
  });
  const empIds = emps.map((e) => e.id);
  const assets = await prisma.asset.findMany({ where: { name: { startsWith: TAG } }, select: { id: true } });
  const assetIds = assets.map((a) => a.id);
  const depts = await prisma.department.findMany({
    where: { OR: [{ code: { startsWith: TAG.toUpperCase() } }, { id: { in: extraDepartmentIds } }] },
    select: { id: true },
  });
  const deptIds = depts.map((d) => d.id);

  await prisma.auditLog.deleteMany({
    where: { entityId: { in: [...empIds, ...assetIds, ...deptIds] } },
  });
  await prisma.auditLog.deleteMany({ where: { userId: actorUserId } });
  await prisma.assetAssignment.deleteMany({ where: { assetId: { in: assetIds } } });
  await prisma.asset.deleteMany({ where: { id: { in: assetIds } } });
  await prisma.assetCategory.deleteMany({ where: { name: { startsWith: TAG } } });
  await prisma.department.deleteMany({ where: { id: { in: deptIds } } });
  await prisma.importBatch.deleteMany({ where: { id: { in: batchIds } } }); // rows cascade
  await prisma.employee.deleteMany({ where: { id: { in: empIds } } });
  await prisma.user.deleteMany({ where: { id: actorUserId } });
  await prisma.$disconnect();
});

// ---------------------------------------------------------------------------
// EN-1 Database
// ---------------------------------------------------------------------------

describe("EN-1 database constraints", () => {
  it("employees.employeeNumber is nullable", async () => {
    const rows = await prisma.$queryRaw<Array<{ is_nullable: string }>>`
      SELECT is_nullable FROM information_schema.columns
      WHERE table_name = 'employees' AND column_name = 'employeeNumber'`;
    assert.equal(rows[0]!.is_nullable, "YES");
  });

  it("keeps the unique index and adds the not-blank CHECK", async () => {
    const idx = await prisma.$queryRaw<Array<{ indexname: string }>>`
      SELECT indexname FROM pg_indexes
      WHERE tablename = 'employees' AND indexname = 'employees_employeeNumber_key'`;
    assert.equal(idx.length, 1);
    const chk = await prisma.$queryRaw<Array<{ conname: string }>>`
      SELECT conname FROM pg_constraint WHERE conname = 'employees_employeeNumber_not_blank'`;
    assert.equal(chk.length, 1);
  });

  it("allows many employees with a NULL number", async () => {
    for (let i = 0; i < 3; i++) await rawInsertEmployee(null, `null${n()}`);
    const count = await prisma.employee.count({
      where: { email: { startsWith: `${TAG}-raw-null` }, employeeNumber: null },
    });
    assert.ok(count >= 3);
  });

  it("rejects a duplicate non-null number", async () => {
    await rawInsertEmployee(num("DUPDB"), `dupdb${n()}`);
    await assert.rejects(rawInsertEmployee(num("DUPDB"), `dupdb${n()}`), (e) => isUnique(e));
  });

  it("rejects an empty or whitespace-only number at the database level", async () => {
    for (const blank of ["", "   ", "\t", " \t\n "]) {
      await assert.rejects(
        rawInsertEmployee(blank, `blank${n()}`),
        (e: unknown) => /employees_employeeNumber_not_blank|check constraint/i.test(String((e as Error).message) + JSON.stringify(e)),
        `blank ${JSON.stringify(blank)} must be rejected`
      );
    }
  });
});

// ---------------------------------------------------------------------------
// EN-2 Units
// ---------------------------------------------------------------------------

describe("EN-2 helpers", () => {
  it("normalizeEmployeeNumber trims and maps blank/null/undefined to null", () => {
    assert.equal(normalizeEmployeeNumber(undefined), null);
    assert.equal(normalizeEmployeeNumber(null), null);
    assert.equal(normalizeEmployeeNumber(""), null);
    assert.equal(normalizeEmployeeNumber("   "), null);
    assert.equal(normalizeEmployeeNumber("  EMP-1 "), "EMP-1");
  });

  it("formatEmployeeLabel omits the brackets when there is no number", () => {
    assert.equal(formatEmployeeLabel("Ama", "Owusu", null), "Ama Owusu");
    assert.equal(formatEmployeeLabel("Ama", "Owusu", undefined), "Ama Owusu");
    assert.equal(formatEmployeeLabel("Ama", "Owusu", "EMP-7"), "Ama Owusu (EMP-7)");
  });
});

// ---------------------------------------------------------------------------
// EN-3 Creation (service)
// ---------------------------------------------------------------------------

describe("EN-3 employee creation", () => {
  const base = (label: string) => ({ firstName: "Nss", lastName: label, email: mail(`c-${label}`) });

  for (const [label, value] of [
    ["omitted", undefined],
    ["null", null],
    ["empty", ""],
    ["whitespace", "   "],
  ] as const) {
    it(`stores NULL when the number is ${label}`, async () => {
      const input = { ...base(`${label}${n()}`), ...(value === undefined ? {} : { employeeNumber: value }) };
      const emp = await createEmployee(input, actorUserId);
      assert.equal(emp.employeeNumber, null);
      const audit = await prisma.auditLog.findFirstOrThrow({
        where: { action: "CREATE_EMPLOYEE", entityId: emp.id },
      });
      assert.equal((audit.newValues as Record<string, unknown>).employeeNumber, null);
    });
  }

  it("two employees without numbers can coexist", async () => {
    const a = await createEmployee(base(`two-a${n()}`), actorUserId);
    const b = await createEmployee(base(`two-b${n()}`), actorUserId);
    assert.equal(a.employeeNumber, null);
    assert.equal(b.employeeNumber, null);
    assert.notEqual(a.id, b.id);
  });

  it("trims and stores a supplied number", async () => {
    const emp = await createEmployee({ ...base(`trim${n()}`), employeeNumber: `  ${num("TRIM")}  ` }, actorUserId);
    assert.equal(emp.employeeNumber, num("TRIM"));
  });

  it("rejects a duplicate supplied number", async () => {
    await createEmployee({ ...base(`dup-a${n()}`), employeeNumber: num("DUPSVC") }, actorUserId);
    await assert.rejects(
      createEmployee({ ...base(`dup-b${n()}`), employeeNumber: num("DUPSVC") }, actorUserId),
      (e) => isUnique(e)
    );
  });

  it("does not generate a placeholder number", async () => {
    const emp = await createEmployee(base(`noplace${n()}`), actorUserId);
    const row = await prisma.employee.findUniqueOrThrow({ where: { id: emp.id } });
    assert.equal(row.employeeNumber, null);
  });
});

// ---------------------------------------------------------------------------
// EN-4 Update (service)
// ---------------------------------------------------------------------------

describe("EN-4 employee update", () => {
  it("sets a number on an employee that had none, and audits old/new", async () => {
    const emp = await createEmployee({ firstName: "Up", lastName: `set${n()}`, email: mail(`u-set${seq}`) }, actorUserId);
    const updated = await updateEmployee(emp.id, { employeeNumber: num("SETLATER") }, actorUserId);
    assert.equal(updated.employeeNumber, num("SETLATER"));
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "UPDATE_EMPLOYEE", entityId: emp.id },
      orderBy: { createdAt: "desc" },
    });
    assert.equal((audit.oldValues as Record<string, unknown>).employeeNumber, null);
    assert.equal((audit.newValues as Record<string, unknown>).employeeNumber, num("SETLATER"));
  });

  it("clears a number with null or blank", async () => {
    for (const clear of [null, "", "  "]) {
      const label = `clr${n()}`;
      const emp = await createEmployee(
        { firstName: "Up", lastName: label, email: mail(`u-${label}`), employeeNumber: num(label.toUpperCase()) },
        actorUserId
      );
      const updated = await updateEmployee(emp.id, { employeeNumber: clear }, actorUserId);
      assert.equal(updated.employeeNumber, null, `clear with ${JSON.stringify(clear)}`);
    }
  });

  it("leaves the number unchanged when omitted and does not audit it", async () => {
    const emp = await createEmployee(
      { firstName: "Up", lastName: `keep${n()}`, email: mail(`u-keep${seq}`), employeeNumber: num("KEEP") },
      actorUserId
    );
    const updated = await updateEmployee(emp.id, { jobTitle: "Technician" }, actorUserId);
    assert.equal(updated.employeeNumber, num("KEEP"));
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: "UPDATE_EMPLOYEE", entityId: emp.id },
    });
    assert.ok(!("employeeNumber" in (audit.oldValues as Record<string, unknown>)));
    assert.ok(!("employeeNumber" in (audit.newValues as Record<string, unknown>)));
  });

  it("rejects changing to a number another employee holds", async () => {
    await createEmployee({ firstName: "Up", lastName: `held${n()}`, email: mail(`u-held${seq}`), employeeNumber: num("HELD") }, actorUserId);
    const other = await createEmployee({ firstName: "Up", lastName: `other${n()}`, email: mail(`u-other${seq}`) }, actorUserId);
    await assert.rejects(updateEmployee(other.id, { employeeNumber: num("HELD") }, actorUserId), (e) => isUnique(e));
    const after = await prisma.employee.findUniqueOrThrow({ where: { id: other.id } });
    assert.equal(after.employeeNumber, null);
  });
});

// ---------------------------------------------------------------------------
// EN-5 HTTP handlers (Zod + error mapping)
// ---------------------------------------------------------------------------

function mockRes() {
  const res = { statusCode: 0, body: undefined as unknown };
  const r = {
    status(code: number) { res.statusCode = code; return r; },
    json(body: unknown) { res.body = body; return r; },
  };
  return { res, r: r as unknown as Response };
}

function mockReq(body: unknown, params: Record<string, string> = {}): Request {
  return { body, params, query: {}, user: { id: actorUserId } } as unknown as Request;
}

describe("EN-5 employee HTTP handlers", () => {
  it("POST without employeeNumber → 201 with null", async () => {
    const { res, r } = mockRes();
    await createEmployeeHandler(mockReq({ firstName: "Http", lastName: `none${n()}`, email: mail(`h-none${seq}`) }), r);
    assert.equal(res.statusCode, 201, JSON.stringify(res.body));
    assert.equal((res.body as { data: { employee: { employeeNumber: unknown } } }).data.employee.employeeNumber, null);
  });

  it("POST with empty / null employeeNumber → 201 with null", async () => {
    for (const v of ["", null, "   "]) {
      const { res, r } = mockRes();
      await createEmployeeHandler(
        mockReq({ firstName: "Http", lastName: `empty${n()}`, email: mail(`h-empty${seq}`), employeeNumber: v }),
        r
      );
      assert.equal(res.statusCode, 201, JSON.stringify(res.body));
      assert.equal((res.body as { data: { employee: { employeeNumber: unknown } } }).data.employee.employeeNumber, null);
    }
  });

  it("POST with a 51-character number → 400", async () => {
    const { res, r } = mockRes();
    await createEmployeeHandler(
      mockReq({ firstName: "Http", lastName: `long${n()}`, email: mail(`h-long${seq}`), employeeNumber: "x".repeat(51) }),
      r
    );
    assert.equal(res.statusCode, 400);
  });

  it("POST with a non-string number → 400", async () => {
    const { res, r } = mockRes();
    await createEmployeeHandler(
      mockReq({ firstName: "Http", lastName: `nonstr${n()}`, email: mail(`h-nonstr${seq}`), employeeNumber: 12345 }),
      r
    );
    assert.equal(res.statusCode, 400);
  });

  it("POST with a duplicate number → 409", async () => {
    const { r: r1 } = mockRes();
    await createEmployeeHandler(
      mockReq({ firstName: "Http", lastName: `d1${n()}`, email: mail(`h-d1${seq}`), employeeNumber: num("HTTPDUP") }),
      r1
    );
    const { res, r } = mockRes();
    await createEmployeeHandler(
      mockReq({ firstName: "Http", lastName: `d2${n()}`, email: mail(`h-d2${seq}`), employeeNumber: num("HTTPDUP") }),
      r
    );
    assert.equal(res.statusCode, 409);
  });

  it("PATCH can set and then clear the number", async () => {
    const emp = await createEmployee({ firstName: "Http", lastName: `patch${n()}`, email: mail(`h-patch${seq}`) }, actorUserId);
    const set = mockRes();
    await updateEmployeeHandler(mockReq({ employeeNumber: num("PATCHED") }, { employeeId: emp.id }), set.r);
    assert.equal(set.res.statusCode, 200, JSON.stringify(set.res.body));
    assert.equal((set.res.body as { data: { employee: { employeeNumber: unknown } } }).data.employee.employeeNumber, num("PATCHED"));

    const clear = mockRes();
    await updateEmployeeHandler(mockReq({ employeeNumber: null }, { employeeId: emp.id }), clear.r);
    assert.equal(clear.res.statusCode, 200);
    assert.equal((clear.res.body as { data: { employee: { employeeNumber: unknown } } }).data.employee.employeeNumber, null);
  });

  it("PATCH to a duplicate number → 409", async () => {
    await createEmployee({ firstName: "Http", lastName: `pd${n()}`, email: mail(`h-pd${seq}`), employeeNumber: num("PATCHDUP") }, actorUserId);
    const emp = await createEmployee({ firstName: "Http", lastName: `pd${n()}`, email: mail(`h-pd${seq}`) }, actorUserId);
    const { res, r } = mockRes();
    await updateEmployeeHandler(mockReq({ employeeNumber: num("PATCHDUP") }, { employeeId: emp.id }), r);
    assert.equal(res.statusCode, 409);
  });
});

// ---------------------------------------------------------------------------
// EN-6 Asset assignment
// ---------------------------------------------------------------------------

describe("EN-6 asset assignment to an employee without a number", () => {
  it("assigns by internal id and the lifecycle never shows (null)", async () => {
    const cat = await prisma.assetCategory.create({
      data: { name: `${TAG} cat`, isSerialized: false },
      select: { id: true },
    });
    const asset = await prisma.asset.create({
      data: { assetTag: `${TAG}-A1`, name: `${TAG} laptop`, categoryId: cat.id },
      select: { id: true },
    });
    const emp = await createEmployee({ firstName: "Nss", lastName: "Assignee", email: mail(`assign${n()}`) }, actorUserId);
    assert.equal(emp.employeeNumber, null);

    await assignAsset({ assetId: asset.id, employeeId: emp.id }, actorUserId);

    const a = await prisma.asset.findUniqueOrThrow({ where: { id: asset.id } });
    assert.equal(a.currentAssigneeId, emp.id);
    assert.equal(a.status, "ASSIGNED");

    const life = await getAssetLifecycle({ assetId: asset.id });
    assert.ok(life);
    const assigned = life.events.find((e) => e.eventType === "ASSIGNED");
    assert.ok(assigned, "ASSIGNED event present");
    assert.equal(assigned.description, "Asset assigned to Nss Assignee");
    assert.ok(!JSON.stringify(life.events).includes("(null)"));
  });
});

// ---------------------------------------------------------------------------
// Import helpers
// ---------------------------------------------------------------------------

async function runImport(
  category: string,
  headers: string[],
  dataRows: string[][]
): Promise<{ batchId: string; preview: ValidationPreview; rows: RowDetail[] }> {
  const buffer = buildXlsxBuffer({
    sheetName: "Import",
    columns: headers.map((h) => ({ header: h, width: 20 })),
    exampleRows: dataRows,
  });
  const parsed = parseXlsx(buffer);
  const batch = await prisma.importBatch.create({
    data: {
      fileName: `${TAG}.xlsx`,
      entityType: category,
      totalRows: parsed.rowCount,
      status: "PENDING",
      rows: {
        create: parsed.rows.map((row, i) => ({
          rowNumber: i + 2,
          rawData: row as object,
          status: "PENDING",
        })),
      },
    },
    select: { id: true },
  });
  batchIds.push(batch.id);
  const rows = (await prisma.importRow.findMany({
    where: { batchId: batch.id },
    orderBy: { rowNumber: "asc" },
  })) as unknown as RowDetail[];
  const preview = await validateBatch(batch.id, category, `${TAG}.xlsx`, rows);
  return { batchId: batch.id, preview, rows };
}

function issueCodes(preview: ValidationPreview, rowIdx: number): string[] {
  return preview.rows[rowIdx]!.issues.map((i) => i.code);
}

const EMP_HEADERS = ["Employee Number", "First Name *", "Last Name *", "Email *"];

// ---------------------------------------------------------------------------
// EN-7 Employee import
// ---------------------------------------------------------------------------

describe("EN-7 employee import", () => {
  it("blank numbers are valid and create employees with NULL; supplied numbers are kept", async () => {
    const { batchId, preview } = await runImport("employees", EMP_HEADERS, [
      ["",              "Imp", "Blank1", mail(`imp-b1-${n()}`)],
      ["   ",           "Imp", "Blank2", mail(`imp-b2-${n()}`)],
      [num("IMPNUM"),   "Imp", "Numbered", mail(`imp-n-${n()}`)],
    ]);
    assert.equal(preview.canProceed, true, JSON.stringify(preview.rows.map((r) => r.issues)));
    for (let i = 0; i < 3; i++) assert.deepEqual(issueCodes(preview, i), []);

    const outcome = await executeBatch(batchId, null);
    assert.equal(outcome.status, "COMPLETED");

    const created = await prisma.employee.findMany({
      where: { email: { startsWith: `${TAG}-imp-` } },
      select: { lastName: true, employeeNumber: true },
    });
    const byName = new Map(created.map((e) => [e.lastName, e.employeeNumber]));
    assert.equal(byName.get("Blank1"), null);
    assert.equal(byName.get("Blank2"), null);
    assert.equal(byName.get("Numbered"), num("IMPNUM"));
  });

  for (const header of ["Employee Number *", "employee number", "EMPLOYEE NUMBER"]) {
    it(`reads the number from a "${header}" column (no silent loss)`, async () => {
      const value = num(`HDR${n()}`);
      const email = mail(`imp-hdr-${seq}`);
      const { batchId, preview } = await runImport("employees", [header, "First Name *", "Last Name *", "Email *"], [
        [value, "Imp", "Header", email],
      ]);
      assert.equal(preview.canProceed, true, JSON.stringify(preview.headerIssues));
      const outcome = await executeBatch(batchId, null);
      assert.equal(outcome.status, "COMPLETED");
      const emp = await prisma.employee.findUniqueOrThrow({ where: { email } });
      assert.equal(emp.employeeNumber, value);
    });
  }

  it("the column may be omitted entirely", async () => {
    const email = mail(`imp-nocol-${n()}`);
    const { batchId, preview } = await runImport("employees", ["First Name *", "Last Name *", "Email *"], [
      ["Imp", "NoColumn", email],
    ]);
    assert.equal(preview.canProceed, true, JSON.stringify(preview.headerIssues));
    await executeBatch(batchId, null);
    const emp = await prisma.employee.findUniqueOrThrow({ where: { email } });
    assert.equal(emp.employeeNumber, null);
  });

  it("flags duplicate non-null numbers within the file, but not blank rows", async () => {
    const { preview } = await runImport("employees", EMP_HEADERS, [
      [num("WB"), "Imp", "Wb1", mail(`imp-wb1-${n()}`)],
      [num("WB"), "Imp", "Wb2", mail(`imp-wb2-${n()}`)],
      ["",        "Imp", "Wb3", mail(`imp-wb3-${n()}`)],
      ["",        "Imp", "Wb4", mail(`imp-wb4-${n()}`)],
    ]);
    assert.ok(issueCodes(preview, 0).includes("WITHIN_BATCH_DUPLICATE"));
    assert.ok(issueCodes(preview, 1).includes("WITHIN_BATCH_DUPLICATE"));
    assert.deepEqual(issueCodes(preview, 2), []);
    assert.deepEqual(issueCodes(preview, 3), []);
    assert.equal(preview.canProceed, false);
  });

  it("flags a number that already exists in the database, but not blank rows", async () => {
    await rawInsertEmployee(num("INDB"), `indb${n()}`);
    await rawInsertEmployee(null, `nulldb${n()}`);
    const { preview } = await runImport("employees", EMP_HEADERS, [
      [num("INDB"), "Imp", "Exists", mail(`imp-exists-${n()}`)],
      ["",          "Imp", "Fresh",  mail(`imp-fresh-${n()}`)],
    ]);
    assert.ok(issueCodes(preview, 0).includes("DUPLICATE_RECORD"));
    assert.deepEqual(issueCodes(preview, 1), []);
  });
});

// ---------------------------------------------------------------------------
// EN-8 Department import — manager matching by employee number
// ---------------------------------------------------------------------------

describe("EN-8 department import manager matching", () => {
  const DEPT_HEADERS = ["Department Name *", "Department Code *", "Manager Employee Number"];
  let managerId = "";

  before(async () => {
    // Several employees without numbers exist alongside the real manager.
    for (let i = 0; i < 3; i++) await rawInsertEmployee(null, `mgrnull${n()}`);
    managerId = (await rawInsertEmployee(num("MGR"), `mgr${n()}`)).id;
  });

  const code = () => `${TAG.toUpperCase()}${n()}`.slice(0, 20);

  it("a supplied number resolves to exactly that employee", async () => {
    const c = code();
    const { batchId, preview } = await runImport("departments", DEPT_HEADERS, [[`${TAG} dept ${c}`, c, num("MGR")]]);
    assert.equal(preview.canProceed, true, JSON.stringify(preview.rows[0]!.issues));
    await executeBatch(batchId, null);
    const dept = await prisma.department.findUniqueOrThrow({ where: { code: c } });
    assert.equal(dept.managerEmployeeId, managerId);
  });

  it("a blank manager number never matches an employee without a number", async () => {
    for (const blank of ["", "   "]) {
      const c = code();
      const { batchId, preview } = await runImport("departments", DEPT_HEADERS, [[`${TAG} dept ${c}`, c, blank]]);
      assert.equal(preview.canProceed, true);
      await executeBatch(batchId, null);
      const dept = await prisma.department.findUniqueOrThrow({ where: { code: c } });
      assert.equal(dept.managerEmployeeId, null, `blank ${JSON.stringify(blank)} must not resolve`);
    }
  });

  it("an unknown number is an error, never a fallback match", async () => {
    const c = code();
    const { preview } = await runImport("departments", DEPT_HEADERS, [[`${TAG} dept ${c}`, c, num("NOPE")]]);
    assert.ok(issueCodes(preview, 0).includes("REFERENCE_NOT_FOUND"));
    assert.equal(preview.canProceed, false);
  });

  it("the literal text 'null' does not match employees without a number", async () => {
    const c = code();
    const { preview } = await runImport("departments", DEPT_HEADERS, [[`${TAG} dept ${c}`, c, "null"]]);
    assert.ok(issueCodes(preview, 0).includes("REFERENCE_NOT_FOUND"));
  });
});

// ---------------------------------------------------------------------------
// EN-9 Template
// ---------------------------------------------------------------------------

describe("EN-9 employee import template", () => {
  it("marks Employee Number as optional (no asterisk)", () => {
    const headers = getTemplateSpec("employees").columns.map((c) => c.header);
    assert.ok(headers.includes("Employee Number"));
    assert.ok(!headers.includes("Employee Number *"));
    assert.ok(headers.includes("First Name *"), "other required markers unchanged");
  });
});
