import type { Assignment } from '@/features/assignments/types/assignment.types'

/**
 * Assignment records shaped like the responses of /api/assignments
 * (ASSIGNMENT_SELECT in server/src/services/assignmentService.ts).
 * Fixtures for MOCKED tests only.
 */
export const OPEN_ASSIGNMENT: Assignment = {
  id: 'asg-open-1',
  assetId: 'asset-internal-2',
  employeeId: 'emp-1',
  departmentId: 'dept-1',
  locationId: null,
  assignedAt: '2026-02-01T09:30:00.000Z',
  returnedAt: null,
  notes: 'For the VM cluster',
  assignedByUserId: 'user-1',
  returnedByUserId: null,
  expectedReturnDate: null,
  returnCondition: null,
  returnNotes: null,
  createdAt: '2026-02-01T09:30:00.000Z',
  asset: {
    id: 'asset-internal-2',
    assetTag: 'SVR-2025-0003',
    name: 'emP-VMHOST01',
    status: 'ASSIGNED',
    condition: 'FAIR',
    category: { id: 'cat-servers', name: 'Servers' },
  },
  employee: { id: 'emp-1', firstName: 'Ama', lastName: 'Mensah', employeeNumber: 'GH-0042', status: 'ACTIVE' },
  department: { id: 'dept-1', name: 'Information Technology', code: 'IT' },
  location: null,
  assignedBy: { id: 'user-1', username: 'it.officer' },
  returnedBy: null,
}

/** Returned in good condition, by an employee who has since left. */
export const RETURNED_ASSIGNMENT: Assignment = {
  ...OPEN_ASSIGNMENT,
  id: 'asg-returned-1',
  employeeId: 'emp-2',
  departmentId: 'dept-2',
  assignedAt: '2025-01-05T10:00:00.000Z',
  returnedAt: '2025-06-30T15:00:00.000Z',
  notes: null,
  returnedByUserId: 'user-1',
  returnCondition: 'GOOD',
  returnNotes: 'Charger missing',
  employee: { id: 'emp-2', firstName: 'Kofi', lastName: 'Asare', employeeNumber: null, status: 'TERMINATED' },
  department: { id: 'dept-2', name: 'Finance', code: 'FIN' },
  returnedBy: { id: 'user-1', username: 'it.officer' },
}

/** An open laptop assignment whose expected return date has passed. */
export const OVERDUE_ASSIGNMENT: Assignment = {
  ...OPEN_ASSIGNMENT,
  id: 'asg-overdue-1',
  assetId: 'asset-internal-1',
  expectedReturnDate: '2026-01-15T00:00:00.000Z',
  location: { id: 'loc-1', name: 'Head Office', building: 'Main', room: '101' },
  locationId: 'loc-1',
  asset: {
    id: 'asset-internal-1',
    assetTag: 'LAP-2024-0001',
    name: 'emP-LAP001',
    status: 'ASSIGNED',
    condition: 'GOOD',
    category: { id: 'cat-laptops', name: 'Laptops' },
  },
}

/** A GET /api/employees record for the active-employee picker. */
export const ACTIVE_EMPLOYEE_RECORD = {
  id: 'emp-3',
  firstName: 'Esi',
  lastName: 'Owusu',
  employeeNumber: 'GH-0100',
  email: 'esi.owusu@example.org',
  status: 'ACTIVE',
  department: { id: 'dept-1', name: 'Information Technology', code: 'IT' },
}
