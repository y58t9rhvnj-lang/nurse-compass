/**
 * Applies 0042 then 0043 and checks comment adoption, protection, cancel, and 0042 compatibility.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalAdoptionComments0043.local.test.ts
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { adoptionFeedback } from "@/lib/v2/assessment/adoptionFeedback";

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
const STUDENT = "10000000-0000-4000-8000-000000000001";
const CYCLE = "33333333-3333-4333-8333-333333333333";
const MILESTONE = "44444444-4444-4444-8444-444444444444";
const SUB = "20000000-0000-4000-8000-000000000001";
const CAP = "30000000-0000-4000-8000-000000000001";
const EXPORT = "60000000-0000-4000-8000-000000000001";
const STAGING = "70000000-0000-4000-8000-000000000001";
const STUDENT_B = "10000000-0000-4000-8000-000000000002";
const SUB_B = "20000000-0000-4000-8000-000000000002";
const CAP_B = "30000000-0000-4000-8000-000000000002";
const STAGING_B = "70000000-0000-4000-8000-000000000002";

async function main() {
  const db = new PGlite();
  const one = async (sql: string, params?: unknown[]) => (await db.query(sql, params)).rows[0] ?? {};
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

  const fictional = JSON.parse(
    readFileSync("docs/version2/ai/final-combined-fictional-5/評価結果_匿名5件.json", "utf8"),
  ) as { results: unknown[] };
  const resultJson = JSON.stringify(fictional.results[0]).replace(/'/g, "''");
  const feedback = adoptionFeedback(fictional.results[0]);
  const feedbackJson = JSON.stringify({ ...feedback, commentsOnly: false }).replace(/'/g, "''");
  const commentsOnlyJson = JSON.stringify({ ...feedback, commentsOnly: true }).replace(/'/g, "''");

  await db.exec(readFileSync("supabase/migrations/0042_final_category_reviews_and_adoption.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0043_adoption_comments.sql", "utf8"));
  await db.exec(`
    insert into auth.users (id) values ('${TEACHER}'), ('${STUDENT}'), ('${STUDENT_B}');
    insert into public.organizations (id) values ('${ORG}');
    insert into public.profiles (id, role, organization_id) values
      ('${TEACHER}', 'teacher', '${ORG}'),
      ('${STUDENT}', 'student', '${ORG}'),
      ('${STUDENT_B}', 'student', '${ORG}');
    insert into public.assessment_cycles (id, organization_id, title) values ('${CYCLE}', '${ORG}', 'cycle');
    insert into public.assessment_milestones (id, organization_id, assessment_cycle_id, milestone_type, title)
      values ('${MILESTONE}', '${ORG}', '${CYCLE}', 'final', '最終提出');
    insert into public.assessment_submissions (id, organization_id, assessment_milestone_id, assessment_cycle_id, student_user_id)
      values ('${SUB}', '${ORG}', '${MILESTONE}', '${CYCLE}', '${STUDENT}'),
             ('${SUB_B}', '${ORG}', '${MILESTONE}', '${CYCLE}', '${STUDENT_B}');
    insert into public.assessment_final_combined_ai_exports (id, organization_id, assessment_milestone_id)
      values ('${EXPORT}', '${ORG}', '${MILESTONE}');
    insert into public.assessment_final_combined_ai_staging
      (id, organization_id, assessment_milestone_id, export_id, anonymous_eval_id, assessment_submission_id, unsubmitted_material_id, normalized_result)
      values ('${STAGING}', '${ORG}', '${MILESTONE}', '${EXPORT}', 'eval_fictional', '${SUB}', null, '${resultJson}'::jsonb),
             ('${STAGING_B}', '${ORG}', '${MILESTONE}', '${EXPORT}', 'eval_fictional_b', '${SUB_B}', null, '${resultJson}'::jsonb);
    insert into public.assessment_final_related_diagram_captures
      (id, organization_id, assessment_submission_id, assessment_milestone_id, student_user_id)
      values ('${CAP}', '${ORG}', '${SUB}', '${MILESTONE}', '${STUDENT}'),
             ('${CAP_B}', '${ORG}', '${SUB_B}', '${MILESTONE}', '${STUDENT_B}');
    insert into public.assessment_final_related_diagram_reviews
      (capture_id, organization_id, rubric_scores, overall_comment, status, updated_by)
      values ('${CAP}', '${ORG}', '{"overall_level":2}'::jsonb, '教員の既存コメント', 'draft', '${TEACHER}');
    insert into public.assessment_final_category_reviews (
      organization_id, assessment_cycle_id, assessment_milestone_id, student_user_id,
      category, assessment_submission_id, rubric_scores, item_rationales,
      overall_comment, strengths_comment, next_steps_comment, missing_information_comment,
      private_note, status, created_by, updated_by
    ) values (
      '${ORG}', '${CYCLE}', '${MILESTONE}', '${STUDENT}',
      'form2', '${SUB}', '{"information_gathering":5}'::jsonb, '{"information_gathering":"教員理由"}'::jsonb,
      '教員の総合', '', '', '', '内部メモ', 'draft', '${TEACHER}', '${TEACHER}'
    );
    select set_config('request.jwt.claim.sub', '${TEACHER}', false);
  `);

  const sixArg = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING}', 'category', 'form3', array[]::text[], 'fill_empty', false
    ) as result
  `);
  assert.equal((sixArg.result as { ok: boolean }).ok, true);
  const form3AfterSix = await one(`
    select rubric_scores->>'information_gathering' as score, overall_comment
    from public.assessment_final_category_reviews where category = 'form3'
  `);
  assert.equal(form3AfterSix.score, "4");
  assert.equal(form3AfterSix.overall_comment, "");

  const sevenArg = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING}', 'category', 'form2', array[]::text[], 'fill_empty', false, '${feedbackJson}'::jsonb
    ) as result
  `);
  assert.equal((sevenArg.result as { ok: boolean }).ok, true);
  const form2 = await one(`
    select rubric_scores->>'information_gathering' as kept,
           rubric_scores->>'relating_information' as adopted,
           item_rationales->>'relating_information' as rationale,
           overall_comment, strengths_comment, next_steps_comment, missing_information_comment,
           private_note
    from public.assessment_final_category_reviews where category = 'form2'
  `);
  assert.equal(form2.kept, "5");
  assert.equal(form2.adopted, "5");
  assert.match(String(form2.rationale), /一つの関係として捉えている/);
  assert.equal(form2.overall_comment, "教員の総合");
  assert.equal(form2.strengths_comment, feedback.form2.strengths_comment);
  assert.equal(form2.next_steps_comment, feedback.form2.next_steps_comment);
  assert.equal(form2.missing_information_comment, feedback.form2.missing_information_comment);
  assert.equal(form2.private_note, "内部メモ");
  const form2Reasons = await one(`
    select item_rationales->>'relating_information' as teacher_reason,
           student_item_rationales->>'relating_information' as student_reason
    from public.assessment_final_category_reviews where category = 'form2'
  `);
  assert.match(String(form2Reasons.teacher_reason), /一つの関係として捉えている/);
  assert.ok(String(form2Reasons.student_reason ?? "").length > 0);
  assert.doesNotMatch(String(form2Reasons.student_reason), /教員|専用欄|snapshot|判断した|という点に着目し/);
  assert.notEqual(form2Reasons.student_reason, form2Reasons.teacher_reason);

  const commentsOnly = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING}', 'category', 'related_diagram', array[]::text[], 'fill_empty', false, '${commentsOnlyJson}'::jsonb
    ) as result
  `);
  assert.equal((commentsOnly.result as { ok: boolean }).ok, true);
  const related = await one(`
    select rubric_scores->>'overall_level' as level, overall_comment, strengths_comment, adopted_level
    from public.assessment_final_related_diagram_reviews
  `);
  assert.equal(related.level, "2");
  assert.equal(related.overall_comment, "教員の既存コメント");
  assert.equal(related.strengths_comment, feedback.related_diagram.strengths_comment);
  assert.equal(related.adopted_level, null);

  await db.exec(`
    update public.assessment_final_category_reviews
    set strengths_comment = '教員が直した良い点'
    where category = 'form2'
  `);
  const form2Adoption = (sevenArg.result as { adoptionId: string }).adoptionId;
  const cancelForm2 = await one(`select public.cancel_final_combined_ai_adoption('${form2Adoption}') as result`);
  assert.equal((cancelForm2.result as { ok: boolean }).ok, false);

  const latest = await one(`
    select id from public.assessment_final_combined_ai_adoptions
    where canceled_at is null order by created_at desc limit 1
  `);
  const canceled = await one(`select public.cancel_final_combined_ai_adoption('${latest.id}') as result`);
  assert.equal((canceled.result as { ok: boolean }).ok, true);
  const relatedAfterCancel = await one(`
    select rubric_scores->>'overall_level' as level, overall_comment, strengths_comment
    from public.assessment_final_related_diagram_reviews
  `);
  assert.equal(relatedAfterCancel.level, "2");
  assert.equal(relatedAfterCancel.overall_comment, "教員の既存コメント");
  assert.equal(relatedAfterCancel.strengths_comment, "");

  const form2AfterStale = await one(`
    select strengths_comment, overall_comment, rubric_scores->>'information_gathering' as kept
    from public.assessment_final_category_reviews where category = 'form2'
  `);
  assert.equal(form2AfterStale.strengths_comment, "教員が直した良い点");
  assert.equal(form2AfterStale.overall_comment, "教員の総合");
  assert.equal(form2AfterStale.kept, "5");

  const aiStill = await one(`select normalized_result->'form2'->'items'->0->>'score' as score from public.assessment_final_combined_ai_staging where id = '${STAGING}'`);
  assert.ok(aiStill.score);

  const studentAdopt = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING}', 'student', null, array[]::text[], 'fill_empty', false, '${feedbackJson}'::jsonb
    ) as result
  `);
  assert.equal((studentAdopt.result as { ok: boolean }).ok, true);
  const form2Protected = await one(`
    select rubric_scores->>'information_gathering' as kept,
           overall_comment, strengths_comment,
           student_item_rationales->>'relating_information' as student_reason
    from public.assessment_final_category_reviews where category = 'form2'
  `);
  assert.equal(form2Protected.kept, "5");
  assert.equal(form2Protected.overall_comment, "教員の総合");
  assert.equal(form2Protected.strengths_comment, "教員が直した良い点");
  assert.ok(String(form2Protected.student_reason ?? "").length > 0);
  const form3Adopted = await one(`
    select rubric_scores->>'relating_information' as score,
           student_item_rationales->>'relating_information' as student_reason,
           overall_comment
    from public.assessment_final_category_reviews where category = 'form3'
  `);
  assert.ok(form3Adopted.score);
  assert.ok(String(form3Adopted.student_reason ?? "").length > 0);
  assert.equal(form3Adopted.overall_comment, feedback.form3.overall_comment ?? "");
  const relatedProtected = await one(`
    select rubric_scores->>'overall_level' as level, overall_comment, adopted_level
    from public.assessment_final_related_diagram_reviews
  `);
  assert.equal(relatedProtected.level, "2");
  assert.equal(relatedProtected.overall_comment, "教員の既存コメント");
  assert.equal(relatedProtected.adopted_level, null);

  const emptyLevelAdopt = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING_B}', 'student', null, array[]::text[], 'fill_empty', false, '${feedbackJson}'::jsonb
    ) as result
  `);
  assert.equal((emptyLevelAdopt.result as { ok: boolean }).ok, true);
  const filled = await one(`
    select
      (select rubric_scores->>'information_gathering' from public.assessment_final_category_reviews
        where assessment_submission_id = '${SUB_B}' and category = 'form2') as form2_score,
      (select student_item_rationales->>'relating_information' from public.assessment_final_category_reviews
        where assessment_submission_id = '${SUB_B}' and category = 'form2') as form2_student_reason,
      (select overall_comment from public.assessment_final_category_reviews
        where assessment_submission_id = '${SUB_B}' and category = 'form2') as form2_overall,
      (select rubric_scores->>'overall_level' from public.assessment_final_related_diagram_reviews
        where capture_id = '${CAP_B}') as level,
      (select adopted_level::text from public.assessment_final_related_diagram_reviews
        where capture_id = '${CAP_B}') as adopted_level
  `);
  assert.ok(filled.form2_score);
  assert.ok(String(filled.form2_student_reason ?? "").length > 0);
  assert.equal(filled.form2_overall, feedback.form2.overall_comment ?? "");
  assert.equal(filled.level, "4");
  assert.equal(filled.adopted_level, "4");

  await db.exec(`
    update public.assessment_final_category_reviews
    set status = 'completed', returned_at = now(), return_revoked_at = null
    where category = 'form2'
  `);
  await db.exec(`select set_config('request.jwt.claim.sub', '${STUDENT}', false)`);
  const form2Id = await one(`select id from public.assessment_final_category_reviews where category = 'form2'`);
  const mine = await one(`select public.get_my_returned_final_category_review('${form2Id.id}', 'form2') as result`);
  const review = (mine.result as { review?: Record<string, unknown> }).review ?? {};
  assert.equal((mine.result as { ok: boolean }).ok, true);
  assert.equal("itemRationales" in review, false);
  assert.equal("privateNote" in review, false);
  assert.ok(review.studentItemRationales);
  assert.equal(JSON.stringify(review).includes("専用欄"), false);
  assert.equal(JSON.stringify(review).includes("教員理由"), false);

  await db.exec(`select set_config('request.jwt.claim.sub', '${TEACHER}', false)`);
  const emptyDraft = await one(`
    select public.save_final_category_review(
      '${MILESTONE}', '${STUDENT}', 'form3', '${SUB}', null,
      '{"information_gathering":4,"relating_information":4}'::jsonb,
      '{"information_gathering":"教員理由"}'::jsonb,
      '', '', '', '', '', 'draft',
      '{"information_gathering":"学生向け理由"}'::jsonb
    ) as result
  `);
  assert.equal((emptyDraft.result as { ok: boolean }).ok, true);
  const emptyComplete = await one(`
    select public.save_final_category_review(
      '${MILESTONE}', '${STUDENT}', 'form3', '${SUB}', null,
      '{"information_gathering":4,"relating_information":4}'::jsonb,
      '{"information_gathering":"教員理由"}'::jsonb,
      '', '', '', '', '', 'completed',
      '{"information_gathering":"学生向け理由"}'::jsonb
    ) as result
  `);
  assert.equal((emptyComplete.result as { ok: boolean }).ok, true);
  const form3Id = await one(`select id from public.assessment_final_category_reviews where category = 'form3'`);
  const returnedEmpty = await one(`select public.return_final_category_review('${form3Id.id}') as result`);
  assert.equal((returnedEmpty.result as { ok: boolean }).ok, true);
  await db.exec(`select set_config('request.jwt.claim.sub', '${STUDENT}', false)`);
  const emptyMine = await one(`select public.get_my_returned_final_category_review('${form3Id.id}', 'form3') as result`);
  const emptyReview = (emptyMine.result as { review?: Record<string, unknown> }).review ?? {};
  assert.equal((emptyMine.result as { ok: boolean }).ok, true);
  assert.equal(emptyReview.overallComment, "");
  assert.equal(emptyReview.strengthsComment, "");
  assert.equal(emptyReview.nextStepsComment, "");
  assert.equal(emptyReview.missingInformationComment, "");
  assert.equal("itemRationales" in emptyReview, false);

  await db.exec(`select set_config('request.jwt.claim.sub', '${TEACHER}', false)`);
  const legacySave = await one(`
    select public.save_final_category_review(
      '${MILESTONE}', '${STUDENT}', 'summative', '${SUB}', null,
      '{"information_gathering":3}'::jsonb, '{}'::jsonb,
      '', '', '', '', '', 'draft'
    ) as result
  `);
  assert.equal((legacySave.result as { ok: boolean }).ok, true);

  const relatedEmpty = await one(`
    select public.save_final_related_diagram_review_target(
      '${CAP}', null,
      '{"rd1_form3_continuity":3,"rd2_relation_validity":3,"rd3_cross_pattern_integration":3,"rd4_nursing_problem_focus":3,"overall_level":2}'::jsonb,
      '', '', '', '', '', 'completed'
    ) as result
  `);
  assert.equal((relatedEmpty.result as { ok: boolean }).ok, true);
  const relatedId = await one(`select id from public.assessment_final_related_diagram_reviews where capture_id = '${CAP}'`);
  const relatedReturned = await one(`select public.return_final_related_diagram_review('${relatedId.id}') as result`);
  assert.equal((relatedReturned.result as { ok: boolean }).ok, true);

  await db.close();
  console.log("0043 adoption comment local checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
