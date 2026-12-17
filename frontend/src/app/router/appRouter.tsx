import { createBrowserRouter, type RouteObject } from 'react-router'
import { MODULE_SECTIONS, type ModuleId } from '@/config/moduleRegistry'
import { ROUTE_PATHS } from '@/config/routePaths'
import {
  AssetDetailsPage,
  AssetListPage,
  type AssetAssignmentSectionRenderer,
  type AssetMaintenanceSectionRenderer,
} from '@/features/assets'
import { AssetAssignmentSection, AssignmentDetailsPage, AssignmentListPage } from '@/features/assignments'
import { ChangePasswordPage, LoginPage } from '@/features/auth'
import { DashboardPage } from '@/features/dashboard'
import { DepartmentDetailsPage, DepartmentListPage } from '@/features/departments'
import { EmployeeDetailsPage, EmployeeListPage } from '@/features/employees'
import { LocationDetailsPage, LocationListPage } from '@/features/locations'
import { AssetMaintenanceSection, MaintenanceDetailsPage, MaintenanceListPage } from '@/features/maintenance'
import {
  EditPurchasePage,
  NewPurchasePage,
  PurchaseDetailsPage,
  PurchaseListPage,
  ReceivePurchasePage,
} from '@/features/purchasing'
import { ImportBatchDetailsPage, ImportBatchListPage, NewImportPage } from '@/features/imports'
import { ReportCatalogPage, ReportPage } from '@/features/reports'
import { StockItemDetailsPage, StockListPage, StockMovementsPage } from '@/features/stock'
import { NewUserAccountPage, UserAccountDetailsPage, UserAccountListPage } from '@/features/users'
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
/**
 * The asset page shows the complete assignment history and the assign and
 * return actions from the assignments feature (the assets feature does not
 * depend on it).
 */
const renderAssetAssignmentSection: AssetAssignmentSectionRenderer = (asset, fallback) => (
  <AssetAssignmentSection asset={asset} fallback={fallback} />
)

/** The asset page also shows the asset's maintenance history and the "report maintenance" action. */
const renderAssetMaintenanceSection: AssetMaintenanceSectionRenderer = (asset) => <AssetMaintenanceSection asset={asset} />

const MODULE_ROUTES: Partial<Record<ModuleId, RouteObject[]>> = {
  assets: [
    { index: true, element: <AssetListPage /> },
    {
      path: ':assetId',
      element: (
        <AssetDetailsPage
          renderAssignmentSection={renderAssetAssignmentSection}
          renderMaintenanceSection={renderAssetMaintenanceSection}
        />
      ),
      handle: { title: 'Asset details' } satisfies AppRouteHandle,
    },
  ],
  assignments: [
    { index: true, element: <AssignmentListPage /> },
    {
      path: ':assignmentId',
      element: <AssignmentDetailsPage />,
      handle: { title: 'Assignment details' } satisfies AppRouteHandle,
    },
  ],
  maintenance: [
    { index: true, element: <MaintenanceListPage /> },
    {
      path: ':maintenanceId',
      element: <MaintenanceDetailsPage />,
      handle: { title: 'Maintenance record' } satisfies AppRouteHandle,
    },
  ],
  stock: [
    { index: true, element: <StockListPage /> },
    {
      path: 'movements',
      element: <StockMovementsPage />,
      handle: { title: 'Stock movements' } satisfies AppRouteHandle,
    },
    {
      path: ':stockItemId',
      element: <StockItemDetailsPage />,
      handle: { title: 'Stock item' } satisfies AppRouteHandle,
    },
  ],
  purchasing: [
    { index: true, element: <PurchaseListPage /> },
    {
      path: 'new',
      element: <NewPurchasePage />,
      handle: { title: 'New purchase' } satisfies AppRouteHandle,
    },
    {
      path: ':purchaseId',
      element: <PurchaseDetailsPage />,
      handle: { title: 'Purchase details' } satisfies AppRouteHandle,
    },
    {
      path: ':purchaseId/edit',
      element: <EditPurchasePage />,
      handle: { title: 'Edit purchase' } satisfies AppRouteHandle,
    },
    {
      path: ':purchaseId/receive',
      element: <ReceivePurchasePage />,
      handle: { title: 'Receive items' } satisfies AppRouteHandle,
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
  imports: [
    { index: true, element: <ImportBatchListPage /> },
    {
      path: 'new',
      element: <NewImportPage />,
      handle: { title: 'New import' } satisfies AppRouteHandle,
    },
    {
      path: ':batchId',
      element: <ImportBatchDetailsPage />,
      handle: { title: 'Import batch' } satisfies AppRouteHandle,
    },
  ],
  reports: [
    { index: true, element: <ReportCatalogPage /> },
    {
      path: ':reportId',
      element: <ReportPage />,
      handle: { title: 'Report' } satisfies AppRouteHandle,
    },
  ],
  userAccounts: [
    { index: true, element: <UserAccountListPage /> },
    {
      path: 'new',
      element: <NewUserAccountPage />,
      handle: { title: 'Create user account' } satisfies AppRouteHandle,
    },
    {
      path: ':userId',
      element: <UserAccountDetailsPage />,
      handle: { title: 'User account' } satisfies AppRouteHandle,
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
