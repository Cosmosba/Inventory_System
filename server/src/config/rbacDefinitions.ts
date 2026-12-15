/**
 * Role and permission definitions — single source of truth.
 *
 * Consumed by:
 *   - src/scripts/seedRolesAndPermissions.ts  (writes these to the database)
 *   - src/services/initialAdminService.ts     (verifies the ADMIN role holds
 *                                              every one of them before
 *                                              bootstrapping the first admin)
 *
 * Kept free of side effects so it can be imported anywhere.
 */

export interface PermissionDefinition {
  name: string;
  description: string;
}

export const ADMIN_ROLE_NAME = "ADMIN";
export const IT_STAFF_ROLE_NAME = "IT_STAFF";

/**
 * Roles that ordinary account creation (POST /api/users) may assign (F-1).
 * ADMIN is deliberately absent: additional administrators cannot be created
 * through the application; the first one comes from the bootstrap CLI.
 */
export const ASSIGNABLE_ROLE_NAMES: readonly string[] = [IT_STAFF_ROLE_NAME];

/** Granted to ADMIN only (user administration). */
export const ADMIN_ONLY_PERMISSIONS: PermissionDefinition[] = [
  { name: "users.create",         description: "Create new user accounts" },
  { name: "users.reset_password", description: "Reset a user account password" },
  { name: "users.view",           description: "View user accounts" },
  { name: "users.activate",       description: "Activate user accounts" },
  { name: "users.deactivate",     description: "Deactivate user accounts" },
];

/** Granted to both ADMIN and IT_STAFF. */
export const OPERATIONAL_PERMISSIONS: PermissionDefinition[] = [
  // Departments
  { name: "departments.view",   description: "List and view departments" },
  { name: "departments.create", description: "Create new departments" },
  { name: "departments.update", description: "Edit department details" },
  // Locations
  { name: "locations.view",   description: "List and view locations" },
  { name: "locations.create", description: "Create new locations" },
  { name: "locations.update", description: "Edit location details" },
  // Asset categories
  { name: "asset_categories.view",   description: "List and view asset categories" },
  { name: "asset_categories.create", description: "Create new asset categories" },
  { name: "asset_categories.update", description: "Edit asset category details" },
  // Vendors
  { name: "vendors.view",       description: "List and view vendors" },
  { name: "vendors.create",     description: "Create new vendors" },
  { name: "vendors.update",     description: "Edit vendor details" },
  { name: "vendors.deactivate", description: "Deactivate a vendor" },
  // Employees
  { name: "employees.view",          description: "List and view employees" },
  { name: "employees.create",        description: "Create new employee records" },
  { name: "employees.update",        description: "Edit employee details" },
  { name: "employees.change_status", description: "Change employee status" },
  { name: "employees.transfer",      description: "Record a department transfer" },
  // Assets
  { name: "assets.view",     description: "List and view assets" },
  { name: "assets.register", description: "Register a new serialized asset" },
  { name: "assets.update",   description: "Edit asset details" },
  { name: "assets.retire",   description: "Mark an asset as retired" },
  { name: "assets.dispose",  description: "Mark an asset as disposed" },
  // Assignments
  { name: "assignments.view",   description: "View asset assignment history" },
  { name: "assignments.assign", description: "Assign an asset to an employee" },
  { name: "assignments.return", description: "Record an asset return" },
  // Purchases
  { name: "purchases.view",    description: "List and view purchase orders" },
  { name: "purchases.create",  description: "Create a draft purchase order" },
  { name: "purchases.update",  description: "Edit a draft purchase order" },
  { name: "purchases.confirm", description: "Confirm a purchase order" },
  { name: "purchases.receive", description: "Receive a purchase order" },
  { name: "purchases.cancel",  description: "Cancel a purchase order" },
  // Stock
  { name: "stock.view",        description: "View stock items and movement history" },
  { name: "stock.create_item", description: "Create a new stock item definition" },
  { name: "stock.update_item", description: "Edit stock item details" },
  { name: "stock.issue",       description: "Issue stock to an employee or department" },
  { name: "stock.return",      description: "Record a stock return" },
  { name: "stock.adjust",      description: "Record a stock adjustment" },
  // Maintenance
  { name: "maintenance.view",   description: "View maintenance records" },
  { name: "maintenance.create", description: "Report a new maintenance issue" },
  { name: "maintenance.update", description: "Update a maintenance record" },
  { name: "maintenance.close",  description: "Resolve or cancel a maintenance record" },
  // Imports
  { name: "imports.view",    description: "View import batch history" },
  { name: "imports.execute", description: "Upload and execute an Excel import" },
  // Reports
  { name: "reports.view",   description: "View all reports and analytics" },
  { name: "reports.export", description: "Export reports to Excel/CSV" },
];

/** Every permission the ADMIN role must hold (51). */
export const ADMIN_REQUIRED_PERMISSION_NAMES: readonly string[] = [
  ...ADMIN_ONLY_PERMISSIONS,
  ...OPERATIONAL_PERMISSIONS,
].map((p) => p.name);
