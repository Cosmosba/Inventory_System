import { randomBytes } from "node:crypto";
import { hash, verify, argon2id } from "argon2";
import type { HashOptions } from "argon2";

const ARGON2_OPTIONS: HashOptions = {
  type: argon2id,
  memoryCost: 65536, // 64 MiB
  timeCost: 3,
  parallelism: 4,
};

/** 18 random bytes → 24 base64url characters (144 bits of entropy). */
export const TEMPORARY_PASSWORD_BYTES = 18;

/**
 * A fresh, cryptographically random temporary password (F-2). Same
 * construction as the initial-admin bootstrap, which keeps its own copy.
 * Never derived from any user data; never stored in plaintext.
 */
export function generateTemporaryPassword(): string {
  return randomBytes(TEMPORARY_PASSWORD_BYTES).toString("base64url");
}

export async function hashPassword(plaintext: string): Promise<string> {
  return hash(plaintext, ARGON2_OPTIONS);
}

export async function verifyPassword(
  storedHash: string,
  plaintext: string
): Promise<boolean> {
  return verify(storedHash, plaintext);
}
