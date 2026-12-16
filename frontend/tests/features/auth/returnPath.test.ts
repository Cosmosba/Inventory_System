import { describe, expect, it } from 'vitest'
import { createReturnPathState, readReturnPath } from '@/features/auth/state/returnPath'

describe('return path after sign-in', () => {
  it('round-trips an in-app location including search and hash', () => {
    const state = createReturnPathState({ pathname: '/assets', search: '?status=AVAILABLE', hash: '#top' })
    expect(readReturnPath(state)).toBe('/assets?status=AVAILABLE#top')
  })

  it('ignores missing or malformed state', () => {
    expect(readReturnPath(undefined)).toBeNull()
    expect(readReturnPath(null)).toBeNull()
    expect(readReturnPath({ from: { pathname: 42 } })).toBeNull()
  })

  it('never returns to the sign-in or password pages', () => {
    expect(readReturnPath(createReturnPathState({ pathname: '/login', search: '', hash: '' }))).toBeNull()
    expect(readReturnPath(createReturnPathState({ pathname: '/change-password', search: '', hash: '' }))).toBeNull()
  })

  it('rejects protocol-relative and non-rooted paths (no open redirect)', () => {
    expect(readReturnPath({ from: { pathname: '//evil.example/x', search: '', hash: '' } })).toBeNull()
    expect(readReturnPath({ from: { pathname: 'https://evil.example', search: '', hash: '' } })).toBeNull()
  })
})
