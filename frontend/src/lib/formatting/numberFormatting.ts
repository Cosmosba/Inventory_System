/**
 * Display formatting for numbers from the API. Monetary values are DECIMAL
 * columns sent as strings (e.g. "1250.50"); the system records no currency,
 * so none is shown.
 */

const countFormat = new Intl.NumberFormat(undefined)
const amountFormat = new Intl.NumberFormat(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** A whole number with grouping, e.g. "1,250". */
export function formatCount(value: number): string {
  return countFormat.format(value)
}

/** A decimal amount (a string or number), with two decimals and no currency. Unparseable values are shown as sent. */
export function formatAmount(value: string | number): string {
  const amount = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(amount) ? amountFormat.format(amount) : String(value)
}
