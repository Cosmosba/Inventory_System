import { useMemo, type ReactNode } from 'react'
import { Link } from 'react-router'
import type { DataTableColumn } from '@/components/data-table/DataTable'
import { PaginatedDataTable, type PaginatedListQuery } from '@/components/data-table/PaginatedDataTable'
import { RECORD_PATHS } from '@/config/routePaths'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { formatPersonNameLastFirst } from '@/lib/formatting/personNameFormatting'
import { formatRoleNames } from '../rules/userAccountRules'
import type { UserAccountListItem } from '../types/userAccount.types'
import { UserAccountStatusBadge } from './UserAccountStatusBadge'

interface UserAccountTableProps {
  query: PaginatedListQuery<UserAccountListItem>
  toolbar: ReactNode
  emptyState: ReactNode
  onPageChange: (page: number) => void
}

const none = <span className="text-muted-foreground">—</span>

/** The account register. Actions are on each account's page, where their consequences are explained. */
export function UserAccountTable({ query, toolbar, emptyState, onPageChange }: UserAccountTableProps) {
  const columns = useMemo<DataTableColumn<UserAccountListItem>[]>(
    () => [
      {
        id: 'username',
        header: 'Account',
        cell: (account) => (
          <div className="min-w-0 max-w-64">
            <Link
              to={RECORD_PATHS.userAccount(account.id)}
              className="font-medium text-foreground hover:text-primary hover:underline"
            >
              {account.username}
            </Link>
            <p className="truncate text-xs text-muted-foreground">{account.email}</p>
          </div>
        ),
      },
      {
        id: 'employee',
        header: 'Employee',
        className: 'hidden md:table-cell',
        cell: (account) => (account.employee ? formatPersonNameLastFirst(account.employee) : none),
      },
      {
        id: 'roles',
        header: 'Role',
        className: 'hidden lg:table-cell',
        cell: (account) => formatRoleNames(account.roles) || none,
      },
      {
        id: 'status',
        header: 'Status',
        cell: (account) => (
          <div className="flex flex-col items-start gap-1">
            <UserAccountStatusBadge isActive={account.isActive} />
            {account.mustChangePassword ? (
              <span className="text-xs text-muted-foreground">Temporary password</span>
            ) : null}
          </div>
        ),
      },
      {
        id: 'lastLogin',
        header: 'Last sign-in',
        className: 'hidden xl:table-cell',
        cell: (account) => (account.lastLoginAt ? formatDateTime(account.lastLoginAt) : <span className="text-muted-foreground">Never</span>),
      },
      {
        id: 'created',
        header: 'Created',
        className: 'hidden xl:table-cell',
        cell: (account) => formatDateTime(account.createdAt),
      },
    ],
    [],
  )

  return (
    <PaginatedDataTable
      query={query}
      columns={columns}
      getRowId={(account) => account.id}
      caption="User accounts"
      toolbar={toolbar}
      emptyState={emptyState}
      onPageChange={onPageChange}
    />
  )
}
