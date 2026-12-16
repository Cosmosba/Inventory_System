import { createBrowserRouter, type RouteObject } from 'react-router'
import { MODULE_SECTIONS, type ModuleId } from '@/config/moduleRegistry'
import { ROUTE_PATHS } from '@/config/routePaths'
import { AssetDetailsPage, AssetListPage } from '@/features/assets'
import { ChangePasswordPage, LoginPage } from '@/features/auth'
import { DashboardPage } from '@/features/dashboard'
import { DepartmentDetailsPage, DepartmentListPage } from '@/features/departments'
import { EmployeeDetailsPage, EmployeeListPage } from '@/features/employees'
import { LocationDetailsPage, LocationListPage } from '@/features/locations'
import { AuthenticatedAppLayout } from '../layout/AuthenticatedAppLayout'
import { ModuleNotYetAvailablePage } from '../pages/ModuleNotYetAvailablePage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { RouteErrorPage } from '../pages/RouteErrorPage'
import { RedirectIfAuthenticated } from './guards/RedirectIfAuthenticated'
import { RequireAuthenticatedSession } from './guards/RequireAuthenticatedSession'
import { RequireModuleAccess } from './guards/RequireModuleAccess'
import type { AppRouteHandle } from './routeMetadata'

/**
 * Routes of implemented modules, nested under the module's path: an index
 * route (the module's main page) and any record pages. When a module is
 * built: add its routes here and set its status to 'available' in
 * src/config/moduleRegistry.ts. (The dashboard is registered separately below.)
 */
const MODULE_ROUTES: Partial<Record<ModuleId, RouteObject[]>> = {
  assets: [
    { index: true, element: <AssetListPage /> },
    {
      path: ':assetId',
      element: <AssetDetailsPage />,
      handle: { title: 'Asset details' } satisfies AppRouteHandle,
    },
  ],
  employees: [
    { index: true, element: <EmployeeListPage /> },
    {
      path: ':employeeId',
      element: <EmployeeDetailsPage />,
      handle: { title: 'Employee details' } satisfies AppRouteHandle,
    },
  ],
  departments: [
    { index: true, element: <DepartmentListPage /> },
    {
      path: ':departmentId',
      element: <DepartmentDetailsPage />,
      handle: { title: 'Department details' } satisfies AppRouteHandle,
    },
  ],
  locations: [
    { index: true, element: <LocationListPage /> },
    {
      path: ':locationId',
      element: <LocationDetailsPage />,
      handle: { title: 'Location details' } satisfies AppRouteHandle,
    },
  ],
}

/**
 * One route per module in the registry, guarded by the module's permission
 * requirement (which also covers the module's record pages).
 */
function buildModuleRoutes(): RouteObject[] {
  return MODULE_SECTIONS.flatMap((section) =>
    section.modules
      .filter((entry) => entry.id !== 'dashboard')
      .map((entry): RouteObject => {
        const routes = MODULE_ROUTES[entry.id]
        if (entry.status === 'available' && !routes) {
          throw new Error(`Module "${entry.id}" is marked available but has no routes in MODULE_ROUTES.`)
        }
        return {
          path: entry.path,
          element: <RequireModuleAccess moduleId={entry.id} />,
          handle: { title: entry.label, section: section.label } satisfies AppRouteHandle,
          children:
            entry.status === 'available' && routes
              ? routes
              : [{ index: true, element: <ModuleNotYetAvailablePage moduleId={entry.id} /> }],
        }
      }),
  )
}

export const appRoutes: RouteObject[] = [
  {
    errorElement: <RouteErrorPage />,
    children: [
      {
        element: <RedirectIfAuthenticated />,
        children: [{ path: ROUTE_PATHS.login, element: <LoginPage /> }],
      },
      {
        element: <RequireAuthenticatedSession allowPendingPasswordChange />,
        children: [{ path: ROUTE_PATHS.changePassword, element: <ChangePasswordPage /> }],
      },
      {
        element: <RequireAuthenticatedSession />,
        children: [
          {
            element: <AuthenticatedAppLayout />,
            children: [
              {
                path: ROUTE_PATHS.dashboard,
                element: <DashboardPage />,
                handle: { title: 'Dashboard', section: 'Overview' } satisfies AppRouteHandle,
              },
              ...buildModuleRoutes(),
              {
                path: '*',
                element: <NotFoundPage />,
                handle: { title: 'Page not found' } satisfies AppRouteHandle,
              },
            ],
          },
        ],
      },
    ],
  },
]

export const appRouter = createBrowserRouter(appRoutes)
