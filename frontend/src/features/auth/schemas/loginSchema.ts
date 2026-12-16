import { z } from 'zod'

/** Sign-in form. Mirrors the backend: both fields are required, nothing more. */
export const loginSchema = z.object({
  identifier: z.string().trim().min(1, 'Enter your username or email address.'),
  // Not trimmed: spaces may be part of a password.
  password: z.string().min(1, 'Enter your password.'),
})

export type LoginFormValues = z.infer<typeof loginSchema>
