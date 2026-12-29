/**
 * Runs the desktop SQL files 01, 02, 03 in order on embedded PostgreSQL.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalUnsubmittedSqlOrder.local.test.ts
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire("/tmp/rd-precheck-test/package.json");
const { PGlite } = require("@electric-sql/pglite") as {
  PGlite: new () => {
    exec: (sql: string) => Promise<void>;
    query: <T = Record<string, unknown>>(sql: string) => Promise<{ rows: T[] }>;
    close: () => Promise<void>;
  };
};

const DESKTOP = "/Users/taishifukushima/Desktop/最終提出_未提出者評価";
const SQL01 = readFileSync(`${DESKTOP}/01_読み取り確認.sql`, "utf8");
const SQL02 = readFileSync(`${DESKTOP}/02_未提出者評価資料と一括AI.sql`, "utf8");
const SQL03 = readFileSync(`${DESKTOP}/03_適用後確認.sql`, "utf8");
const SQL04 = readFileSync(`${DESKTOP}/04_切り戻し.sql`, "utf8");
const MIGRATION = readFileSync(
  "supabase/migrations/0040_unsubmitted_final_evaluation_material.sql",
  "utf8",
);

const MILESTONE = "2b03f0ab-850a-4ff9-a104-4fd57f71e43a";
const ORG = "406cf877-3c2e-4ddc-9d91-d2d72ddcb0c8";
const CYCLE = "33333333-3333-4333-8333-333333333333";
const TEACHER = "01010101-0101-4101-8101-010101010101";

function protectedSql(sql: string) {
  const forbidden = [
    /update\s+public\.assessment_submissions/i,
    /delete\s+from\s+public\.assessment_submissions/i,
    /insert\s+into\s+public\.assessment_submissions/i,
    /update\s+public\.assessment_reviews/i,
    /delete\s+from\s+public\.assessment_reviews/i,
    /update\s+public\.assessment_final_related_diagram_captures/i,
    /delete\s+from\s+public\.assessment_final_related_diagram_captures/i,
  ];
  return forbidden.some((pattern) => pattern.test(sql));
}

async function fixture(db: {
  exec: (sql: string) => Promise<void>;
}) {
  await db.exec(`
    create schema if not exists auth;
    create table auth.users (id uuid primary key);
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create role authenticated nologin;
    create role anon nologin;
    create table public.organizations (id uuid primary key);
    create table public.profiles (
      id uuid primary key references auth.users(id),
      role text not null,
      organization_id uuid not null,
      is_active boolean not null default true,
      academic_year integer,
      exclude_from_assessment boolean not null default false,
      student_number text
    );
    create or replace function public.is_staff() returns boolean language sql stable as $$
      select exists (
        select 1 from public.profiles
        where id = auth.uid() and is_active and role in ('teacher', 'admin')
      )
    $$;
    create or replace function public.current_organization_id() returns uuid language sql stable as $$
      select organization_id from public.profiles where id = auth.uid()
    $$;
    create table public.assessment_cycles (
      id uuid primary key, organization_id uuid not null, case_id text not null
    );
    create table public.assessment_milestones (
      id uuid primary key, organization_id uuid not null,
      assessment_cycle_id uuid not null, milestone_type text not null
    );
    create table public.assessment_submissions (
      id uuid primary key, organization_id uuid not null,
      assessment_milestone_id uuid not null, assessment_cycle_id uuid not null,
      student_user_id uuid not null, is_withdrawn boolean not null default false,
      submitted_at timestamptz, snapshot jsonb default '{"form3":{}}'::jsonb
    );
    create table public.assessment_reviews (
      id uuid primary key, assessment_submission_id uuid not null, private_note text not null
    );
    create table public.assessment_final_related_diagram_captures (
      id uuid primary key, assessment_submission_id uuid not null
    );
    create table public.form2_records (id uuid primary key, user_id uuid);
    create table public.form3_records (id uuid primary key, user_id uuid);
    create table public.related_diagram_records (id uuid primary key);
    insert into public.organizations (id) values ('${ORG}');
    insert into public.assessment_cycles (id, organization_id, case_id)
      values ('${CYCLE}', '${ORG}', 'SP-001');
    insert into public.assessment_milestones (id, organization_id, assessment_cycle_id, milestone_type)
      values ('${MILESTONE}', '${ORG}', '${CYCLE}', 'final');
    insert into auth.users (id)
    select ('10000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid
    from generate_series(1, 82) as i;
    insert into auth.users (id) values ('${TEACHER}');
    insert into public.profiles (id, role, organization_id, academic_year, student_number)
    select ('10000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      'student', '${ORG}', 2026, null
    from generate_series(1, 81) as i;
    insert into public.profiles (id, role, organization_id, academic_year, student_number)
      values (
        ('10000000-0000-4000-8000-' || lpad(82::text, 12, '0'))::uuid,
        'student', '${ORG}', 2026, '12515023'
      );
    insert into public.profiles (id, role, organization_id, academic_year)
      values ('${TEACHER}', 'teacher', '${ORG}', 2026);
    insert into public.assessment_submissions (
      id, organization_id, assessment_milestone_id, assessment_cycle_id, student_user_id, submitted_at
    )
    select ('20000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      '${ORG}', '${MILESTONE}', '${CYCLE}',
      ('10000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      '2026-12-01T00:00:00Z'
    from generate_series(1, 81) as i;
    insert into public.assessment_final_related_diagram_captures (id, assessment_submission_id)
    select ('30000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid,
      ('20000000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid
    from generate_series(1, 66) as i;
    insert into public.assessment_reviews (id, assessment_submission_id, private_note)
      values (
        '40000000-0000-4000-8000-000000000001',
        '20000000-0000-4000-8000-000000000001',
        '既存の様式評価'
      );
  `);
}

async function counts(db: { query: <T = Record<string, unknown>>(sql: string) => Promise<{ rows: T[] }> }) {
  const row = (await db.query(`
    select
      (select count(*) from public.assessment_submissions
        where assessment_milestone_id = '${MILESTONE}' and is_withdrawn = false) as submission_rows,
      (select count(*) from public.assessment_final_related_diagram_captures) as diagram_captures,
      (select count(*) from public.assessment_reviews) as form_reviews,
      (select private_note from public.assessment_reviews limit 1) as review_note
  `)).rows[0];
  return row;
}

async function main() {
  assert.match(SQL02, /^begin;/i);
  assert.match(SQL02, /commit;\s*$/i);
  assert.equal(
    SQL02.replace(/^begin;\s*/i, "").replace(/\s*commit;\s*$/i, "").trim(),
    MIGRATION.trim(),
  );
  assert.equal(protectedSql(SQL01), false);
  assert.equal(protectedSql(SQL02), false);
  assert.equal(protectedSql(SQL03), false);
  assert.equal(protectedSql(SQL04), false);
  assert.equal(/^\s*(update|delete|insert)\b/im.test(SQL01), false);
  assert.equal(/^\s*(update|delete|insert)\b/im.test(SQL03), false);

  const rollback = new PGlite();
  await fixture(rollback);
  const beforeFailure = await counts(rollback);
  let failed = false;
  let failure = "";
  try {
    await rollback.exec(`${SQL02.replace(/commit;\s*$/i, "")}\nSELECT 1/0;`);
  } catch (error) {
    failed = true;
    failure = error instanceof Error ? error.message : String(error);
    await rollback.exec("ROLLBACK");
  }
  const afterFailure = await counts(rollback);
  const rolledTable = (await rollback.query(
    `select to_regclass('public.assessment_unsubmitted_evaluation_materials') as materials`,
  )).rows[0];
  const rollbackRow = {
    failed,
    failure: /division by zero/.test(failure) ? "division_by_zero" : "other",
    materials: rolledTable.materials,
    submission_rows: afterFailure.submission_rows,
    diagram_captures: afterFailure.diagram_captures,
    form_reviews: afterFailure.form_reviews,
    unchanged:
      afterFailure.submission_rows === beforeFailure.submission_rows
      && afterFailure.diagram_captures === beforeFailure.diagram_captures
      && afterFailure.form_reviews === beforeFailure.form_reviews
      && afterFailure.review_note === "既存の様式評価",
  };
  console.log("ROLLBACK " + JSON.stringify(rollbackRow));
  assert.equal(rollbackRow.failed, true);
  assert.equal(rollbackRow.failure, "division_by_zero");
  assert.equal(rollbackRow.materials, null);
  assert.equal(rollbackRow.unchanged, true);
  await rollback.close();

  const db = new PGlite();
  await fixture(db);
  const check01 = (await db.query(SQL01)).rows[0];
  console.log("SQL01 " + JSON.stringify(check01));
  assert.equal(Number(check01.matching_students), 1);
  assert.equal(check01.excluded, false);
  assert.equal(Number(check01.final_submissions), 0);
  assert.equal(Number(check01.milestone_submission_rows), 81);
  assert.equal(Number(check01.past_form2_submissions), 0);
  assert.equal(Number(check01.live_form2_rows), 0);
  assert.equal(Number(check01.live_form3_rows), 0);

  await db.exec(SQL02);
  const after02 = await counts(db);
  const sql02Row = {
    applied: true,
    submission_rows: Number(after02.submission_rows),
    diagram_captures: Number(after02.diagram_captures),
    form_reviews: Number(after02.form_reviews),
    review_note: after02.review_note,
    new_materials: Number((await db.query(`select count(*) as n from public.assessment_unsubmitted_evaluation_materials`)).rows[0].n),
  };
  console.log("SQL02 " + JSON.stringify(sql02Row));
  assert.equal(sql02Row.submission_rows, 81);
  assert.equal(sql02Row.diagram_captures, 66);
  assert.equal(sql02Row.form_reviews, 1);
  assert.equal(sql02Row.review_note, "既存の様式評価");
  assert.equal(sql02Row.new_materials, 0);

  const check03 = (await db.query(SQL03)).rows[0];
  console.log("SQL03 " + JSON.stringify(check03));
  assert.equal(Number(check03.submission_rows), 81);
  assert.equal(Number(check03.form_reviews), 1);
  assert.equal(Number(check03.diagram_captures), 66);
  assert.equal(Number(check03.staff_select_policies), 3);
  assert.equal(Number(check03.constraints), 4);
  assert.equal(Number(check03.rls_tables), 3);
  assert.equal(Number(check03.material_rows), 0);
  assert.equal(Number(check03.candidate_rows), 0);
  assert.equal(check03.judgment, "ok");
  assert.equal(check03.functions, "capture_unsubmitted_evaluation_material,dispose_final_combined_ai_candidate,final_combined_ai_scores_unsaved,final_combined_ai_section_scores_unsaved,import_final_combined_ai_results,record_final_combined_ai_export");

  await db.exec(`select set_config('request.jwt.claim.sub', '${TEACHER}', false)`);
  const submissionId = "20000000-0000-4000-8000-000000000001";
  const recorded = (await db.query(`
    select public.record_final_combined_ai_export(
      '${MILESTONE}',
      '[{"anonymousEvalId":"eval_ok","submissionId":"${submissionId}","materialId":null}]'::jsonb,
      1
    ) as result
  `)).rows[0].result as { exportId: string };
  let importFailed = "";
  try {
    await db.query(`
      select public.import_final_combined_ai_results('${recorded.exportId}', '[
        {"anonymousEvalId":"eval_ok","autoFinalize":false,"autoReturn":false,"unsubmittedPenalty":false},
        {"anonymousEvalId":"eval_unknown","autoFinalize":false,"autoReturn":false,"unsubmittedPenalty":false}
      ]'::jsonb)
    `);
  } catch (error) {
    importFailed = error instanceof Error ? error.message : String(error);
  }
  const afterImport = await counts(db);
  const staging = Number((await db.query(`select count(*) as n from public.assessment_final_combined_ai_staging`)).rows[0].n);
  const importRow = {
    rejected: /unknown_id/.test(importFailed),
    staging_rows: staging,
    submission_rows: Number(afterImport.submission_rows),
    diagram_captures: Number(afterImport.diagram_captures),
    form_reviews: Number(afterImport.form_reviews),
  };
  console.log("IMPORT_ROLLBACK " + JSON.stringify(importRow));
  assert.equal(importRow.rejected, true);
  assert.equal(importRow.staging_rows, 0);
  assert.equal(importRow.submission_rows, 81);
  assert.equal(importRow.diagram_captures, 66);
  assert.equal(importRow.form_reviews, 1);

  await db.exec(SQL04);
  const afterRollback = await counts(db);
  const dropped = (await db.query(
    `select to_regclass('public.assessment_unsubmitted_evaluation_materials') as materials`,
  )).rows[0];
  console.log("SQL04 " + JSON.stringify({
    materials: dropped.materials,
    submission_rows: Number(afterRollback.submission_rows),
    diagram_captures: Number(afterRollback.diagram_captures),
    form_reviews: Number(afterRollback.form_reviews),
  }));
  assert.equal(dropped.materials, null);
  assert.equal(Number(afterRollback.submission_rows), 81);
  assert.equal(Number(afterRollback.diagram_captures), 66);
  assert.equal(Number(afterRollback.form_reviews), 1);

  await db.close();
  console.log("sql order: ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
