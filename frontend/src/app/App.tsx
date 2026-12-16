import { RouterProvider } from 'react-router'
import { AppProviders } from './providers/AppProviders'
import { appRouter } from './router/appRouter'

/** Root component: providers around the router. Pages and layout live in the router. */
export function App() {
  return (
    <AppProviders>
      <RouterProvider router={appRouter} />
    </AppProviders>
  )
}
