import { describe, expect, it } from 'vitest'
import { API_ERROR_CODES, ApiError, getErrorMessage } from '@/lib/api/apiError'

describe('getErrorMessage', () => {
  it('uses the backend message for 4xx', () => {
    expect(getErrorMessage(new ApiError({ status: 409, message: 'Username is already taken.' }))).toBe(
      'Username is already taken.',
    )
  })

  it('never shows backend text for 5xx', () => {
    expect(getErrorMessage(new ApiError({ status: 500, message: 'Internal server error' }))).toMatch(
      /server encountered an error/,
    )
  })

  it('explains connectivity problems', () => {
    const error = new ApiError({ status: 0, code: API_ERROR_CODES.networkError, message: 'x' })
    expect(getErrorMessage(error)).toMatch(/could not be reached/)
  })

  it('falls back for anything else', () => {
    expect(getErrorMessage(new Error('boom'), 'Fallback')).toBe('Fallback')
    expect(getErrorMessage(undefined, 'Fallback')).toBe('Fallback')
  })
})
