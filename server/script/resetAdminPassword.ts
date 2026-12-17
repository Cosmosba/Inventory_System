/**
 * Recovery: issue a new temporary password for an ADMINISTRATOR account whose
 * password has been forgotten, when no other administrator can reset it in
 * the application.
 *
 * ============================== HOW TO RUN ==============================
 * WHEN:   An administrator has forgotten their password and no other
 *         administrator can reset it in the application
 *         (Administration > User accounts > Reset password).
 * WHERE:  An interactive terminal (PowerShell, Windows Terminal or the
 *         VS Code terminal) in the server folder:
 *           cd C:\Users\KHOSMOS\Documents\Projects\Inventory_system\server
 * RUN:    npx tsx --env-file=.env script/resetAdminPassword.ts
 *         Check first without changing anything (optional):
 *         npx tsx --env-file=.env script/resetAdminPassword.ts --dry-run
 * ASKS:   The administrator's exact username or email (letter case
 *         matters, e.g. "Cosby" not "cosby"), then the username again to
 *         confirm.
 * AFTER:  A temporary password is printed ONCE. Copy it, sign in with it,
 *         and choose a new password when asked. The account is signed out
 *         everywhere. Then clear the terminal (cls / Clear-Host).
 * ========================================================================
 *
 * What it does, in one database transaction:
 * - replaces the account's password with a new random temporary password
 *   (the same generator and hashing as the in-app reset);
 * - sets mustChangePassword, so a new password must be chosen at sign-in;
 * - signs the account out everywhere (revokes all its sessions);
 * - records a RESET_PASSWORD audit entry (initiator: none, i.e. the system).
 *
 * Safeguards:
 * - Only accounts holding the ADMIN role can be reset here; everyone else is
 *   reset by an administrator in the application.
 * - The account is identified by its exact username or email, typed at the
 *   prompt (nothing on the command line, so nothing in shell history), and
 *   the username must be typed again to confirm.
 * - Refuses to run unless stdin and stdout are an interactive terminal, so
 *   the temporary password cannot be captured into a redirected file or log.
 *   It is printed ONCE and never written anywhere else.
 * - --dry-run looks the account up and reports what would happen, without
 *   generating a password or changing anything. It may run non-interactively
 *   only when the account is given as the next argument.
 */

import { createInterface } from "node:readline/promises";
import prisma from "../src/config/database.js";
import { ADMIN_ROLE_NAME } from "../src/config/rbacDefinitions.js";
import { writeAuditTx } from "../src/services/auditService.js";
import { generateTemporaryPassword, hashPassword } from "../src/services/passwordService.js";
import { revokeAllSessionsTx } from "../src/services/sessionService.js";

const AUDIT_METHOD = "admin-recovery-script";

async function findAdmin(identifier: string) {
  const user = await prisma.user.findFirst({
    // Exact match, as at sign-in.
    where: { OR: [{ username: identifier }, { email: identifier }] },
    select: {
      id: true,
      username: true,
      isActive: true,
      mustChangePassword: true,
      roles: { select: { role: { select: { name: true } } } },
      _count: { select: { sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } } } } },
    },
  });
  if (!user) return { error: "No account has exactly this username or email (letter case matters)." } as const;
  if (!user.roles.some((entry) => entry.role.name === ADMIN_ROLE_NAME)) {
    return { error: "This account is not an administrator. Reset it from the application instead." } as const;
  }
  return { user } as const;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2)
  const dryRun = args[0] === "--dry-run";
  if (args.length > (dryRun ? 2 : 0)) {
    console.error("Usage: script/resetAdminPassword.ts [--dry-run [username-or-email]]");
    return 1;
  }
  const interactive = process.stdin.isTTY && process.stdout.isTTY;
  if (!interactive && !(dryRun && args[1])) {
    console.error(
      "Refusing to run: this command must be run in an interactive terminal " +
        "(not piped or redirected), so the temporary password is only shown on screen.\n" +
        "On Windows use PowerShell, Windows Terminal or the VS Code terminal."
    );
    return 1;
  }

  const prompt = interactive ? createInterface({ input: process.stdin, output: process.stdout }) : null;
  try {
    const identifier = (args[1] ?? (await prompt!.question("Administrator username or email: "))).trim();
    if (!identifier) {
      console.error("No account given.");
      return 1;
    }
    const found = await findAdmin(identifier);
    if ("error" in found) {
      console.error(found.error);
      return 1;
    }
    const { user } = found;
    console.log(
      `\nAccount: ${user.username}\n` +
        `  Active: ${user.isActive ? "yes" : "NO (it will stay deactivated; activate it separately)"}\n` +
        `  Active sessions that will be signed out: ${user._count.sessions}\n`
    );

    if (dryRun) {
      console.log("Dry run: nothing was generated or changed.");
      return 0;
    }

    const confirmation = (await prompt!.question(`Type the username (${user.username}) to issue a new temporary password: `)).trim();
    if (confirmation !== user.username) {
      console.error("Confirmation did not match. Nothing was changed.");
      return 1;
    }

    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await hashPassword(temporaryPassword);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordHash, mustChangePassword: true } });
      await revokeAllSessionsTx(user.id, tx);
      await writeAuditTx(
        {
          userId: null,
          action: "RESET_PASSWORD",
          entityType: "user",
          entityId: user.id,
          // Never the password or its hash.
          newValues: { mustChangePassword: true, method: AUDIT_METHOD },
        },
        tx
      );
    });

    // Reached only after COMMIT. Shown once; not stored anywhere.
    console.log(
      "\nDone. New temporary password (shown only once):\n\n" +
        `    ${temporaryPassword}\n\n` +
        `Sign in as ${user.username} with it; you will be asked to choose a new password straight away.\n` +
        "Then clear this terminal (cls / Clear-Host)."
    );
    return 0;
  } finally {
    prompt?.close();
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    // Never print the error object whole: it could include query parameters.
    console.error("The reset failed and nothing was changed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
