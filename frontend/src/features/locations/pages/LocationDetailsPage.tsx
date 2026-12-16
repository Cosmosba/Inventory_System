import { useState } from 'react'
import { ArrowRight, Pencil } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { DetailList } from '@/components/data-display/DetailList'
import { RecordLoadState } from '@/components/feedback/RecordLoadState'
import { BackLink } from '@/components/layout/BackLink'
import { PageContainer } from '@/components/layout/PageContainer'
import { PageHeader } from '@/components/layout/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { RECORD_PATHS, ROUTE_PATHS, buildFilteredListPath } from '@/config/routePaths'
import { usePermissions } from '@/features/auth'
import { formatDateTime } from '@/lib/formatting/dateFormatting'
import { PERMISSIONS } from '@/lib/permissions/permissionNames'
import { LocationFormDialog } from '../components/LocationFormDialog'
import { formatLocationPlace } from '../formatting/locationPlaceFormatting'
import { useLocationDetails } from '../hooks/useLocationDetails'

const numberFormat = new Intl.NumberFormat()

/** /locations/:locationId */
export function LocationDetailsPage() {
  const { locationId = '' } = useParams()
  const { can } = usePermissions()
  const query = useLocationDetails(locationId)
  const [isEditing, setIsEditing] = useState(false)
  const location = query.data

  return (
    <PageContainer>
      <BackLink to={ROUTE_PATHS.locations} label="All locations" />
      {!location ? (
        <RecordLoadState
          query={query}
          recordLabel="location"
          backPath={ROUTE_PATHS.locations}
          backLabel="Back to locations"
        />
      ) : (
        <>
          <PageHeader
            title={location.name}
            description={formatLocationPlace(location) || undefined}
            actions={
              can(PERMISSIONS.locationsUpdate) ? (
                <Button variant="outline" onClick={() => setIsEditing(true)}>
                  <Pencil aria-hidden />
                  Edit location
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
                    { label: 'Name', value: location.name },
                    {
                      label: 'Department',
                      value: location.department ? (
                        can(PERMISSIONS.departmentsView) ? (
                          <Link
                            to={RECORD_PATHS.department(location.department.id)}
                            className="font-medium text-primary hover:underline"
                          >
                            {location.department.name}
                          </Link>
                        ) : (
                          location.department.name
                        )
                      ) : null,
                      emptyText: 'None',
                    },
                    { label: 'Building', value: location.building },
                    { label: 'Room', value: location.room },
                    { label: 'Last updated', value: formatDateTime(location.updatedAt) },
                    { label: 'Created', value: formatDateTime(location.createdAt) },
                  ]}
                />
              </CardContent>
            </Card>
            <Card>
              <CardHeader>
                <CardTitle>Related records</CardTitle>
                <CardDescription>Records currently recorded at this location.</CardDescription>
              </CardHeader>
              <CardContent>
                <DetailList
                  columns={1}
                  items={[
                    { label: 'Employees', value: numberFormat.format(location._count.employees) },
                    {
                      label: 'Assets',
                      value: (
                        <span className="flex items-center justify-between gap-3">
                          {numberFormat.format(location._count.assets)}
                          {can(PERMISSIONS.assetsView) && location._count.assets > 0 ? (
                            <Link
                              to={buildFilteredListPath(ROUTE_PATHS.assets, { locationId: location.id })}
                              className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                              aria-label="View assets at this location"
                            >
                              View
                              <ArrowRight className="size-4" aria-hidden />
                            </Link>
                          ) : null}
                        </span>
                      ),
                    },
                  ]}
                />
              </CardContent>
            </Card>
          </div>
          <LocationFormDialog open={isEditing} onOpenChange={setIsEditing} location={location} />
        </>
      )}
    </PageContainer>
  )
}
