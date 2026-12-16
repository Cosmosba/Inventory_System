import { z } from 'zod'
import { buildChangedFields, toNullableText, toOptionalText } from '@/lib/forms/blankValueNormalization'
import type { CreateLocationRequest, Location, UpdateLocationRequest } from '../types/location.types'

/**
 * Location form, mirroring server/src/controllers/locationController.ts:
 * name 1–150 characters; building up to 100 and room up to 50 (both
 * optional); department optional. Text is trimmed, as the backend stores it.
 */
export const LOCATION_NAME_MAX_LENGTH = 150
export const LOCATION_BUILDING_MAX_LENGTH = 100
export const LOCATION_ROOM_MAX_LENGTH = 50

export const locationFormSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Enter the location name.')
    .max(LOCATION_NAME_MAX_LENGTH, `Use at most ${LOCATION_NAME_MAX_LENGTH} characters.`),
  building: z.string().trim().max(LOCATION_BUILDING_MAX_LENGTH, `Use at most ${LOCATION_BUILDING_MAX_LENGTH} characters.`),
  room: z.string().trim().max(LOCATION_ROOM_MAX_LENGTH, `Use at most ${LOCATION_ROOM_MAX_LENGTH} characters.`),
  /** Internal id of the department; '' for none. */
  departmentId: z.string(),
})

export type LocationFormValues = z.infer<typeof locationFormSchema>

export const LOCATION_FORM_FIELDS = ['name', 'building', 'room', 'departmentId'] as const

export function getLocationFormDefaults(location?: Location): LocationFormValues {
  return {
    name: location?.name ?? '',
    building: location?.building ?? '',
    room: location?.room ?? '',
    departmentId: location?.departmentId ?? '',
  }
}

/** Create body: empty optional fields are left out (the backend would otherwise store ''). */
export function toCreateLocationRequest(values: LocationFormValues): CreateLocationRequest {
  const building = toOptionalText(values.building)
  const room = toOptionalText(values.room)
  return {
    name: values.name,
    ...(building ? { building } : {}),
    ...(room ? { room } : {}),
    ...(values.departmentId ? { departmentId: values.departmentId } : {}),
  }
}

/** Update body with only what changed; a cleared field is sent as null. Empty means nothing to save. */
export function toUpdateLocationRequest(location: Location, values: LocationFormValues): UpdateLocationRequest {
  return buildChangedFields<Required<UpdateLocationRequest>>(
    {
      name: location.name,
      building: location.building,
      room: location.room,
      departmentId: location.departmentId,
    },
    {
      name: values.name,
      building: toNullableText(values.building),
      room: toNullableText(values.room),
      departmentId: values.departmentId || null,
    },
  )
}
