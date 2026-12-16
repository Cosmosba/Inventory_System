import { useState } from 'react'
import { Building2, Plus } from 'lucide-react'
import { useNavigate } from 'react-router'
import { TableSearchInput } from '@/components/data-table/TableSearchInput'
import { EmptyState } from '@/components/feedback/EmptyState'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { RECORD_PATHS } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { useListQueryState } from '@/hooks/useListQueryState'
import { PAGE_SIZE_DEFAULT } from '@/lib/api/apiResponse.types'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { DepartmentFormDialog } from '../components/DepartmentFormDialog'
import { DepartmentTable } from '../components/DepartmentTable'
import { useDepartmentList } from '../hooks/useDepartmentList'
import type { Department } from '../types/department.types'

type DialogState = { mode: 'closed' } | { mode: 'create' } | { mode: 'edit'; department: Department }

/** /departments: search and page through departments; add and edit them with permission. */
export function DepartmentListPage() {
  const navigate = useNavigate()
  const { can } = usePermissions()
  const canCreate = can(PERMISSIONS.departmentsCreate)
  const canUpdate = can(PERMISSIONS.departmentsUpdate)
  const listState = useListQueryState()
  const query = useDepartmentList({ search: listState.search, page: listState.page, pageSize: PAGE_SIZE_DEFAULT })
  const [dialog, setDialog] = useState<DialogState>({ mode: 'closed' })

  const addButton = canCreate ? (
    <Button onClick={() => setDialog({ mode: 'create' })}>
      <Plus aria-hidden />
      Add department
    </Button>
  ) : null

  const emptyState = listState.search ? (
    <EmptyState
      title="No departments match your search"
      description={`Nothing matches “${listState.search}” in a department name or code.`}
      action={
        <Button variant="outline" onClick={listState.clearFilters}>
          Clear search
        </Button>
      }
    />
  ) : (
    <EmptyState
      icon={Building2}
      title="No departments yet"
      description={canCreate ? 'Add the first department to start organising employees and locations.' : undefined}
      action={addButton}
    />
  )

  return (
    <PageContainer width="wide">
      <PageHeader
        title="Departments"
        description="The organisation's departments, their codes and managers."
        actions={addButton}
      />
      <DepartmentTable
        query={query}
        toolbar={
          <TableSearchInput
            value={listState.search}
            onSearchChange={listState.setSearch}
            label="Search by name or code"
          />
        }
        emptyState={emptyState}
        onPageChange={listState.setPage}
        onEdit={canUpdate ? (department) => setDialog({ mode: 'edit', department }) : undefined}
      />
      <DepartmentFormDialog
        open={dialog.mode !== 'closed'}
        onOpenChange={(open) => {
          if (!open) setDialog({ mode: 'closed' })
        }}
        department={dialog.mode === 'edit' ? dialog.department : undefined}
        onSaved={(saved) => {
          if (dialog.mode === 'create') void navigate(RECORD_PATHS.department(saved.id))
        }}
      />
    </PageContainer>
  )
}
