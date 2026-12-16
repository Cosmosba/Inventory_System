// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { ApiError } from '@/lib/api/apiError'

interface Row {
  id: string
  name: string
}

const columns: DataTableColumn<Row>[] = [{ id: 'name', header: 'Name', cell: (row) => row.name }]

function queryState(overrides: Partial<PaginatedListQuery<Row>>): PaginatedListQuery<Row> {
  return {
    data: undefined,
    error: null,
    isPending: false,
    isError: false,
    isFetching: false,
    isPlaceholderData: false,
    refetch: vi.fn(),
    ...overrides,
  }
}

function renderTable(query: PaginatedListQuery<Row>, onPageChange = vi.fn()) {
  render(
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(row) => row.id}
      caption="Things"
      emptyState={<p>Nothing here</p>}
      onPageChange={onPageChange}
    />,
  )
  return { onPageChange }
}

describe('PaginatedDataTable', () => {
  it('shows a loading table while the first page loads', () => {
    renderTable(queryState({ isPending: true, isFetching: true }))
    expect(screen.getByRole('table')).toBeTruthy()
    expect(document.querySelector('tbody[aria-busy="true"]')).not.toBeNull()
    expect(screen.queryByText('Nothing here')).toBeNull()
  })

  it('shows rows and the backend totals', () => {
    renderTable(
      queryState({ data: { items: [{ id: '1', name: 'Alpha' }], total: 41, page: 3, pageSize: 20, totalPages: 3 } }),
    )
    expect(screen.getByText('Alpha')).toBeTruthy()
    expect(screen.getByText('Showing 41–41 of 41')).toBeTruthy()
  })

  it('shows the empty state for an empty result', () => {
    renderTable(queryState({ data: { items: [], total: 0, page: 1, pageSize: 20, totalPages: 0 } }))
    expect(screen.getByText('Nothing here')).toBeTruthy()
    expect(screen.getByText('No results')).toBeTruthy()
  })

  it('shows a readable error with a retry when the list cannot be loaded', async () => {
    const refetch = vi.fn()
    renderTable(
      queryState({
        isError: true,
        error: new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'The server could not be reached.' }),
        refetch,
      }),
    )
    expect(screen.getByText('The list could not be loaded')).toBeTruthy()
    expect(screen.getByText(/Check your network connection/)).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalled()
  })

  it('offers the first page when the URL points past the last page', async () => {
    const { onPageChange } = renderTable(
      queryState({ data: { items: [], total: 5, page: 9, pageSize: 20, totalPages: 1 } }),
    )
    expect(screen.getByText('This page has no records')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Go to the first page' }))
    expect(onPageChange).toHaveBeenCalledWith(1)
  })
})
