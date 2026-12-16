// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { EmployeeNumberValue } from '@/features/employees/components/EmployeeNumberValue'
import { EmployeeStatusBadge } from '@/features/employees/components/EmployeeStatusBadge'
import { EMPLOYEE_STATUSES } from '@/features/employees/types/employee.types'

describe('employee status badge', () => {
  it.each([
    ['ACTIVE', 'Active'],
    ['INACTIVE', 'Inactive'],
    ['TRANSFERRED', 'Transferred'],
    ['TERMINATED', 'Terminated'],
  ] as const)('shows %s as "%s"', (status, label) => {
    render(<EmployeeStatusBadge status={status} />)
    expect(screen.getByText(label)).toBeTruthy()
  })

  it('covers exactly the backend EmployeeStatus values', () => {
    expect(EMPLOYEE_STATUSES).toEqual(['ACTIVE', 'INACTIVE', 'TRANSFERRED', 'TERMINATED'])
  })

  it('gives every status a distinct colour', () => {
    const classes = EMPLOYEE_STATUSES.map((status) => {
      const { container } = render(<EmployeeStatusBadge status={status} />)
      return (container.firstElementChild as HTMLElement).className
    })
    expect(new Set(classes).size).toBe(EMPLOYEE_STATUSES.length)
  })
})

describe('employee number display', () => {
  it('shows "Not assigned" when there is no official number', () => {
    render(<EmployeeNumberValue employeeNumber={null} />)
    expect(screen.getByText('Not assigned')).toBeTruthy()
  })

  it('shows the number when there is one', () => {
    render(<EmployeeNumberValue employeeNumber="GH-0042" />)
    expect(screen.getByText('GH-0042')).toBeTruthy()
  })
})
