import { toast } from 'sonner'
import { FormDialog } from '@/components/forms/FormDialog'
import { useCreateLocation, useUpdateLocation } from '../hooks/useSaveLocation'
import {
  toCreateLocationRequest,
  toUpdateLocationRequest,
  type LocationFormValues,
} from '../schemas/locationFormSchema'
import type { Location, LocationDetails } from '../types/location.types'
import { LocationForm } from './LocationForm'

interface LocationFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Edit this location; create a new one when absent. */
  location?: Location
  onSaved?: (location: LocationDetails) => void
}

/** Create or edit a location in a dialog. */
export function LocationFormDialog({ open, onOpenChange, location, onSaved }: LocationFormDialogProps) {
  const createMutation = useCreateLocation()
  const updateMutation = useUpdateLocation(location?.id ?? '')
  const isPending = createMutation.isPending || updateMutation.isPending

  async function save(values: LocationFormValues) {
    let saved: LocationDetails
    if (location) {
      const changes = toUpdateLocationRequest(location, values)
      if (Object.keys(changes).length === 0) {
        toast.info('No changes to save.')
        onOpenChange(false)
        return
      }
      saved = await updateMutation.mutateAsync(changes)
      toast.success('Location updated', { description: saved.name })
    } else {
      saved = await createMutation.mutateAsync(toCreateLocationRequest(values))
      toast.success('Location created', { description: saved.name })
    }
    onOpenChange(false)
    onSaved?.(saved)
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      isPending={isPending}
      title={location ? 'Edit location' : 'Add location'}
      description={
        location
          ? `Change the details of ${location.name}. Employees and assets at this location are not affected.`
          : 'A physical place where employees work or assets are kept.'
      }
    >
      <LocationForm location={location} onSubmit={save} onCancel={() => onOpenChange(false)} isPending={isPending} />
    </FormDialog>
  )
}
