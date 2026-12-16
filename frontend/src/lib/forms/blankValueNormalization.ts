/**
 * Converting form text into request values. Forms hold '' for an empty input;
 * the backend expects an optional field to be omitted (create) or null
 * (update, to clear it), never an empty string.
 */

/** Trimmed text, or undefined when blank. For optional fields on create requests. */
export function toOptionalText(value: string | null | undefined): string | undefined {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? undefined : trimmed
}

/** Trimmed text, or null when blank. For clearable fields on update requests. */
export function toNullableText(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? null : trimmed
}

/**
 * Builds a PATCH body containing only the fields whose normalized value
 * differs from the record's current value. Fields that were not changed are
 * left out, so the update never overwrites them.
 */
export function buildChangedFields<TBody extends Record<string, unknown>>(
  current: TBody,
  next: TBody,
): Partial<TBody> {
  const changes: Partial<TBody> = {}
  for (const key of Object.keys(next) as (keyof TBody)[]) {
    if (next[key] !== current[key]) changes[key] = next[key]
  }
  return changes
}
