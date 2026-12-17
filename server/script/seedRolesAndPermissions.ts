/**
 * Seed: roles and permissions
 *
 * ============================== HOW TO RUN ==============================
 * WHEN:   On a new or empty database (before creating the first
 *         administrator), or after roles/permissions were added to
 *         src/config/rbacDefinitions.ts. Safe to run again at any time.
 * WHERE:  A terminal in the server folder:
 *           cd C:\Users\KHOSMOS\Documents\Projects\Inventory_system\server
 * RUN:    npm run seed:roles
 *         (same as: npx tsx script/seedRolesAndPermissions.ts)
 * ASKS:   Nothing; it runs straight through.
 * AFTER:  The ADMIN and IT_STAFF roles and all permissions exist. On a new
 *         database, next run: npm run bootstrap:admin
 * ========================================================================
 *
 * Idempotent — safe to run multiple times.
 * Uses upsert so existing rows are never duplicated.
 *
 * Roles:       ADMIN, IT_STAFF
 *
 * ADMIN-only permissions (user administration):
 *   users.create, users.reset_password, users.view, users.activate, users.deactivate
 *
 * Operational permissions (both ADMIN and IT_STAFF):
 *   departments.view, departments.create, departments.update
 *   locations.view, locations.create, locations.update
 *   asset_categories.view, asset_categories.create, asset_categories.update
 *   vendors.view, vendors.create, vendors.update, vendors.deactivate
 *   employees.view, employees.create, employees.update,
 *   employees.change_status, employees.transfer
 *   assets.view, assets.register, assets.update, assets.retire, assets.dispose
 *   assignments.view, assignments.assign, assignments.return
 *   purchases.view, purchases.create, purchases.update,
 *   purchases.confirm, purchases.receive, purchases.cancel
 *   stock.view, stock.create_item, stock.update_item,
 *   stock.issue, stock.return, stock.adjust
 *   maintenance.view, maintenance.create, maintenance.update, maintenance.close
 *   imports.view, imports.execute
 *   reports.view, reports.export
 */

import "dotenv/config";
import prisma from "../src/config/database.js";

// Permission definitions live in config/rbacDefinitions.ts so the
// initial-admin bootstrap can verify the ADMIN role against the same list.
import {
  ADMIN_ONLY_PERMISSIONS,
  OPERATIONAL_PERMISSIONS,
} from "../src/config/rbacDefinitions.js";

// ---------------------------------------------------------------------------
// Seed
// ---------------------------------------------------------------------------

async function seed(): Promise<void> {
  // ── Roles ────────────────────────────────────────────────────────────────
  const adminRole = await prisma.role.upsert({
    where: { name: "ADMIN" },
    update: {},
    create: { name: "ADMIN", description: "System administrator with full access" },
  });

  const itStaffRole = await prisma.role.upsert({
    where: { name: "IT_STAFF" },
    update: {},
    create: { name: "IT_STAFF", description: "Ordinary IT staff member" },
  });

  // ── Upsert all permissions and collect their IDs ─────────────────────────
  const adminOnlyIds: string[] = [];
  for (const perm of ADMIN_ONLY_PERMISSIONS) {
    const record = await prisma.permission.upsert({
      where: { name: perm.name },
      update: {},
      create: perm,
    });
    adminOnlyIds.push(record.id);
  }

  const operationalIds: string[] = [];
  for (const perm of OPERATIONAL_PERMISSIONS) {
    const record = await prisma.permission.upsert({
      where: { name: perm.name },
      update: {},
      create: perm,
    });
    operationalIds.push(record.id);
  }

  // ── Assign ADMIN-only permissions to ADMIN ───────────────────────────────
  for (const permissionId of adminOnlyIds) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: adminRole.id, permissionId } },
      update: {},
      create: { roleId: adminRole.id, permissionId },
    });
  }

  // ── Assign operational permissions to both ADMIN and IT_STAFF ────────────
  for (const permissionId of operationalIds) {
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: adminRole.id, permissionId } },
      update: {},
      create: { roleId: adminRole.id, permissionId },
    });
    await prisma.rolePermission.upsert({
      where: { roleId_permissionId: { roleId: itStaffRole.id, permissionId } },
      update: {},
      create: { roleId: itStaffRole.id, permissionId },
    });
  }

  const totalPerms = ADMIN_ONLY_PERMISSIONS.length + OPERATIONAL_PERMISSIONS.length;
  console.log(
    `Seed complete: ADMIN (${ADMIN_ONLY_PERMISSIONS.length + OPERATIONAL_PERMISSIONS.length} permissions), ` +
    `IT_STAFF (${OPERATIONAL_PERMISSIONS.length} permissions). ` +
    `${totalPerms} total permission identifiers.`
  );
}

seed()
  .catch((err: Error) => {
    console.error("Seed failed:", err.message);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
