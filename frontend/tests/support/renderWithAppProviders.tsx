import type { ReactElement } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { RouterProvider, createMemoryRouter } from 'react-router'
import { createAppQueryClient } from '@/app/providers/appQueryClient'
import { authQueryKeys } from '@/features/auth'
import type { CurrentUserSession } from '@/features/auth/types/auth.types'

interface RenderOptions {
  session: CurrentUserSession
  /** Route pattern the element is mounted at, e.g. "/employees/:employeeId". */
  path?: string
  /** The URL to open, e.g. "/employees?status=ACTIVE". */
  url?: string
}

/**
 * Renders an element with the app's real QueryClient (including its global
 * error handling) and a memory router, as a signed-in user.
 */
export function renderWithAppProviders(element: ReactElement, { session, path = '/', url = '/' }: RenderOptions) {
  const queryClient = createAppQueryClient()
  queryClient.setQueryData(authQueryKeys.currentUserSession, session)
  const router = createMemoryRouter(
    [
      { path, element },
      { path: '*', element: <p>Navigated elsewhere</p> },
    ],
    { initialEntries: [url] },
  )
  const user = userEvent.setup()
  const result = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return { ...result, queryClient, router, user }
}
