import { describe, expect, it } from 'vitest'
import { buildChangedFields, toNullableText, toOptionalText } from '@/lib/forms/blankValueNormalization'

describe('blank value normalization', () => {
  it('turns blank text into undefined for create requests', () => {
    expect(toOptionalText('')).toBeUndefined()
    expect(toOptionalText('   ')).toBeUndefined()
    expect(toOptionalText(null)).toBeUndefined()
    expect(toOptionalText(' A-1 ')).toBe('A-1')
  })

  it('turns blank text into null for update requests', () => {
    expect(toNullableText('')).toBeNull()
    expect(toNullableText(' \t ')).toBeNull()
    expect(toNullableText(undefined)).toBeNull()
    expect(toNullableText(' A-1 ')).toBe('A-1')
  })

  it('keeps only the fields whose value changed', () => {
    expect(buildChangedFields({ a: 'x', b: null, c: 'z' }, { a: 'x', b: 'y', c: null })).toEqual({ b: 'y', c: null })
    expect(buildChangedFields({ a: 'x' }, { a: 'x' })).toEqual({})
  })
})
