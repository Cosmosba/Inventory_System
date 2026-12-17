import { UserCog, UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { TableSearchInput } from '@/components/data-table/TableSearchInput'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { MODULE_PAGE_PATHS } from '@/config/routePaths'
import { useListQueryState } from '@/hooks/useListQueryState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { UserAccountStatusFilter } from '../components/UserAccountStatusFilter'
import { UserAccountTable } from '../components/UserAccountTable'
import { useUserAccountPermissions } from '../hooks/useUserAccountPermissions'
import { useUserAccountList } from '../hooks/useUserAccountQueries'
import { USER_SEARCH_MAX_LENGTH } from '../rules/userAccountRules'
import { isUserAccountStatusFilterValue } from '../types/userAccount.types'

/** Filters accepted by GET /api/users besides search. */
const USER_ACCOUNT_FILTER_KEYS = ['status'] as const

/** /administration/users: the user account register, with search and a status filter. */
export function UserAccountListPage() {
  const permissions = useUserAccountPermissions()
  const listState = useListQueryState(USER_ACCOUNT_FILTER_KEYS)
  // An unknown status in the URL is treated as "all".
  const status = isUserAccountStatusFilterValue(listState.filters.status) ? listState.filters.status : ''
  const query = useUserAccountList({
    search: listState.search,
    status,
    page: listState.page,
    pageSize: PAGE_SIZE_DEFAULT,
  })

  const createButton = permissions.create ? (
    <Button asChild>
      <Link to={MODULE_PAGE_PATHS.newUserAccount}>
        <UserPlus aria-hidden />
        Create account
      </Link>
    </Button>
  ) : null

  const emptyState = listState.hasActiveFilters ? (
    <EmptyState
      title="No accounts match"
      description="No account matches the current search and filters. Search looks at usernames, email addresses and employee names."
      action={
        <Button variant="outline" onClick={listState.clearFilters}>
          Clear search and filters
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={UserCog}
      title="No user accounts yet"
      description={permissions.create ? 'Create an account for an employee so they can sign in.' : undefined}
      action={createButton}
    />
  )

  return (
    <PageContainer width="wide">
      <PageHeader
        title="User accounts"
        description="Sign-in accounts of employees. Find an account by username, email or employee name, and open it to reset its password or change its status."
        actions={createButton}
      />
      {permissions.createWithoutEmployeeAccess ? (
        <p className="text-sm text-muted-foreground">
          Creating an account also requires permission to view employees, to choose the employee it belongs to.
        </p>
      ) : null}
      <UserAccountTable
        query={query}
        toolbar={
          <>
            <TableSearchInput
              value={listState.search}
              onSearchChange={listState.setSearch}
              label="Search accounts"
              maxLength={USER_SEARCH_MAX_LENGTH}
            />
            <UserAccountStatusFilter
              value={status}
              onChange={(next) => listState.setFilter('status', next)}
              className="sm:w-44"
            />
          </>
        }
        emptyState={emptyState}
        onPageChange={listState.setPage}
      />
    </PageContainer>
  )
}
