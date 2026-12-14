/**
 * XLSX export concurrency limiter — process-local, lightweight.
 *
 * Why this exists
 * ---------------
 * The in-house xlsxBuilder is fully in-memory: a single export of 20 000 rows
 * can hold ~15 MB of transient XML + Buffer per request.  Without a limit,
 * N concurrent XLSX exports consume N× that peak RSS and can also saturate
 * the CPU during zlib compression.
 *
 * Policy
 * ------
 * Up to `MAX_CONCURRENT_XLSX` XLSX generations can run at the same time.
 * Additional requests are rejected immediately with `false` from
 * `tryAcquireXlsxSlot()` — the controller then returns 503 with
 * `Retry-After`.  No queueing — a waiting request would tie up a socket
 * for no clear benefit on an internal network.
 *
 * CSV exports stream and are not bounded here.
 */

export const MAX_CONCURRENT_XLSX = 3;

let active = 0;

/**
 * Try to claim an XLSX generation slot.  Returns true when a slot was
 * acquired (the caller MUST call `releaseXlsxSlot` in a finally block),
 * false when at capacity.
 */
export function tryAcquireXlsxSlot(): boolean {
  if (active >= MAX_CONCURRENT_XLSX) return false;
  active += 1;
  return true;
}

/** Release a previously-acquired slot.  Safe to call more than once. */
export function releaseXlsxSlot(): void {
  if (active > 0) active -= 1;
}

/** Test-only: inspect the current active count. */
export function _xlsxActiveCount(): number {
  return active;
}

/** Test-only: reset the counter (used between test suites). */
export function _resetXlsxSlots(): void {
  active = 0;
}
