/**
 * Recovery database pool — Stage 5.7.4
 *
 * A separate, small pg.Pool used exclusively for ambiguous-COMMIT recovery.
 * Kept separate from the shared Prisma pool so that a saturated main pool
 * cannot block recovery, and so recovery connections are never reused for
 * normal query traffic.
 *
 * Pool size: max 2 connections (one active recovery + one spare).
 * Must be closed during graceful server shutdown via closeRecoveryPool().
 */

import { Pool } from "pg";

let _recoveryPool: Pool | null = null;

export function getRecoveryPool(): Pool {
  if (!_recoveryPool) {
    _recoveryPool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 2,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 5_000,
    });
  }
  return _recoveryPool;
}

export async function closeRecoveryPool(): Promise<void> {
  if (_recoveryPool) {
    await _recoveryPool.end();
    _recoveryPool = null;
  }
}
