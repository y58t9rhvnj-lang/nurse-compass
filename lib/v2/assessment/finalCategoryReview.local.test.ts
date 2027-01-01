/**
 * Applies 0042 to embedded PostgreSQL with fictional students.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCategoryReview.local.test.ts
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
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
const STUDENT_A = "10000000-0000-4000-8000-000000000001";
const STUDENT_B = "10000000-0000-4000-8000-000000000002";
const STUDENT_U = "10000000-0000-4000-8000-000000000003";
const CYCLE = "33333333-3333-4333-8333-333333333333";
const MILESTONE = "44444444-4444-4444-8444-444444444444";
const SUB_A = "20000000-0000-4000-8000-000000000001";
const SUB_B = "20000000-0000-4000-8000-000000000002";
const CAP_A = "30000000-0000-4000-8000-000000000001";
const MATERIAL_U = "50000000-0000-4000-8000-000000000001";
const EXPORT = "60000000-0000-4000-8000-000000000001";
const STAGING_A = "70000000-0000-4000-8000-000000000001";
const STAGING_U = "70000000-0000-4000-8000-000000000002";
const LEGACY = "40000000-0000-4000-8000-000000000001";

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
      id uuid primary key, role text not null, organization_id uuid not null, is_active boolean not null default true
    );
    create or replace function public.is_staff() returns boolean language sql stable as $$
      select exists (select 1 from public.profiles where id = auth.uid() and is_active and role in ('teacher','admin'))
    $$;
    create or replace function public.current_organization_id() returns uuid language sql stable as $$
      select organization_id from public.profiles where id = auth.uid()
    $$;
    create table public.assessment_cycles (id uuid primary key, organization_id uuid not null, title text);
    create table public.assessment_milestones (
      id uuid primary key, organization_id uuid not null, assessment_cycle_id uuid not null,
      milestone_type text not null, title text not null
    );
    create table public.assessment_submissions (
      id uuid primary key, organization_id uuid not null, assessment_milestone_id uuid not null,
      assessment_cycle_id uuid not null, student_user_id uuid not null, is_withdrawn boolean not null default false
    );
    create table public.assessment_reviews (
      id uuid primary key, assessment_submission_id uuid not null, private_note text not null, rubric_scores jsonb not null default '{}'::jsonb
    );
    create table public.assessment_unsubmitted_evaluation_materials (
      id uuid primary key, organization_id uuid not null, assessment_milestone_id uuid not null,
      assessment_cycle_id uuid not null, student_user_id uuid not null
    );
    create table public.assessment_final_combined_ai_exports (
      id uuid primary key, organization_id uuid not null, assessment_milestone_id uuid not null
    );
    create table public.assessment_final_combined_ai_staging (
      id uuid primary key, organization_id uuid not null, assessment_milestone_id uuid not null,
      export_id uuid not null, anonymous_eval_id text not null,
      assessment_submission_id uuid null, unsubmitted_material_id uuid null,
      normalized_result jsonb not null
    );
    create table public.assessment_final_related_diagram_captures (
      id uuid primary key, organization_id uuid not null, assessment_submission_id uuid not null,
      assessment_milestone_id uuid not null, student_user_id uuid not null
    );
    create table public.assessment_final_related_diagram_reviews (
      id uuid primary key default gen_random_uuid(),
      capture_id uuid not null unique,
      organization_id uuid not null,
      rubric_scores jsonb not null default '{}'::jsonb,
      overall_comment text not null default '',
      strengths_comment text not null default '',
      next_steps_comment text not null default '',
      missing_information_comment text not null default '',
      private_note text not null default '',
      status text not null default 'draft',
      updated_at timestamptz not null default now(),
      updated_by uuid not null
    );
  `);

  const imported = exampleFinalCombinedAiImport({
    complete: "eval_aaaaaaaa",
    form2Only: "eval_bbbbbbbb",
    teacherReview: "eval_cccccccc",
  });
  const completeJson = JSON.stringify(imported.results[0]).replace(/'/g, "''");
  const form2OnlyJson = JSON.stringify(imported.results[1]).replace(/'/g, "''");

  await db.exec(readFileSync("supabase/migrations/0042_final_category_reviews_and_adoption.sql", "utf8"));
  await db.exec(`
    insert into auth.users (id) values ('${TEACHER}'), ('${STUDENT_A}'), ('${STUDENT_B}'), ('${STUDENT_U}');
    insert into public.organizations (id) values ('${ORG}');
    insert into public.profiles (id, role, organization_id) values
      ('${TEACHER}', 'teacher', '${ORG}'),
      ('${STUDENT_A}', 'student', '${ORG}'),
      ('${STUDENT_B}', 'student', '${ORG}'),
      ('${STUDENT_U}', 'student', '${ORG}');
    insert into public.assessment_cycles (id, organization_id, title) values ('${CYCLE}', '${ORG}', 'cycle');
    insert into public.assessment_milestones (id, organization_id, assessment_cycle_id, milestone_type, title)
      values ('${MILESTONE}', '${ORG}', '${CYCLE}', 'final', '最終提出');
    insert into public.assessment_submissions (id, organization_id, assessment_milestone_id, assessment_cycle_id, student_user_id)
      values ('${SUB_A}', '${ORG}', '${MILESTONE}', '${CYCLE}', '${STUDENT_A}'),
             ('${SUB_B}', '${ORG}', '${MILESTONE}', '${CYCLE}', '${STUDENT_B}');
    insert into public.assessment_reviews (id, assessment_submission_id, private_note, rubric_scores)
      values ('${LEGACY}', '${SUB_A}', '既存下書き', '{"information_gathering":5}'::jsonb);
    insert into public.assessment_unsubmitted_evaluation_materials
      (id, organization_id, assessment_milestone_id, assessment_cycle_id, student_user_id)
      values ('${MATERIAL_U}', '${ORG}', '${MILESTONE}', '${CYCLE}', '${STUDENT_U}');
    insert into public.assessment_final_combined_ai_exports (id, organization_id, assessment_milestone_id)
      values ('${EXPORT}', '${ORG}', '${MILESTONE}');
    insert into public.assessment_final_combined_ai_staging
      (id, organization_id, assessment_milestone_id, export_id, anonymous_eval_id, assessment_submission_id, unsubmitted_material_id, normalized_result)
      values
      ('${STAGING_A}', '${ORG}', '${MILESTONE}', '${EXPORT}', 'eval_aaaaaaaa', '${SUB_A}', null, '${completeJson}'::jsonb),
      ('${STAGING_U}', '${ORG}', '${MILESTONE}', '${EXPORT}', 'eval_bbbbbbbb', null, '${MATERIAL_U}', '${form2OnlyJson}'::jsonb);
    insert into public.assessment_final_related_diagram_captures
      (id, organization_id, assessment_submission_id, assessment_milestone_id, student_user_id)
      values ('${CAP_A}', '${ORG}', '${SUB_A}', '${MILESTONE}', '${STUDENT_A}');
    select set_config('request.jwt.claim.sub', '${TEACHER}', false);
  `);

  const itemAdopt = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING_A}', 'item', 'form2', array['information_gathering'], 'fill_empty', false
    ) as result
  `);
  assert.equal((itemAdopt.result as { ok: boolean }).ok, true);
  const afterItem = await one(`select rubric_scores->>'information_gathering' as score from public.assessment_final_category_reviews where category = 'form2'`);
  assert.equal(afterItem.score, "3");

  await db.exec(`
    update public.assessment_final_category_reviews
    set rubric_scores = jsonb_set(rubric_scores, '{information_gathering}', '5'::jsonb),
        item_rationales = jsonb_set(coalesce(item_rationales, '{}'::jsonb), '{information_gathering}', '"教員修正"'::jsonb)
    where category = 'form2'
  `);
  await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING_A}', 'category', 'form2', array[]::text[], 'fill_empty', false
    ) as result
  `);
  const protectedScore = await one(`select rubric_scores->>'information_gathering' as score, rubric_scores->>'relating_information' as other from public.assessment_final_category_reviews where category = 'form2'`);
  assert.equal(protectedScore.score, "5");
  assert.equal(protectedScore.other, "3");

  const studentAdopt = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING_A}', 'student', null, array[]::text[], 'fill_empty', false
    ) as result
  `);
  const adoptionId = (studentAdopt.result as { adoptionId: string }).adoptionId;
  const level = await one(`select rubric_scores->>'overall_level' as level, rubric_scores->>'rd1_form3_continuity' as rd1 from public.assessment_final_related_diagram_reviews`);
  assert.equal(level.level, "3");
  assert.equal(level.rd1, null);

  const aiStill = await one(`select normalized_result->'form2'->'items'->0->>'score' as score from public.assessment_final_combined_ai_staging where id = '${STAGING_A}'`);
  assert.equal(aiStill.score, "3");
  const legacy = await one(`select private_note, rubric_scores->>'information_gathering' as score from public.assessment_reviews where id = '${LEGACY}'`);
  assert.equal(legacy.private_note, "既存下書き");
  assert.equal(legacy.score, "5");

  const form2RowsBefore = await one(`select count(*)::int as n from public.assessment_final_category_reviews where category = 'form2' and assessment_submission_id = '${SUB_A}'`);
  await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING_A}', 'category', 'form2', array[]::text[], 'fill_empty', false
    ) as result
  `);
  const form2RowsAfter = await one(`select count(*)::int as n from public.assessment_final_category_reviews where category = 'form2' and assessment_submission_id = '${SUB_A}'`);
  assert.equal(form2RowsBefore.n, 1);
  assert.equal(form2RowsAfter.n, 1);
  const otherStudentRows = await one(`select count(*)::int as n from public.assessment_final_category_reviews where student_user_id = '${STUDENT_B}'`);
  assert.equal(otherStudentRows.n, 0);

  const modified = await one(`
    select public.save_final_category_review(
      '${MILESTONE}', '${STUDENT_A}', 'form2', '${SUB_A}', null,
      '{"information_gathering":5,"relating_information":3,"interpretation_analysis":3,"clarity_of_evidence":3,"awareness_of_gaps":3,"patient_understanding":3,"overall_integration":3}'::jsonb,
      '{"information_gathering":"教員修正"}'::jsonb,
      '教員コメント', '', '', '', '内部メモ', 'draft'
    ) as result
  `);
  assert.equal((modified.result as { ok: boolean }).ok, true);

  const canceled = await one(`select public.cancel_final_combined_ai_adoption('${adoptionId}') as result`);
  assert.equal((canceled.result as { ok: boolean }).ok, true);
  const afterCancel = await one(`
    select rubric_scores->>'information_gathering' as score,
           item_rationales->>'information_gathering' as rationale,
           overall_comment
    from public.assessment_final_category_reviews
    where category = 'form2' and assessment_submission_id = '${SUB_A}'
  `);
  assert.equal(afterCancel.score, "5");
  assert.equal(afterCancel.rationale, "教員修正");
  assert.equal(afterCancel.overall_comment, "教員コメント");

  const saved = await one(`
    select public.save_final_category_review(
      '${MILESTONE}', '${STUDENT_A}', 'summative', '${SUB_A}', null,
      '{"information_gathering":4}'::jsonb, '{"information_gathering":"教員理由"}'::jsonb,
      '総括', '', '', '', '内部メモ', 'draft'
    ) as result
  `);
  assert.equal((saved.result as { ok: boolean }).ok, true);
  const redisplay = await one(`select id, rubric_scores->>'information_gathering' as score, overall_comment from public.assessment_final_category_reviews where category = 'summative'`);
  assert.equal(redisplay.score, "4");
  assert.equal(redisplay.overall_comment, "総括");
  const draftId = redisplay.id as string;

  await db.exec(`select set_config('request.jwt.claim.sub', '${STUDENT_A}', false)`);
  const draftHidden = await one(`select public.get_my_returned_final_category_review('${draftId}', 'summative') as result`);
  assert.equal((draftHidden.result as { ok: boolean }).ok, false);
  const draftList = await one(`select public.list_my_returned_final_category_reviews() as result`);
  assert.equal(((draftList.result as { items: unknown[] }).items ?? []).length, 0);

  await db.exec(`select set_config('request.jwt.claim.sub', '${TEACHER}', false)`);
  const completed = await one(`
    select public.save_final_category_review(
      '${MILESTONE}', '${STUDENT_A}', 'summative', '${SUB_A}', null,
      '{"information_gathering":4}'::jsonb, '{"information_gathering":"教員理由"}'::jsonb,
      '総括', '', '', '', '内部メモ', 'completed'
    ) as result
  `);
  const reviewId = (completed.result as { reviewId: string }).reviewId;

  await db.exec(`select set_config('request.jwt.claim.sub', '${STUDENT_A}', false)`);
  const completedHidden = await one(`select public.get_my_returned_final_category_review('${reviewId}', 'summative') as result`);
  assert.equal((completedHidden.result as { ok: boolean }).ok, false);
  const completedList = await one(`select public.list_my_returned_final_category_reviews() as result`);
  assert.equal(((completedList.result as { items: unknown[] }).items ?? []).length, 0);

  await db.exec(`select set_config('request.jwt.claim.sub', '${TEACHER}', false)`);
  const returned = await one(`select public.return_final_category_review('${reviewId}') as result`);
  assert.equal((returned.result as { ok: boolean }).ok, true);

  await db.exec(`select set_config('request.jwt.claim.sub', '${STUDENT_A}', false)`);
  const mine = await one(`select public.get_my_returned_final_category_review('${reviewId}', 'summative') as result`);
  assert.equal((mine.result as { ok: boolean }).ok, true);
  assert.equal((mine.result as { review: { privateNote?: string } }).review.privateNote, undefined);
  assert.equal((mine.result as { review: { overallComment: string } }).review.overallComment, "総括");

  await db.exec(`select set_config('request.jwt.claim.sub', '${STUDENT_B}', false)`);
  const other = await one(`select public.get_my_returned_final_category_review('${reviewId}', 'summative') as result`);
  assert.equal((other.result as { ok: boolean }).ok, false);

  await db.exec(`select set_config('request.jwt.claim.sub', '${TEACHER}', false)`);
  const unsubmitted = await one(`
    select public.save_final_category_review(
      '${MILESTONE}', '${STUDENT_U}', 'form2', null, '${MATERIAL_U}',
      '{"information_gathering":2}'::jsonb, '{}'::jsonb,
      '', '', '', '', '', 'draft'
    ) as result
  `);
  assert.equal((unsubmitted.result as { ok: boolean }).ok, true);
  const submissions = await one(`select count(*)::int as n from public.assessment_submissions`);
  assert.equal(submissions.n, 2);

  const unevaluable = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING_U}', 'category', 'form3', array[]::text[], 'fill_empty', false
    ) as result
  `);
  assert.equal((unevaluable.result as { ok: boolean }).ok, true);
  const form3 = await one(`select rubric_scores from public.assessment_final_category_reviews where category = 'form3' and unsubmitted_material_id = '${MATERIAL_U}'`);
  assert.equal(JSON.stringify(form3.rubric_scores ?? {}), "{}");

  const form3Adopt = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING_A}', 'category', 'form3', array[]::text[], 'fill_empty', false
    ) as result
  `);
  const form3AdoptionId = (form3Adopt.result as { adoptionId: string }).adoptionId;
  const form3Saved = await one(`
    select public.save_final_category_review(
      '${MILESTONE}', '${STUDENT_A}', 'form3', '${SUB_A}', null,
      '{"information_gathering":4,"relating_information":3,"interpretation_analysis":3,"clarity_of_evidence":3,"awareness_of_gaps":3,"patient_understanding":3,"overall_integration":3}'::jsonb,
      '{"information_gathering":"教員が直した","relating_information":"提出された記述から既存の観点で候補にしました。","interpretation_analysis":"提出された記述から既存の観点で候補にしました。","clarity_of_evidence":"提出された記述から既存の観点で候補にしました。","awareness_of_gaps":"提出された記述から既存の観点で候補にしました。","patient_understanding":"提出された記述から既存の観点で候補にしました。","overall_integration":"提出された記述から既存の観点で候補にしました。"}'::jsonb,
      '', '', '', '', '', 'draft'
    ) as result
  `);
  assert.equal((form3Saved.result as { ok: boolean }).ok, true);
  const form3Canceled = await one(`select public.cancel_final_combined_ai_adoption('${form3AdoptionId}') as result`);
  assert.equal((form3Canceled.result as { ok: boolean }).ok, true);
  const form3AfterCancel = await one(`
    select rubric_scores->>'information_gathering' as kept,
           rubric_scores->>'relating_information' as reverted
    from public.assessment_final_category_reviews
    where category = 'form3' and assessment_submission_id = '${SUB_A}'
  `);
  assert.equal(form3AfterCancel.kept, "4");
  assert.equal(form3AfterCancel.reverted, null);

  await db.exec(`select set_config('request.jwt.claim.sub', '${STUDENT_B}', false)`);
  const studentBAdopt = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING_A}', 'category', 'form2', array[]::text[], 'fill_empty', false
    ) as result
  `);
  assert.equal((studentBAdopt.result as { ok: boolean }).ok, false);

  await db.close();
  console.log("final category review local postgresql checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
