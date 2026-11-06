/**
 * Apply supabase/migrations 0001–0036 onto an isolated verify database.
 * Skips 0037 (AI). Refuses the production-equivalent project.
 *
 * Requires SUPABASE_DB_URL in .env.verify.local (Project Settings → Database).
 */
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import {
  assertIsolatedVerifyTarget,
  DEFAULT_VERIFY_ENV_FILE,
} from "./isolatedVerifyGuard";
import { loadEnvFile } from "./loadEnvFile";

const envFile = process.env.COMPASS_VERIFY_ENV_FILE || DEFAULT_VERIFY_ENV_FILE;
if (!existsSync(envFile)) {
  console.error(`isolated verify refused: ${envFile} がありません。`);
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
  console.error(
    "isolated verify refused: SUPABASE_DB_URL が未設定です。検証プロジェクトの Database connection string を .env.verify.local に書いてください。",
  );
  process.exit(1);
}

const dir = join(process.cwd(), "supabase/migrations");
const files = readdirSync(dir)
  .filter((name) => /^\d{4}_.+\.sql$/.test(name))
  .sort();
const selected = files.filter((name) => {
  const n = Number(name.slice(0, 4));
  return n >= 1 && n <= 36;
});
if (selected.length === 0) {
  console.error("no migrations 0001–0036 found");
  process.exit(1);
}

console.log(
  `applying ${selected.length} migrations to isolated project ${refs.supabaseRef} (through 0036, skip 0037)`,
);

function runSql(sql: string, label: string): void {
  const dir = mkdtempSync(join(tmpdir(), "compass-verify-"));
  const filePath = join(dir, "stmt.sql");
  writeFileSync(
    filePath,
    [
      "select set_config('app.compass_verify_isolated', '1', false);",
      `select set_config('app.compass_supabase_project_ref', ${sqlLiteral(refs.supabaseRef)}, false);`,
      sql,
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
    const err = (result.stderr || result.stdout || "").trim();
    console.error(`failed: ${label}`);
    console.error(err.slice(0, 2000));
    console.error(
      "検証プロジェクトの SQL Editor に、このマイグレーションファイルだけを貼る方法でも適用できます。本番プロジェクトでは開かないでください。",
    );
    process.exit(result.status ?? 1);
  }
  console.log(`ok - ${label}`);
}

function sqlLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

for (const name of selected) {
  const sql = readFileSync(join(dir, name), "utf8");
  runSql(sql, name);
}

console.log("done: 0001–0036 applied on isolated verify DB");
