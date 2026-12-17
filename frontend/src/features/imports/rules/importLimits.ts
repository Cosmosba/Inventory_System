/**
 * Upload limits enforced by the backend (server/src/middleware/uploadExcel.ts
 * and importController.ts). Checked here only to give early feedback; the
 * backend checks every upload again.
 */
export const IMPORT_ACCEPTED_EXTENSION = '.xlsx'
export const IMPORT_ACCEPT_ATTRIBUTE =
  '.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
/** 10 MB (MAX_UPLOAD_BYTES). */
export const IMPORT_MAX_FILE_BYTES = 10 * 1024 * 1024
/** Smaller files are rejected as FILE_TOO_SMALL. */
export const IMPORT_MIN_FILE_BYTES = 100
/** Data rows per workbook (MAX_IMPORT_ROWS); counted by the backend when the file is read. */
export const IMPORT_MAX_ROWS = 1000
/** Execution attempts per batch (importExecutionService MAX_ATTEMPTS). */
export const IMPORT_MAX_EXECUTION_ATTEMPTS = 3

/** Why a chosen file cannot be uploaded, or null when it can be sent. */
export function getImportFileProblem(file: { name: string; size: number }): string | null {
  if (!file.name.toLowerCase().endsWith(IMPORT_ACCEPTED_EXTENSION)) {
    return 'Choose an Excel workbook (.xlsx). Older .xls files, CSV files and other formats are not accepted.'
  }
  if (file.size > IMPORT_MAX_FILE_BYTES) {
    return 'The file is larger than 10 MB, the largest workbook that can be uploaded.'
  }
  if (file.size < IMPORT_MIN_FILE_BYTES) {
    return 'The file is too small to be an Excel workbook.'
  }
  return null
}
