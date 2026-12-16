import { z } from 'zod'

/**
 * Minimum length enforced by the backend (PASSWORD_MIN_LENGTH in
 * server/src/controllers/authController.ts). The backend remains the
 * authority; these checks only give earlier feedback.
 */
export const PASSWORD_MIN_LENGTH = 8

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.'),
    newPassword: z
      .string()
      .min(PASSWORD_MIN_LENGTH, `Use at least ${PASSWORD_MIN_LENGTH} characters.`),
    confirmPassword: z.string().min(1, 'Re-enter the new password.'),
  })
  .refine((values) => values.confirmPassword === values.newPassword, {
    path: ['confirmPassword'],
    message: 'The passwords do not match.',
  })
  .refine((values) => values.newPassword !== values.currentPassword, {
    path: ['newPassword'],
    message: 'The new password must be different from the current one.',
  })

export type ChangePasswordFormValues = z.infer<typeof changePasswordSchema>
