// Sets a new password on an existing account — for when a password is lost and the app has no
// "forgot password" flow. The password is typed at a hidden prompt and goes straight to Supabase;
// it is never printed, logged, or passed on the command line (where shell history would keep it).
//
// Run:  node --env-file=.env.local scripts/set-password.mjs you@example.com
//
// Needs SUPABASE_DB_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local. Uses the service-role key,
// so it only works on a machine that already holds the project's secrets.
import { createClient } from "@supabase/supabase-js";
import pg from "pg";

const MIN_LENGTH = 8; // same rule as the signup form

/** Piped input (tests, automation): read once to EOF, then hand out one line per question. */
let pipedLines = null;
async function readPiped() {
  if (pipedLines === null) {
    let data = "";
    process.stdin.setEncoding("utf8");
    for await (const chunk of process.stdin) data += chunk;
    pipedLines = data.split(/\r?\n/);
  }
  return pipedLines;
}

/** Reads one line. On a terminal, typed characters are masked; piped input is read as-is. */
async function ask(prompt) {
  process.stdout.write(prompt);
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    const lines = await readPiped();
    process.stdout.write("\n");
    return lines.shift() ?? "";
  }
  return new Promise((resolve) => {
    let value = "";
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    const onKey = (key) => {
      for (const ch of key) {
        if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.off("data", onKey);
          stdin.pause();
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") {
          // Ctrl+C
          stdin.setRawMode(false);
          stdin.off("data", onKey);
          stdin.pause();
          process.stdout.write("\nCancelled. Nothing was changed.\n");
          resolve(null);
          return;
        }
        if (ch === "\u007f" || ch === "\b") {
          if (value.length > 0) {
            value = value.slice(0, -1);
            process.stdout.write("\b \b");
          }
          continue;
        }
        value += ch;
        process.stdout.write("*");
      }
    };
    stdin.on("data", onKey);
  });
}

// Every path returns an exit code instead of calling process.exit(): exiting while stdin's handle
// is still closing trips a libuv assertion on Windows.
async function main() {
  const email = (process.argv[2] ?? "").trim();
  if (!email) {
    console.error("Usage: node --env-file=.env.local scripts/set-password.mjs <email>");
    return 1;
  }

  const db = new pg.Client({ connectionString: process.env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await db.connect();
  const found = await db.query(`select id from auth.users where lower(email) = lower($1)`, [email]);
  await db.end();
  if (found.rows.length === 0) {
    console.error(`No account with the email ${email}. Nothing was changed.`);
    return 1;
  }
  const userId = found.rows[0].id;

  const first = await ask(`New password for ${email}: `);
  if (first === null) return 130;
  if (first.length < MIN_LENGTH) {
    console.error(`Too short: at least ${MIN_LENGTH} characters. Nothing was changed.`);
    return 1;
  }
  const second = await ask("Type it again: ");
  if (second === null) return 130;
  if (first !== second) {
    console.error("The two entries don't match. Nothing was changed.");
    return 1;
  }

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
  const { error } = await admin.auth.admin.updateUserById(userId, { password: first });
  if (error) {
    console.error(`Supabase refused the change: ${error.message}`);
    return 1;
  }
  console.log(`Password updated for ${email}. Sign in at https://www.cafejamestine.com`);
  return 0;
}

process.exitCode = await main();
