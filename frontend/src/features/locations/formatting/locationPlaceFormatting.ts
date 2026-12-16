import type { Location } from '../types/location.types'

/** "Block A · Room 12" from the optional building and room; '' when neither is recorded. */
export function formatLocationPlace(location: Pick<Location, 'building' | 'room'>): string {
  return [location.building, location.room].filter(Boolean).join(' · ')
}
