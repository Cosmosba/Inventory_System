// @vitest-environment jsdom
import { screen, waitFor, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { AssignmentDetailsPage } from '@/features/assignments'
import { failure, stubApi, success, type RecordedApiRequest, type StubbedApiResponse } from '../../support/apiFetchStub'
import { OPEN_ASSIGNMENT, OVERDUE_ASSIGNMENT, RETURNED_ASSIGNMENT } from '../../support/assignmentFixtures'
import { renderWithAppProviders } from '../../support/renderWithAppProviders'
import { ADMIN_SESSION, ASSIGNMENT_VIEWER_SESSION } from '../../support/sessionFixtures'
import type { Assignment } from '@/features/assignments/types/assignment.types'

/** Component tests with a MOCKED API (fetch stub), not the real backend. */

function detailsApi(assignment: Assignment, onReturn?: () => StubbedApiResponse): RecordedApiRequest[] {
  return stubApi((request) => {
    if (request.method === 'GET' && request.path === `/assignments/${assignment.id}`) return success({ assignment })
    if (request.method === 'POST' && request.path === `/assignments/${assignment.id}/return`) return onReturn?.()
    return undefined
  })
}

const renderDetails = (assignment: Assignment, session = ADMIN_SESSION) =>
  renderWithAppProviders(<AssignmentDetailsPage />, {
    session,
    path: '/assignments/:assignmentId',
    url: `/assignments/${assignment.id}`,
  })

const returned: Assignment = {
  ...OPEN_ASSIGNMENT,
  returnedAt: '2026-03-01T12:00:00.000Z',
  returnCondition: 'POOR',
  returnNotes: 'Fan noise',
  returnedBy: { id: 'user-1', username: 'it.officer' },
  asset: { ...OPEN_ASSIGNMENT.asset, status: 'AVAILABLE', condition: 'POOR' },
}

describe('assignment details (mocked API)', () => {
  it('shows asset, employee recipient, department snapshot and assignment details', async () => {
    detailsApi(OVERDUE_ASSIGNMENT)
    renderDetails(OVERDUE_ASSIGNMENT)
    expect(await screen.findByRole('heading', { level: 1, name: 'Assignment of LAP-2024-0001' })).toBeTruthy()
    expect(screen.getAllByText('Overdue').length).toBeGreaterThan(0)
    expect(screen.getByText('Department at assignment').nextSibling?.textContent).toBe('Information Technology')
    expect(screen.getByText('Location').nextSibling?.textContent).toBe('Head Office · Main · 101')
    expect(screen.getByText('Recorded by').nextSibling?.textContent).toBe('it.officer')
    expect(screen.getByText('Not yet returned.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'LAP-2024-0001' }).getAttribute('href')).toBe('/assets/asset-internal-1')
  })

  it('shows the return of a completed assignment and offers no return', async () => {
    detailsApi(RETURNED_ASSIGNMENT)
    renderDetails(RETURNED_ASSIGNMENT)
    await screen.findByRole('heading', { level: 1 })
    expect(screen.getByText('Return recorded by').nextSibling?.textContent).toBe('it.officer')
    expect(screen.getByText('Return notes').nextSibling?.textContent).toBe('Charger missing')
    expect(screen.getByText('(Terminated)')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Return asset' })).toBeNull()
  })

  it('reports a missing assignment', async () => {
    stubApi(() => failure(404, 'Assignment not found'))
    renderDetails(OPEN_ASSIGNMENT)
    expect(await screen.findByText(/could not be found|not found/i)).toBeTruthy()
  })

  it('hides return from a user without assignments.return', async () => {
    detailsApi(OPEN_ASSIGNMENT)
    renderDetails(OPEN_ASSIGNMENT, ASSIGNMENT_VIEWER_SESSION)
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('button', { name: 'Return asset' })).toBeNull()
    // Without assets.view the tag is not linked.
    expect(screen.queryByRole('link', { name: 'SVR-2025-0003' })).toBeNull()
  })
})

describe('returning an asset (mocked API)', () => {
  async function openReturn(onReturn: () => StubbedApiResponse) {
    const requests = detailsApi(OPEN_ASSIGNMENT, onReturn)
    const view = renderDetails(OPEN_ASSIGNMENT)
    await view.user.click(await screen.findByRole('button', { name: 'Return asset' }))
    const dialog = await screen.findByRole('dialog', { name: 'Return asset' })
    return { ...view, requests, dialog }
  }

  it('asks for confirmation before returning and sends the condition and notes', async () => {
    const { user, requests, dialog } = await openReturn(() => success({ assignment: returned }))
    // The condition starts at the asset's current condition.
    expect(within(dialog).getByRole('combobox', { name: 'Condition on return' }).textContent).toContain('Fair')
    await user.click(within(dialog).getByRole('combobox', { name: 'Condition on return' }))
    await user.click(await screen.findByRole('option', { name: 'Poor' }))
    await user.type(within(dialog).getByRole('textbox', { name: /Return notes/ }), 'Fan noise')
    await user.click(within(dialog).getByRole('button', { name: 'Review return' }))
    const review = await screen.findByRole('dialog', { name: 'Confirm the return' })
    expect(within(review).getByText('Now, when you confirm')).toBeTruthy()
    expect(within(review).getByText('Fan noise')).toBeTruthy()
    // Nothing has been sent yet.
    expect(requests.some((request) => request.method === 'POST')).toBe(false)
    await user.click(within(review).getByRole('button', { name: 'Confirm return' }))
    await waitFor(() => expect(requests.some((request) => request.method === 'POST')).toBe(true))
    expect(requests.find((request) => request.method === 'POST')!.body).toEqual({
      returnCondition: 'POOR',
      returnNotes: 'Fan noise',
    })
    // The assignment is reloaded after the return.
    await waitFor(() =>
      expect(requests.filter((request) => request.method === 'GET' && request.path === '/assignments/asg-open-1').length).toBeGreaterThan(1),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('can go back from the review without returning', async () => {
    const { user, requests, dialog } = await openReturn(() => success({ assignment: returned }))
    await user.click(within(dialog).getByRole('button', { name: 'Review return' }))
    const review = await screen.findByRole('dialog', { name: 'Confirm the return' })
    await user.click(within(review).getByRole('button', { name: 'Back' }))
    expect(await screen.findByRole('dialog', { name: 'Return asset' })).toBeTruthy()
    expect(requests.some((request) => request.method === 'POST')).toBe(false)
  })

  it('shows a rejected return and keeps the dialog open', async () => {
    const { user, dialog } = await openReturn(() => failure(409, 'Assignment has already been returned'))
    await user.click(within(dialog).getByRole('button', { name: 'Review return' }))
    await user.click(await screen.findByRole('button', { name: 'Confirm return' }))
    const details = await screen.findByRole('dialog', { name: 'Return asset' })
    expect(await within(details).findByText('Assignment has already been returned')).toBeTruthy()
  })
})
