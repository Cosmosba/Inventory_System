/**
 * Display formatting for dates from the API. Timestamps arrive as ISO-8601
 * UTC strings.
 */

const dateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
const dateTimeFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})
// Calendar dates (database DATE columns, e.g. a transfer's effective date) are
// sent as midnight UTC. Formatting them in UTC keeps the day unchanged in
// every time zone.
const calendarDateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

function parse(value: string | null | undefined): Date | null {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/** A timestamp as a local date, e.g. "3 Dec 2026". Empty or invalid values give "—". */
export function formatDate(value: string | null | undefined): string {
  const date = parse(value)
  return date ? dateFormat.format(date) : '—'
}

/** A timestamp as a local date and time. Empty or invalid values give "—". */
export function formatDateTime(value: string | null | undefined): string {
  const date = parse(value)
  return date ? dateTimeFormat.format(date) : '—'
}

/** A calendar date (no time of day) without time-zone shifting. Empty or invalid values give "—". */
export function formatCalendarDate(value: string | null | undefined): string {
  const date = parse(value)
  return date ? calendarDateFormat.format(date) : '—'
}

/** Today's date in the user's time zone as YYYY-MM-DD, for date inputs. */
export function getTodayAsIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
