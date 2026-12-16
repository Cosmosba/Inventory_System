import { z } from 'zod'
import { buildChangedFields } from '@/lib/forms/blankValueNormalization'
import type {
  CreateDepartmentRequest,
  Department,
  UpdateDepartmentRequest,
} from '../types/department.types'

/**
 * Department form, mirroring the create/update schemas in
 * server/src/controllers/departmentController.ts: name 1–150 characters;
 * code 1–20 letters, digits, "_" or "-" (stored in upper case); manager
 * optional. Name and code are trimmed first, as the backend stores them.
 */
export const DEPARTMENT_NAME_MAX_LENGTH = 150
export const DEPARTMENT_CODE_MAX_LENGTH = 20
const DEPARTMENT_CODE_PATTERN = /^[A-Z0-9_-]+$/

export const departmentFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter the department name.')
    .max(DEPARTMENT_NAME_MAX_LENGTH, `Use at most ${DEPARTMENT_NAME_MAX_LENGTH} characters.`),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(1, 'Enter a short code for the department.')
    .max(DEPARTMENT_CODE_MAX_LENGTH, `Use at most ${DEPARTMENT_CODE_MAX_LENGTH} characters.`)
    .regex(DEPARTMENT_CODE_PATTERN, 'Use only letters, digits, hyphens (-) and underscores (_), without spaces.'),
  /** Internal id of the manager employee; '' for none. */
  managerEmployeeId: z.string(),
})

export type DepartmentFormValues = z.infer<typeof departmentFormSchema>

export const DEPARTMENT_FORM_FIELDS = ['name', 'code', 'managerEmployeeId'] as const

export function getDepartmentFormDefaults(department?: Department): DepartmentFormValues {
  return {
    name: department?.name ?? '',
    code: department?.code ?? '',
    managerEmployeeId: department?.managerEmployeeId ?? '',
  }
}

/** Create body: no manager means the field is omitted. */
export function toCreateDepartmentRequest(values: DepartmentFormValues): CreateDepartmentRequest {
  return {
    name: values.name,
    code: values.code,
    ...(values.managerEmployeeId ? { managerEmployeeId: values.managerEmployeeId } : {}),
  }
}

/**
 * Update body with only what changed; removing the manager sends null.
 * An empty object means there is nothing to save.
 */
export function toUpdateDepartmentRequest(
  department: Department,
  values: DepartmentFormValues,
): UpdateDepartmentRequest {
  return buildChangedFields<Required<UpdateDepartmentRequest>>(
    { name: department.name, code: department.code, managerEmployeeId: department.managerEmployeeId },
    { name: values.name, code: values.code, managerEmployeeId: values.managerEmployeeId || null },
  )
}
