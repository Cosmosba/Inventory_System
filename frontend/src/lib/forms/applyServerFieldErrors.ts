import type { FieldValues, Path, UseFormSetError } from 'react-hook-form'
import { isApiError } from '@/lib/api/apiError'

/**
 * Copies backend validation errors (`errors: { field: [messages] }`) onto the
 * matching React Hook Form fields. Returns true if at least one field error was
 * applied, so the caller can skip a generic error banner.
 *
 * Only fields listed in `knownFields` are set: a backend field the form does
 * not render must still surface somewhere, so it is left to the caller's
 * form-level error.
 */
export function applyServerFieldErrors<TFieldValues extends FieldValues>(
  error: unknown,
  setError: UseFormSetError<TFieldValues>,
  knownFields: readonly Path<TFieldValues>[],
): boolean {
  if (!isApiError(error) || !error.fieldErrors) return false
  let applied = false
  for (const field of knownFields) {
    const message = error.fieldErrors[field]?.[0]
    if (message) {
      setError(field, { type: 'server', message })
      applied = true
    }
  }
  return applied
}
