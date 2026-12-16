import { z } from 'zod'
import { buildChangedFields, toNullableText, toOptionalText } from '@/lib/forms/blankValueNormalization'
import type { CreateEmployeeRequest, Employee, UpdateEmployeeRequest } from '../types/employee.types'

/**
 * Employee form, mirroring the create/update schemas in
 * server/src/controllers/employeeController.ts. Text is trimmed and the email
 * lower-cased, as the backend stores them.
 *
 * The employee number is optional (an explicit project decision): it may stay
 * empty and be added later. An empty number is never sent as '' and never
 * replaced by a generated value or the person's name.
 */
export const EMPLOYEE_FIELD_LIMITS = {
  employeeNumber: 50,
  firstName: 100,
  lastName: 100,
  email: 255,
  phone: 30,
  jobTitle: 150,
} as const

const maxLengthMessage = (limit: number) => `Use at most ${limit} characters.`

export const employeeFormSchema = z.object({
  employeeNumber: z
    .string()
    .trim()
    .max(EMPLOYEE_FIELD_LIMITS.employeeNumber, maxLengthMessage(EMPLOYEE_FIELD_LIMITS.employeeNumber)),
  firstName: z
    .string()
    .trim()
    .min(1, 'Enter the first name.')
    .max(EMPLOYEE_FIELD_LIMITS.firstName, maxLengthMessage(EMPLOYEE_FIELD_LIMITS.firstName)),
  lastName: z
    .string()
    .trim()
    .min(1, 'Enter the last name.')
    .max(EMPLOYEE_FIELD_LIMITS.lastName, maxLengthMessage(EMPLOYEE_FIELD_LIMITS.lastName)),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Enter the email address.')
    .max(EMPLOYEE_FIELD_LIMITS.email, maxLengthMessage(EMPLOYEE_FIELD_LIMITS.email))
    .pipe(z.email('Enter a valid email address, e.g. name@example.org.')),
  phone: z.string().trim().max(EMPLOYEE_FIELD_LIMITS.phone, maxLengthMessage(EMPLOYEE_FIELD_LIMITS.phone)),
  jobTitle: z.string().trim().max(EMPLOYEE_FIELD_LIMITS.jobTitle, maxLengthMessage(EMPLOYEE_FIELD_LIMITS.jobTitle)),
  /** Internal department id; '' for none. Set on creation only; later moves use a transfer. */
  departmentId: z.string(),
  /** Internal location id; '' for none. */
  locationId: z.string(),
})

export type EmployeeFormValues = z.infer<typeof employeeFormSchema>

/** Fields the backend may report validation errors for. */
export const EMPLOYEE_FORM_FIELDS = [
  'employeeNumber',
  'firstName',
  'lastName',
  'email',
  'phone',
  'jobTitle',
  'departmentId',
  'locationId',
] as const

export function getEmployeeFormDefaults(employee?: Employee): EmployeeFormValues {
  return {
    employeeNumber: employee?.employeeNumber ?? '',
    firstName: employee?.firstName ?? '',
    lastName: employee?.lastName ?? '',
    email: employee?.email ?? '',
    phone: employee?.phone ?? '',
    jobTitle: employee?.jobTitle ?? '',
    departmentId: employee?.departmentId ?? '',
    locationId: employee?.locationId ?? '',
  }
}

/** Create body: optional fields left empty are omitted, including the employee number. */
export function toCreateEmployeeRequest(values: EmployeeFormValues): CreateEmployeeRequest {
  const employeeNumber = toOptionalText(values.employeeNumber)
  const phone = toOptionalText(values.phone)
  const jobTitle = toOptionalText(values.jobTitle)
  return {
    ...(employeeNumber ? { employeeNumber } : {}),
    firstName: values.firstName,
    lastName: values.lastName,
    email: values.email,
    ...(phone ? { phone } : {}),
    ...(jobTitle ? { jobTitle } : {}),
    ...(values.departmentId ? { departmentId: values.departmentId } : {}),
    ...(values.locationId ? { locationId: values.locationId } : {}),
  }
}

/**
 * Update body with only what changed. Clearing the employee number, phone,
 * job title or location sends null. The department is never part of an
 * update. An empty object means there is nothing to save.
 */
export function toUpdateEmployeeRequest(employee: Employee, values: EmployeeFormValues): UpdateEmployeeRequest {
  return buildChangedFields<Required<UpdateEmployeeRequest>>(
    {
      employeeNumber: employee.employeeNumber,
      firstName: employee.firstName,
      lastName: employee.lastName,
      email: employee.email,
      phone: employee.phone,
      jobTitle: employee.jobTitle,
      locationId: employee.locationId,
    },
    {
      employeeNumber: toNullableText(values.employeeNumber),
      firstName: values.firstName,
      lastName: values.lastName,
      email: values.email,
      phone: toNullableText(values.phone),
      jobTitle: toNullableText(values.jobTitle),
      locationId: values.locationId || null,
    },
  )
}
