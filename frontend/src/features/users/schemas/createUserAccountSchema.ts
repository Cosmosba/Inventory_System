import { z } from 'zod'
import type { CreateUserAccountRequest } from '../types/userAccount.types'
import {
  ACCOUNT_EMAIL_MAX_LENGTH,
  ASSIGNABLE_ROLES,
  USERNAME_MAX_LENGTH,
  USERNAME_MIN_LENGTH,
  USERNAME_PATTERN,
} from '../rules/userAccountRules'

/**
 * The create-account form, mirroring createUserSchema in
 * server/src/controllers/userController.ts. Text is trimmed; the backend
 * keeps the username's and email's letter case as sent.
 */
export const createUserAccountSchema = z.object({
  /** Internal id of an existing, active employee. */
  employeeId: z.string().min(1, 'Choose the employee this account is for.'),
  username: z
    .string()
    .trim()
    .min(USERNAME_MIN_LENGTH, `Use at least ${USERNAME_MIN_LENGTH} characters.`)
    .max(USERNAME_MAX_LENGTH, `Use at most ${USERNAME_MAX_LENGTH} characters.`)
    .regex(USERNAME_PATTERN, 'Use only letters, digits and the characters _ . - (no spaces).'),
  email: z
    .string()
    .trim()
    .min(1, 'Enter the email address.')
    .max(ACCOUNT_EMAIL_MAX_LENGTH, `Use at most ${ACCOUNT_EMAIL_MAX_LENGTH} characters.`)
    .pipe(z.email('Enter a valid email address, e.g. name@example.org.')),
  role: z
    .string()
    .refine((role) => ASSIGNABLE_ROLES.some((option) => option.value === role), 'Choose the role for this account.'),
})

export type CreateUserAccountFormValues = z.infer<typeof createUserAccountSchema>

/** Fields the backend may report validation errors for. */
export const CREATE_USER_ACCOUNT_FORM_FIELDS = ['employeeId', 'username', 'email', 'role'] as const

export function getCreateUserAccountDefaults(employeeId = ''): CreateUserAccountFormValues {
  // With one assignable role there is nothing to choose; it is preselected.
  const onlyRole = ASSIGNABLE_ROLES.length === 1 ? ASSIGNABLE_ROLES[0].value : ''
  return { employeeId, username: '', email: '', role: onlyRole }
}

export function toCreateUserAccountRequest(values: CreateUserAccountFormValues): CreateUserAccountRequest {
  return { employeeId: values.employeeId, username: values.username, email: values.email, role: values.role }
}
