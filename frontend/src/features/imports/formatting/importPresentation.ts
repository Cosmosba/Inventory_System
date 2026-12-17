import type { StatusBadgeTone } from '@/components/data-display/StatusBadge'
import { RECORD_PATHS } from '@/config/routePaths'
import { PERMISSIONS, type PermissionName } from '@/lib/permissions/permissionNames'
import { IMPORT_CATEGORIES, type ImportBatchStatus, type ImportCategory, type ImportRowStatus } from '../types/import.types'

type Presentation = StatusBadgeTone & { label: string; description: string }

const SLATE = { badgeClassName: 'border-slate-200 bg-slate-100 text-slate-700', dotClassName: 'bg-slate-400' }
const AMBER = { badgeClassName: 'border-amber-200 bg-amber-50 text-amber-800', dotClassName: 'bg-amber-500' }
const SKY = { badgeClassName: 'border-sky-200 bg-sky-50 text-sky-800', dotClassName: 'bg-sky-500' }
const EMERALD = { badgeClassName: 'border-emerald-200 bg-emerald-50 text-emerald-800', dotClassName: 'bg-emerald-500' }
const RED = { badgeClassName: 'border-red-200 bg-red-50 text-red-800', dotClassName: 'bg-red-500' }

/** Labels and badge colours of the backend's ImportBatchStatus values. */
export const IMPORT_BATCH_STATUS_PRESENTATION: Record<ImportBatchStatus, Presentation> = {
  PENDING: {
    label: 'Not imported',
    description: 'The file was uploaded. Nothing has been imported yet.',
    ...SLATE,
  },
  PENDING_RETRY: {
    label: 'Ready to retry',
    description: 'A failed import was reset. Rows that were not imported can be imported again.',
    ...AMBER,
  },
  IN_PROGRESS: {
    label: 'Importing',
    description: 'An import of this batch started and has not finished.',
    ...SKY,
  },
  COMPLETED: {
    label: 'Completed',
    description: 'Every row was imported.',
    ...EMERALD,
  },
  COMPLETED_WITH_ERRORS: {
    label: 'Completed with errors',
    description: 'The import finished, but some rows were not imported.',
    ...AMBER,
  },
  FAILED: {
    label: 'Failed',
    description: 'The import stopped before it finished. Rows imported before it stopped were kept.',
    ...RED,
  },
}

export const IMPORT_ROW_STATUS_PRESENTATION: Record<ImportRowStatus, Presentation> = {
  PENDING: { label: 'Not imported', description: 'The row has not been imported.', ...SLATE },
  SUCCESS: { label: 'Imported', description: 'A record was created from the row.', ...EMERALD },
  FAILED: { label: 'Failed', description: 'The row could not be imported.', ...RED },
  SKIPPED: { label: 'Skipped', description: 'The row was not imported.', ...AMBER },
}

/** A column of an import template. Mirrors the backend's field definitions (importValidationService FIELD_DEFS). */
export interface ImportColumnGuide {
  header: string
  required: boolean
  note?: string
}

export interface ImportCategoryPresentation {
  label: string
  /** Lower-case plural for sentences, e.g. "employees". */
  noun: string
  /** Lower-case singular, e.g. "employee". */
  singular: string
  description: string
  columns: readonly ImportColumnGuide[]
  /** Rules worth knowing before uploading, from the backend's validation and execution. */
  notes: readonly string[]
  /** Page of a created record, when the record type has one, and the permission needed to open it. */
  recordPath?: (id: string) => string
  recordPermission?: PermissionName
}

const ADD_ONLY = 'Every valid row creates a new record. Existing records are never updated or replaced.'

export const IMPORT_CATEGORY_PRESENTATION: Record<ImportCategory, ImportCategoryPresentation> = {
  serialized_assets: {
    label: 'Serialized assets',
    noun: 'assets',
    singular: 'asset',
    description: 'Individually tracked assets such as laptops and monitors. Imported assets are Available.',
    columns: [
      { header: 'Asset Tag', required: false, note: 'Kept when it is a valid, unused tag with the category’s prefix (e.g. LAP-2024-0001); otherwise a new tag is generated and the row says why.' },
      { header: 'Asset Name', required: true },
      { header: 'Category Name', required: true, note: 'An existing serialized category, matched by its exact name.' },
      { header: 'Manufacturer Serial Number', required: false, note: 'The maker’s serial number. It is not the asset tag.' },
      { header: 'Manufacturer', required: false },
      { header: 'Model', required: false },
      { header: 'Condition', required: true, note: 'NEW, GOOD, FAIR, POOR or DAMAGED.' },
      { header: 'Purchase Date', required: false, note: 'YYYY-MM-DD.' },
      { header: 'Purchase Cost', required: false, note: 'A number, without a currency symbol.' },
      { header: 'Warranty Expiry Date', required: false, note: 'YYYY-MM-DD.' },
      { header: 'Department Name', required: false, note: 'Matched by exact name; left empty when no department has that name.' },
      { header: 'Location Name', required: false, note: 'Matched by exact name; left empty when no location has that name.' },
      { header: 'Notes', required: false },
    ],
    notes: [
      ADD_ONLY,
      'A serial number already used by an asset, or repeated in the file, is an error.',
      'A name that matches more than one category, department or location is an error: nothing is guessed.',
    ],
    recordPath: RECORD_PATHS.asset,
    recordPermission: PERMISSIONS.assetsView,
  },
  stock_items: {
    label: 'Stock items',
    noun: 'stock items',
    singular: 'stock item',
    description: 'Consumable stock items, with an optional opening quantity.',
    columns: [
      { header: 'Item Name', required: true },
      { header: 'SKU', required: true, note: 'Unique; stored in upper case.' },
      { header: 'Category Name', required: false, note: 'An existing non-serialized category, matched by exact name.' },
      { header: 'Unit', required: false, note: '“piece” when blank.' },
      { header: 'Minimum Quantity', required: false, note: 'A whole number.' },
      { header: 'Opening Quantity', required: false, note: 'A whole number. Above 0, an opening stock adjustment is recorded.' },
      { header: 'Notes', required: false },
    ],
    notes: [ADD_ONLY, 'A SKU that already exists, or appears twice in the file, is an error.'],
    recordPath: RECORD_PATHS.stockItem,
    recordPermission: PERMISSIONS.stockView,
  },
  employees: {
    label: 'Employees',
    noun: 'employees',
    singular: 'employee',
    description: 'Employee records, optionally with their department and location.',
    columns: [
      { header: 'Employee Number', required: false, note: 'Optional: leave blank when the person has none. Unique when given.' },
      { header: 'First Name', required: true },
      { header: 'Last Name', required: true },
      { header: 'Email', required: true, note: 'Unique.' },
      { header: 'Phone', required: false },
      { header: 'Job Title', required: false },
      { header: 'Department Name', required: false, note: 'Matched by exact name.' },
      { header: 'Location Name', required: false, note: 'Matched by exact name.' },
      { header: 'Status', required: false, note: 'ACTIVE, INACTIVE, TRANSFERRED or TERMINATED; ACTIVE when blank.' },
    ],
    notes: [
      ADD_ONLY,
      'An employee number or email already in use, or repeated in the file, is an error.',
      'No employee number is generated for a row that leaves it blank.',
    ],
    recordPath: RECORD_PATHS.employee,
    recordPermission: PERMISSIONS.employeesView,
  },
  departments: {
    label: 'Departments',
    noun: 'departments',
    singular: 'department',
    description: 'Departments, optionally with a manager.',
    columns: [
      { header: 'Department Name', required: true },
      { header: 'Department Code', required: true, note: 'Letters, digits, - and _; stored in upper case.' },
      { header: 'Manager Employee Number', required: false, note: 'Must match an existing employee’s number exactly; managers are never matched by name.' },
    ],
    notes: [
      ADD_ONLY,
      'A department code already in use, or repeated in the file, is an error.',
      'A manager employee number that matches no employee is an error.',
    ],
    recordPath: RECORD_PATHS.department,
    recordPermission: PERMISSIONS.departmentsView,
  },
  locations: {
    label: 'Locations',
    noun: 'locations',
    singular: 'location',
    description: 'Physical locations, optionally linked to a department.',
    columns: [
      { header: 'Location Name', required: true },
      { header: 'Building', required: false },
      { header: 'Room', required: false },
      { header: 'Department Name', required: false, note: 'Matched by exact name.' },
    ],
    notes: [ADD_ONLY, 'A location name that already exists, or appears twice in the file, is an error.'],
    recordPath: RECORD_PATHS.location,
    recordPermission: PERMISSIONS.locationsView,
  },
  asset_categories: {
    label: 'Asset categories',
    noun: 'asset categories',
    singular: 'asset category',
    description: 'Categories for serialized assets and for stock.',
    columns: [
      { header: 'Category Name', required: true },
      { header: 'Tag Prefix', required: false, note: '2–5 letters; required for serialized categories, blank for stock categories.' },
      { header: 'Is Serialized', required: true, note: 'TRUE or FALSE.' },
      { header: 'Description', required: false },
    ],
    notes: [ADD_ONLY, 'A category name already in use, or repeated in the file, is an error.'],
  },
  vendors: {
    label: 'Vendors',
    noun: 'vendors',
    singular: 'vendor',
    description: 'Suppliers used on purchase orders. Imported vendors are active.',
    columns: [
      { header: 'Vendor Name', required: true },
      { header: 'Contact Name', required: false },
      { header: 'Email', required: false },
      { header: 'Phone', required: false },
      { header: 'Address', required: false },
    ],
    notes: [ADD_ONLY, 'A vendor name already in use, or repeated in the file, is only a warning: the row still creates another vendor.'],
  },
}

export function isImportCategory(value: string): value is ImportCategory {
  return (IMPORT_CATEGORIES as readonly string[]).includes(value)
}

/** The label of a batch's entityType; values from older batches are shown as recorded. */
export function getImportCategoryLabel(entityType: string): string {
  return isImportCategory(entityType) ? IMPORT_CATEGORY_PRESENTATION[entityType].label : entityType
}

const sizeFormat = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 })

/** A file size such as "512 bytes", "48.2 KB" or "3.1 MB". */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} ${bytes === 1 ? 'byte' : 'bytes'}`
  if (bytes < 1024 * 1024) return `${sizeFormat.format(bytes / 1024)} KB`
  return `${sizeFormat.format(bytes / (1024 * 1024))} MB`
}

/** A raw cell value as uploaded. Values are shown, never reformatted: dates and numbers appear exactly as stored. */
export function formatRawCellValue(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}
