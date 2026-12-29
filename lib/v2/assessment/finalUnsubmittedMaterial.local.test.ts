/**
 * Applies 0040 to an embedded PostgreSQL.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalUnsubmittedMaterial.local.test.ts
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { redisplayCombinedAiCandidate } from "@/lib/v2/assessment/finalCombinedAiRedisplay";
import { exampleFinalCombinedAiImport } from "@/lib/v2/assessment/finalCombinedEvaluationExamples";

const require = createRequire("/tmp/rd-precheck-test/package.json");
const { PGlite } = require("@electric-sql/pglite") as {
  PGlite: new () => {
    exec: (sql: string) => Promise<void>;
    query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
    close: () => Promise<void>;
  };
};

const ORG = "11111111-1111-4111-8111-111111111111";
const TEACHER = "01010101-0101-4101-8101-010101010101";
const CYCLE = "33333333-3333-4333-8333-333333333333";
const MILESTONE = "44444444-4444-4444-8444-444444444444";
const STUDENT = "10000000-0000-4000-8000-000000000001";
const SUBMITTED = "10000000-0000-4000-8000-000000000002";
const EXCLUDED = "10000000-0000-4000-8000-000000000003";
const SUBMISSION = "20000000-0000-4000-8000-000000000002";
const REVIEW = "40000000-0000-4000-8000-000000000001";

async function main() {
  const db = new PGlite();
  const one = async (sql: string) => (await db.query(sql)).rows[0] ?? {};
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
      exclude_from_assessment boolean not null default false
    );
    create or replace function public.is_staff() returns boolean language sql stable as $$
      select exists (select 1 from public.profiles where id = auth.uid() and is_active and role in ('teacher','admin'))
    $$;
    create or replace function public.current_organization_id() returns uuid language sql stable as $$
      select organization_id from public.profiles where id = auth.uid()
    $$;
    create table public.assessment_cycles (
      id uuid primary key, organization_id uuid not null, case_id text not null
    );
    create table public.assessment_milestones (
      id uuid primary key, organization_id uuid not null, assessment_cycle_id uuid not null,
      milestone_type text not null, deadline_at timestamptz
    );
    create table public.assessment_submissions (
      id uuid primary key, organization_id uuid not null, assessment_milestone_id uuid not null,
      assessment_cycle_id uuid not null, student_user_id uuid not null,
      is_withdrawn boolean not null default false, submitted_at timestamptz,
      snapshot jsonb
    );
    create table public.assessment_final_related_diagram_captures (
      id uuid primary key default gen_random_uuid(),
      assessment_submission_id uuid not null
    );
    create table public.assessment_reviews (
      id uuid primary key, assessment_submission_id uuid not null, private_note text not null
    );
    create table public.form2_records (
      id uuid primary key default gen_random_uuid(), user_id uuid not null, organization_id uuid not null,
      academic_year integer not null, case_id text not null, payload jsonb not null,
      version integer not null, updated_at timestamptz not null
    );
    create table public.form3_records (
      id uuid primary key default gen_random_uuid(), user_id uuid not null, organization_id uuid not null,
      academic_year integer not null, case_id text not null, payload jsonb not null,
      version integer not null, updated_at timestamptz not null
    );
    create table public.information_cards (
      id uuid primary key default gen_random_uuid(), user_id uuid not null, organization_id uuid not null,
      academic_year integer not null, case_id text not null, content text not null,
      source_type text not null, source_label text not null, category text, note text,
      sort_order integer not null default 0, created_at timestamptz not null default now(),
      updated_at timestamptz not null default now(), deleted_at timestamptz
    );
    create table public.form2_evidence_links (
      id uuid primary key default gen_random_uuid(), user_id uuid not null, organization_id uuid not null,
      academic_year integer not null, case_id text not null, form2_field_key text not null,
      evidence_id uuid not null, created_at timestamptz not null default now()
    );
    create table public.patient_understanding_records (
      id uuid primary key default gen_random_uuid(), user_id uuid not null, organization_id uuid not null,
      academic_year integer not null, case_id text not null, patient_id text not null,
      overview_text text not null, updated_at timestamptz not null default now()
    );
    create table public.related_diagram_records (
      id uuid primary key, user_id uuid not null, organization_id uuid not null,
      academic_year integer not null, case_id text not null, assessment_cycle_id uuid,
      semantic_graph jsonb not null, route_scene jsonb, version integer not null,
      knowledge_group_id uuid, knowledge_version text, updated_at timestamptz not null
    );
  `);
  await db.exec(readFileSync("supabase/migrations/0040_unsubmitted_final_evaluation_material.sql", "utf8"));
  await db.exec(`
    insert into auth.users (id) values ('${TEACHER}'), ('${STUDENT}'), ('${SUBMITTED}'), ('${EXCLUDED}');
    insert into public.organizations (id) values ('${ORG}');
    insert into public.profiles (id, role, organization_id, academic_year, exclude_from_assessment) values
      ('${TEACHER}', 'teacher', '${ORG}', 2026, false),
      ('${STUDENT}', 'student', '${ORG}', 2026, false),
      ('${SUBMITTED}', 'student', '${ORG}', 2026, false),
      ('${EXCLUDED}', 'student', '${ORG}', 2026, true);
    insert into public.assessment_cycles (id, organization_id, case_id) values ('${CYCLE}', '${ORG}', 'SP-001');
    insert into public.assessment_milestones (id, organization_id, assessment_cycle_id, milestone_type)
      values ('${MILESTONE}', '${ORG}', '${CYCLE}', 'final');
    insert into public.assessment_submissions (
      id, organization_id, assessment_milestone_id, assessment_cycle_id, student_user_id, submitted_at, snapshot
    ) values (
      '${SUBMISSION}', '${ORG}', '${MILESTONE}', '${CYCLE}', '${SUBMITTED}', '2026-12-01T00:00:00Z',
      '{"form3":{"patterns":{}}}'::jsonb
    );
    insert into public.assessment_final_related_diagram_captures (assessment_submission_id)
      values ('${SUBMISSION}');
    insert into public.assessment_reviews (id, assessment_submission_id, private_note)
      values ('${REVIEW}', '${SUBMISSION}', '既存の様式評価');
    insert into public.form2_records (
      user_id, organization_id, academic_year, case_id, payload, version, updated_at
    ) values (
      '${STUDENT}', '${ORG}', 2026, 'SP-001', '{"basicInformation":{"diagnosis":"保存"}}'::jsonb,
      71, '2026-09-24T07:11:44Z'
    );
    select set_config('request.jwt.claim.sub', '${TEACHER}', false);
  `);

  const captured = await one(
    `select public.capture_unsubmitted_evaluation_material('${MILESTONE}', '${STUDENT}') as result`,
  );
  const first = captured.result as { ok: boolean; alreadyCaptured: boolean; materialId: string; artifactStatus: Record<string, string> };
  assert.equal(first.ok, true);
  assert.equal(first.alreadyCaptured, false);
  assert.equal(first.artifactStatus.form2, "saved");
  assert.equal(first.artifactStatus.form3, "not_saved");
  assert.equal(first.artifactStatus.relatedDiagram, "not_saved");
  assert.equal(first.artifactStatus.submitted, false);
  assert.equal(first.artifactStatus.label, "教員取得・未提出者評価資料");

  const again = await one(
    `select public.capture_unsubmitted_evaluation_material('${MILESTONE}', '${STUDENT}') as result`,
  );
  assert.equal((again.result as { alreadyCaptured: boolean }).alreadyCaptured, true);
  const materials = await one(`select count(*)::int as n from public.assessment_unsubmitted_evaluation_materials`);
  assert.equal(materials.n, 1);
  const frozen = await one(`select form2_version, form2_snapshot from public.assessment_unsubmitted_evaluation_materials`);
  assert.equal(frozen.form2_version, 71);
  await db.exec(`update public.form2_records set version = 99, payload = '{"changed":true}'::jsonb where user_id = '${STUDENT}'`);
  const still = await one(`select form2_version from public.assessment_unsubmitted_evaluation_materials`);
  assert.equal(still.form2_version, 71);

  const submitted = await one(
    `select public.capture_unsubmitted_evaluation_material('${MILESTONE}', '${SUBMITTED}') as result`,
  );
  assert.equal((submitted.result as { error?: string }).error, "already_submitted");
  const excluded = await one(
    `select public.capture_unsubmitted_evaluation_material('${MILESTONE}', '${EXCLUDED}') as result`,
  );
  assert.equal((excluded.result as { error?: string }).error, "excluded");

  const submissions = await one(`select count(*)::int as n from public.assessment_submissions`);
  assert.equal(submissions.n, 1);
  const reviews = await one(`select count(*)::int as n, min(private_note) as note from public.assessment_reviews`);
  assert.equal(reviews.n, 1);
  assert.equal(reviews.note, "既存の様式評価");

  const completeId = "eval_aaaaaaaa";
  const form2OnlyId = "eval_bbbbbbbb";
  const recorded = await one(`
    select public.record_final_combined_ai_export(
      '${MILESTONE}',
      '[{"anonymousEvalId":"${completeId}","submissionId":"${SUBMISSION}","materialId":null},{"anonymousEvalId":"${form2OnlyId}","submissionId":null,"materialId":"${first.materialId}"}]'::jsonb,
      2
    ) as result
  `);
  const exportId = (recorded.result as { exportId: string }).exportId;
  const materialId = first.materialId;
  await db.exec(`
    update public.assessment_final_combined_ai_exports
    set manifest = jsonb_build_array(
      jsonb_build_object('anonymousEvalId','${completeId}','submissionId','${SUBMISSION}','materialId',null),
      jsonb_build_object('anonymousEvalId','${form2OnlyId}','submissionId',null,'materialId','${materialId}')
    )
    where id = '${exportId}'
  `);
  const payload = exampleFinalCombinedAiImport({
    complete: completeId,
    form2Only: form2OnlyId,
    teacherReview: "eval_cccccccc",
  }).results.slice(0, 2);
  const importedRows = await db.query(
    `select public.import_final_combined_ai_results($1::uuid, $2::jsonb) as result`,
    [exportId, JSON.stringify(payload)],
  );
  const imported = importedRows.rows[0] ?? {};
  assert.equal((imported.result as { imported: number; missing: number }).imported, 2);
  assert.equal((imported.result as { missing: number }).missing, 0);
  const reviewsAfter = await one(`select count(*)::int as n from public.assessment_reviews`);
  assert.equal(reviewsAfter.n, 1);
  const staging = await one(`select count(*)::int as n, bool_and(status = 'candidate') as candidate from public.assessment_final_combined_ai_staging`);
  assert.equal(staging.n, 2);
  assert.equal(staging.candidate, true);
  const stored = await one(`select normalized_result from public.assessment_final_combined_ai_staging where anonymous_eval_id = '${form2OnlyId}'`);
  const storedResult = typeof stored.normalized_result === "string"
    ? JSON.parse(stored.normalized_result)
    : stored.normalized_result;
  const shown = redisplayCombinedAiCandidate(storedResult);
  assert.equal(shown.form3[0]?.startsWith("評価不能"), true);
  assert.equal(shown.diagram[0]?.startsWith("評価不能"), true);
  assert.equal(shown.summative.some((line) => line.includes("根拠不足")), true);
  assert.equal(shown.summative.some((line) => line.includes("：0")), false);

  let rejected = "";
  try {
    await db.query(`
      select public.import_final_combined_ai_results('${exportId}', '[
        {"anonymousEvalId":"eval_a"},
        {"anonymousEvalId":"eval_other"}
      ]'::jsonb)
    `);
  } catch (error) {
    rejected = error instanceof Error ? error.message : String(error);
  }
  assert.match(rejected, /unknown_id/);
  const stillTwo = await one(`select count(*)::int as n from public.assessment_final_combined_ai_staging`);
  assert.equal(stillTwo.n, 2);

  let unsavedRejected = "";
  try {
    await db.query(
      `select public.import_final_combined_ai_results($1::uuid, $2::jsonb)`,
      [exportId, JSON.stringify([{
        ...payload[1],
        form3: { status: "unevaluable", unevaluableReason: "なし", items: [{ score: 3 }] },
      }])],
    );
  } catch (error) {
    unsavedRejected = error instanceof Error ? error.message : String(error);
  }
  assert.match(unsavedRejected, /unsaved_score/);

  let finalizeRejected = "";
  try {
    await db.query(
      `select public.import_final_combined_ai_results($1::uuid, $2::jsonb)`,
      [exportId, JSON.stringify([{ ...payload[0], autoFinalize: true }])],
    );
  } catch (error) {
    finalizeRejected = error instanceof Error ? error.message : String(error);
  }
  assert.match(finalizeRejected, /forbidden_decision/);
  const stillTwoAfterRejects = await one(`select count(*)::int as n from public.assessment_final_combined_ai_staging`);
  assert.equal(stillTwoAfterRejects.n, 2);

  const duplicateExport = await one(`
    select public.record_final_combined_ai_export(
      '${MILESTONE}',
      '[{"anonymousEvalId":"eval_dup_a","submissionId":"${SUBMISSION}","materialId":null},{"anonymousEvalId":"eval_dup_b","submissionId":"${SUBMISSION}","materialId":null}]'::jsonb,
      2
    ) as result
  `);
  assert.equal((duplicateExport.result as { error?: string }).error, "duplicate_student");
  await db.exec(`update public.profiles set exclude_from_assessment = true where id = '${SUBMITTED}'`);
  const excludedExport = await one(`
    select public.record_final_combined_ai_export(
      '${MILESTONE}',
      '[{"anonymousEvalId":"eval_excluded","submissionId":"${SUBMISSION}","materialId":null}]'::jsonb,
      1
    ) as result
  `);
  assert.equal((excludedExport.result as { error?: string }).error, "excluded");
  await db.exec(`update public.profiles set exclude_from_assessment = false where id = '${SUBMITTED}'`);

  const row = await one(`select id from public.assessment_final_combined_ai_staging where anonymous_eval_id = '${form2OnlyId}'`);
  const disposed = await one(
    `select public.dispose_final_combined_ai_candidate('${row.id}', 'accepted', '教員確認') as result`,
  );
  assert.equal((disposed.result as { disposition: string }).disposition, "accepted");
  const reviewsFinal = await one(`select count(*)::int as n from public.assessment_reviews`);
  assert.equal(reviewsFinal.n, 1);
  const submissionsFinal = await one(`select count(*)::int as n from public.assessment_submissions`);
  assert.equal(submissionsFinal.n, 1);

  await db.close();
  console.log("unsubmitted evaluation material: ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
