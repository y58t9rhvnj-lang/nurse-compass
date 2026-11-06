/**
 * Run a command with .env.verify.local, refusing the production-equivalent project.
 *
 *   npx tsx scripts/v2/runIsolated.ts npm run dev
 *   npx tsx scripts/v2/runIsolated.ts npx tsx scripts/v2/seed-users.ts scripts/v2/seed-users.verify.local.json
 */
import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { join } from "node:path";
import {
  assertIsolatedVerifyTarget,
  DEFAULT_VERIFY_ENV_FILE,
} from "./isolatedVerifyGuard";
import { loadEnvFile } from "./loadEnvFile";

const envFile = process.env.COMPASS_VERIFY_ENV_FILE || DEFAULT_VERIFY_ENV_FILE;
if (!existsSync(envFile)) {
  console.error(
    `isolated verify refused: ${envFile} がありません。scripts/v2/verify.env.example をコピーして値を入れてください。`,
  );
  process.exit(1);
}

const fileEnv = loadEnvFile(envFile);
try {
  assertIsolatedVerifyTarget({
    supabaseUrl: fileEnv.NEXT_PUBLIC_SUPABASE_URL,
    databaseUrl: fileEnv.SUPABASE_DB_URL,
    isolatedFlag: fileEnv.COMPASS_VERIFY_ISOLATED,
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const childEnv = { ...process.env, ...fileEnv };
const bin = join(process.cwd(), "node_modules/.bin");
childEnv.PATH = childEnv.PATH ? `${bin}:${childEnv.PATH}` : bin;
const args = process.argv.slice(2);
if (args.length === 0) {
  console.error("usage: npx tsx scripts/v2/runIsolated.ts <command> [args...]");
  process.exit(1);
}

const child = spawn(args[0], args.slice(1), {
  stdio: "inherit",
  env: childEnv,
});
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal);
  process.exit(code ?? 1);
});
