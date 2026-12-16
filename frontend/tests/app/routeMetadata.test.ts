import { describe, expect, it } from 'vitest'
import { buildRouteMetadata } from '@/app/router/routeMetadata'

describe('route metadata', () => {
  it('builds section and title for a module page', () => {
    expect(
      buildRouteMetadata([
        { pathname: '/', handle: undefined },
        { pathname: '/departments', handle: { title: 'Departments', section: 'Organisation' } },
        { pathname: '/departments/', handle: undefined },
      ]),
    ).toEqual({
      title: 'Departments',
      breadcrumbs: [{ label: 'Organisation' }, { label: 'Departments' }],
    })
  })

  it('links the parent page from a record page', () => {
    expect(
      buildRouteMetadata([
        { pathname: '/departments', handle: { title: 'Departments', section: 'Organisation' } },
        { pathname: '/departments/d-1', handle: { title: 'Department details' } },
      ]),
    ).toEqual({
      title: 'Department details',
      breadcrumbs: [
        { label: 'Organisation' },
        { label: 'Departments', path: '/departments' },
        { label: 'Department details' },
      ],
    })
  })

  it('has no breadcrumbs without titled routes', () => {
    expect(buildRouteMetadata([{ pathname: '/', handle: undefined }])).toEqual({ title: undefined, breadcrumbs: [] })
  })
})
