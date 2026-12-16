import { describe, expect, it } from 'vitest'
import { changePasswordSchema } from '@/features/auth/schemas/changePasswordSchema'
import { loginSchema } from '@/features/auth/schemas/loginSchema'

const issuePaths = (result: { success: boolean; error?: { issues: { path: PropertyKey[] }[] } }) =>
  result.error?.issues.map((issue) => issue.path.join('.')) ?? []

describe('loginSchema', () => {
  it('requires both fields and trims the identifier only', () => {
    expect(issuePaths(loginSchema.safeParse({ identifier: '  ', password: '' }))).toEqual(['identifier', 'password'])
    const parsed = loginSchema.parse({ identifier: '  admin  ', password: ' pass ' })
    expect(parsed).toEqual({ identifier: 'admin', password: ' pass ' })
  })
})

describe('changePasswordSchema', () => {
  const valid = { currentPassword: 'Temp-pass-1', newPassword: 'New-pass-123', confirmPassword: 'New-pass-123' }

  it('accepts a valid change', () => {
    expect(changePasswordSchema.safeParse(valid).success).toBe(true)
  })

  it('enforces the backend minimum length of 8', () => {
    expect(issuePaths(changePasswordSchema.safeParse({ ...valid, newPassword: 'short7!', confirmPassword: 'short7!' }))).toEqual([
      'newPassword',
    ])
    expect(changePasswordSchema.safeParse({ ...valid, newPassword: '12345678', confirmPassword: '12345678' }).success).toBe(
      true,
    )
  })

  it('requires matching confirmation', () => {
    expect(issuePaths(changePasswordSchema.safeParse({ ...valid, confirmPassword: 'different-1' }))).toEqual([
      'confirmPassword',
    ])
  })

  it('rejects reusing the current password', () => {
    expect(
      issuePaths(changePasswordSchema.safeParse({ ...valid, newPassword: 'Temp-pass-1', confirmPassword: 'Temp-pass-1' })),
    ).toEqual(['newPassword'])
  })
})
