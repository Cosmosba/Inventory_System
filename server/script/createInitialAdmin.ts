/**
 * Create the initial administrator account (one-time bootstrap).
 *
 * ============================== HOW TO RUN ==============================
 * WHEN:   Once, on a new database that has no administrator yet. It refuses
 *         if an administrator already exists. (To recover a forgotten
 *         administrator password, use script/resetAdminPassword.ts instead.)
 * BEFORE: Run the roles seed first: npm run seed:roles
 * WHERE:  An interactive terminal (PowerShell, Windows Terminal or the
 *         VS Code terminal) in the server folder:
 *           cd C:\Users\KHOSMOS\Documents\Projects\Inventory_system\server
 * RUN:    npm run bootstrap:admin
 *         (no arguments: everything is typed at the prompts)
 * ASKS:   The administrator's employee details (employee number optional,
 *         first and last name, email) and the account username, then a
 *         confirmation.
 * AFTER:  A temporary password is printed ONCE. Copy it, sign in with the
 *         new username, and choose a new password when asked. Then clear
 *         the terminal (cls / Clear-Host).
 * ========================================================================
 *
 * - Prompts for the administrator's employee and account details. Takes no
 *   command-line arguments and reads nothing from .env except DATABASE_URL,
 *   so no account details or secrets end up in shell history or config.
 * - Refuses to run when stdin/stdout are not an interactive terminal, so the
 *   temporary password cannot be captured into a redirected file or log.
 * - Generates a random temporary password, prints it ONCE, and never writes
 *   it anywhere else. The account must change it at first login.
 * - Refuses if an ADMIN already exists or the ADMIN role/permissions are not
 *   seeded. See src/services/initialAdminService.ts for the full guarantees.
 */

import "dotenv/config";
import { createInterface } from "node:readline/promises";
import prisma from "../src/config/database.js";
import {
  bootstrapInitialAdmin,
  initialAdminInputSchema,
  InitialAdminError,
} from "../src/services/initialAdminService.js";

async function main(): Promise<number> {
  if (process.argv.length > 2) {
    console.error("This command takes no arguments. Details are entered at the prompts.");
    return 1;
  }
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error(
      "Refusing to run: this command must be run in an interactive terminal " +
        "(not piped or redirected), so the temporary password is only shown on screen.\n" +
        "On Windows use PowerShell, Windows Terminal or the VS Code terminal."
    );
    return 1;
  }

  const rl = createInterface({ input: process.stdin, output: process.stdout });
  let answers: Record<string, string>;
  try {
    console.log("\nInventory System — create the initial administrator account\n");
    answers = {
      employeeNumber: await rl.question("Employee number (optional — press Enter if none): "),
      firstName:      await rl.question("First name      : "),
      lastName:       await rl.question("Last name       : "),
      email:          await rl.question("Email           : "),
      username:       await rl.question("Username        : "),
    };

    const preview = initialAdminInputSchema.safeParse(answers);
    if (!preview.success) {
      console.error("\nInvalid details:");
      for (const [field, msgs] of Object.entries(preview.error.flatten().fieldErrors)) {
        console.error(`  ${field}: ${(msgs ?? []).join("; ")}`);
      }
      return 1;
    }

    const d = preview.data;
    console.log(
      `\nAbout to create:\n` +
        `  Employee  ${d.firstName} ${d.lastName} <${d.email}>, employee number: ${d.employeeNumber ?? "(none)"}\n` +
        `  User      ${d.username} <${d.email}>\n` +
        `  Role      ADMIN (all permissions, including reports.export)\n` +
        `  Password  random temporary password, must be changed at first login\n`
    );
    const confirm = (await rl.question('Type "yes" to create this account: ')).trim().toLowerCase();
    if (confirm !== "yes") {
      console.log("Cancelled. Nothing was written.");
      return 1;
    }
  } finally {
    rl.close();
  }

  try {
    const result = await bootstrapInitialAdmin(answers);
    console.log(
      "\nInitial administrator created.\n" +
        `  Username : ${result.username}\n` +
        `  User ID  : ${result.userId}\n\n` +
        "Temporary password (shown ONCE — it is not stored anywhere in plaintext):\n\n" +
        `    ${result.temporaryPassword}\n\n` +
        "Log in with it and change it immediately via POST /api/auth/change-password;\n" +
        "every other endpoint returns PASSWORD_CHANGE_REQUIRED until you do.\n" +
        "Clear this terminal's scrollback once you have recorded it securely.\n"
    );
    return 0;
  } catch (err) {
    if (err instanceof InitialAdminError) {
      console.error(`\nNot created (${err.code}): ${err.message}`);
      if (Array.isArray(err.details)) {
        console.error(`  Missing: ${err.details.join(", ")}`);
      } else if (err.details) {
        for (const [field, msgs] of Object.entries(err.details)) {
          console.error(`  ${field}: ${(msgs ?? []).join("; ")}`);
        }
      }
      console.error("Nothing was written.");
      return 1;
    }
    console.error("\nBootstrap failed; the transaction was rolled back and nothing was written.");
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  }
}

main()
  .then((code) => {
    process.exitCode = code;
  })
  .catch((err: unknown) => {
    console.error("Unexpected error:", err instanceof Error ? err.message : String(err));
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
