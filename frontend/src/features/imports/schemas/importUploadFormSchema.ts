import { z } from 'zod'
import { isImportCategory } from '../formatting/importPresentation'
import { getImportFileProblem } from '../rules/importLimits'

/** The upload form: what the workbook contains and the workbook itself. */
export const importUploadFormSchema = z.object({
  category: z.string().refine((value): boolean => isImportCategory(value), { error: 'Choose what the workbook contains.' }),
  file: z
    .custom<File | null>((value) => value === null || value instanceof File)
    .superRefine((file, context) => {
      if (!file) {
        context.addIssue({ code: 'custom', message: 'Choose the workbook to upload.' })
        return
      }
      const problem = getImportFileProblem(file)
      if (problem) context.addIssue({ code: 'custom', message: problem })
    }),
})

export type ImportUploadFormValues = z.infer<typeof importUploadFormSchema>

export function getImportUploadFormDefaults(category: string): ImportUploadFormValues {
  return { category: isImportCategory(category) ? category : '', file: null }
}

/**
 * Upload rejections that concern the file itself (backend codes from
 * uploadExcel.ts, importController.ts and the workbook parser). Any other
 * 413, 415 or 422 is about the file too.
 */
const CATEGORY_ERROR_CODES = new Set(['INVALID_CATEGORY'])

export function isUploadCategoryError(code: string | undefined): boolean {
  return code !== undefined && CATEGORY_ERROR_CODES.has(code)
}
