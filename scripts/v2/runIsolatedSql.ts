/**
 * Execute one SQL file against the isolated verify DB.
 * Refuses the production-equivalent project.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import {
  assertIsolatedVerifyTarget,
  DEFAULT_VERIFY_ENV_FILE,
} from "./isolatedVerifyGuard";
import { loadEnvFile } from "./loadEnvFile";

const envFile = process.env.COMPASS_VERIFY_ENV_FILE || DEFAULT_VERIFY_ENV_FILE;
const sqlPath = process.argv[2];
if (!sqlPath) {
  console.error("usage: npx tsx scripts/v2/runIsolatedSql.ts <file.sql>");
  process.exit(1);
}
if (!existsSync(envFile) || !existsSync(sqlPath)) {
  console.error(`missing ${envFile} or ${sqlPath}`);
  process.exit(1);
}

const fileEnv = loadEnvFile(envFile);
let refs: { supabaseRef: string };
try {
  refs = assertIsolatedVerifyTarget({
    supabaseUrl: fileEnv.NEXT_PUBLIC_SUPABASE_URL,
    databaseUrl: fileEnv.SUPABASE_DB_URL,
    isolatedFlag: fileEnv.COMPASS_VERIFY_ISOLATED,
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

const dbUrl = fileEnv.SUPABASE_DB_URL;
if (!dbUrl) {
  console.error("SUPABASE_DB_URL is required");
  process.exit(1);
}

const dir = mkdtempSync(join(tmpdir(), "compass-verify-sql-"));
const filePath = join(dir, "stmt.sql");
writeFileSync(
  filePath,
  [
    "select set_config('app.compass_verify_isolated', '1', false);",
    `select set_config('app.compass_supabase_project_ref', '${refs.supabaseRef.replace(/'/g, "''")}', false);`,
    readFileSync(sqlPath, "utf8"),
  ].join("\n"),
);
const result = spawnSync(
  "npx",
  [
    "supabase",
    "db",
    "query",
    "--yes",
    `--remote=${dbUrl}`,
    "--file",
    filePath,
  ],
  { encoding: "utf8", env: { ...process.env, SUPABASE_YES: "1" } },
);
rmSync(dir, { recursive: true, force: true });
if (result.status !== 0) {
  console.error((result.stderr || result.stdout || "").trim().slice(0, 2000));
  process.exit(result.status ?? 1);
}
if (result.stdout) process.stdout.write(result.stdout);
console.log(`ok - ${sqlPath}`);
