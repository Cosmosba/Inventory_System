import { useState } from 'react'
import { Pencil } from 'lucide-react'
import { useParams } from 'react-router'
import { DetailList } from '@/components/data-display/DetailList'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ROUTE_PATHS } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { DepartmentFormDialog } from '../components/DepartmentFormDialog'
import { DepartmentManagerName } from '../components/DepartmentManagerName'
import { DepartmentRelatedRecords } from '../components/DepartmentRelatedRecords'
import { useDepartmentDetails } from '../hooks/useDepartmentDetails'

/** /departments/:departmentId */
export function DepartmentDetailsPage() {
  const { departmentId = '' } = useParams()
  const { can } = usePermissions()
  const query = useDepartmentDetails(departmentId)
  const [isEditing, setIsEditing] = useState(false)
  const department = query.data

  return (
    <PageContainer>
      <BackLink to={ROUTE_PATHS.departments} label="All departments" />
      {!department ? (
        <RecordLoadState
          query={query}
          recordLabel="department"
          backPath={ROUTE_PATHS.departments}
          backLabel="Back to departments"
        />
      ) : (
        <>
          <PageHeader
            title={department.name}
            description={
              <>
                Department code <span className="font-mono font-medium text-foreground">{department.code}</span>
              </>
            }
            actions={
              can(PERMISSIONS.departmentsUpdate) ? (
                <Button variant="outline" onClick={() => setIsEditing(true)}>
                  <Pencil aria-hidden />
                  Edit department
                </Button>
              ) : null
            }
          />
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader>
                <CardTitle>Details</CardTitle>
              </CardHeader>
              <CardContent>
                <DetailList
                  items={[
                    { label: 'Name', value: department.name },
                    { label: 'Code', value: <span className="font-mono">{department.code}</span> },
                    {
                      label: 'Manager',
                      value: department.manager ? <DepartmentManagerName manager={department.manager} /> : null,
                      emptyText: 'Not assigned',
                    },
                    { label: 'Last updated', value: formatDateTime(department.updatedAt) },
                    { label: 'Created', value: formatDateTime(department.createdAt) },
                  ]}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Related records</CardTitle>
                <CardDescription>Records currently linked to this department.</CardDescription>
              </CardHeader>
              <CardContent>
                <DepartmentRelatedRecords department={department} />
              </CardContent>
            </Card>
          </div>
          <DepartmentFormDialog open={isEditing} onOpenChange={setIsEditing} department={department} />
        </>
      )}
    </PageContainer>
  )
}
