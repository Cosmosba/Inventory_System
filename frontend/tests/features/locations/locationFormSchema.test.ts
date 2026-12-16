import { describe, expect, it } from 'vitest'
import {
  getLocationFormDefaults,
  locationFormSchema,
  toCreateLocationRequest,
  toUpdateLocationRequest,
} from '@/features/locations/schemas/locationFormSchema'
import type { Location } from '@/features/locations/types/location.types'

const LOCATION: Location = {
  id: 'loc-1',
  name: 'Server Room',
  building: 'Block A',
  room: '12',
  departmentId: 'dept-1',
  department: { id: 'dept-1', name: 'IT' },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const errorsFor = (values: Record<string, string>) =>
  locationFormSchema
    .safeParse({ name: 'Store', building: '', room: '', departmentId: '', ...values })
    .error?.issues.map((issue) => `${String(issue.path[0])}: ${issue.message}`)

describe('location form validation', () => {
  it('requires only the name', () => {
    expect(errorsFor({})).toBeUndefined()
    expect(errorsFor({ name: ' ' })).toEqual(['name: Enter the location name.'])
  })

  it('applies the backend length limits', () => {
    expect(errorsFor({ name: 'x'.repeat(151), building: 'x'.repeat(101), room: 'x'.repeat(51) })).toEqual([
      'name: Use at most 150 characters.',
      'building: Use at most 100 characters.',
      'room: Use at most 50 characters.',
    ])
  })
})

describe('location requests', () => {
  it('omits empty optional fields on create', () => {
    const values = locationFormSchema.parse({ name: ' Store ', building: '  ', room: '', departmentId: '' })
    expect(toCreateLocationRequest(values)).toEqual({ name: 'Store' })
  })

  it('updates only changed fields and clears with null', () => {
    const defaults = getLocationFormDefaults(LOCATION)
    expect(toUpdateLocationRequest(LOCATION, defaults)).toEqual({})
    expect(toUpdateLocationRequest(LOCATION, { ...defaults, room: '', departmentId: '' })).toEqual({
      room: null,
      departmentId: null,
    })
    expect(toUpdateLocationRequest(LOCATION, { ...defaults, building: 'Block B' })).toEqual({ building: 'Block B' })
  })
})
