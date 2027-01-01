/**
 * Applies 0042, 0043, then 0044 and checks RD additional import, adoption, protection, cancel, and original preservation.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalRelatedDiagramRdAi0044.local.test.ts
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { adoptionFeedback } from "@/lib/v2/assessment/adoptionFeedback";
import { validateFinalRelatedDiagramRdAiResult } from "@/lib/v2/assessment/finalRelatedDiagramRdAi";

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
  ) as { results: Array<{ anonymousEvalId: string; relatedDiagram: { level: number } }> };
  const rdPack = JSON.parse(
    readFileSync("docs/version2/ai/final-combined-fictional-5/関連図RD追加評価_匿名5件.json", "utf8"),
  ) as { results: unknown[] };
  const complete = fictional.results.find((row) => row.anonymousEvalId === "eval_f5f7af36405a277b") ?? fictional.results[0];
  const rdRow = (rdPack.results as Array<{ anonymousEvalId: string }>).find((row) => row.anonymousEvalId === "eval_f5f7af36405a277b");
  const parsed = validateFinalRelatedDiagramRdAiResult({
    source: rdRow,
    expectedAnonymousEvalId: "eval_f5f7af36405a277b",
    existingLevel: complete.relatedDiagram.level,
    diagramSaved: true,
  });
  assert.equal(parsed.ok, true);
  const resultJson = JSON.stringify(complete).replace(/'/g, "''");
  const rdJson = JSON.stringify(parsed.normalized).replace(/'/g, "''");
  const feedback = adoptionFeedback(complete);
  const rdOnlyJson = JSON.stringify({ ...feedback, commentsOnly: false, rdOnly: true, relatedWhole: false }).replace(/'/g, "''");
  const relatedWholeJson = JSON.stringify({ ...feedback, commentsOnly: false, rdOnly: false, relatedWhole: true }).replace(/'/g, "''");
  const levelJson = JSON.stringify({ ...feedback, commentsOnly: false, rdOnly: false, relatedWhole: false }).replace(/'/g, "''");

  await db.exec(readFileSync("supabase/migrations/0042_final_category_reviews_and_adoption.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0043_adoption_comments.sql", "utf8"));
  await db.exec(readFileSync("supabase/migrations/0044_related_diagram_rd_ai.sql", "utf8"));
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
      values ('${STAGING}', '${ORG}', '${MILESTONE}', '${EXPORT}', 'eval_f5f7af36405a277b', '${SUB}', null, '${resultJson}'::jsonb),
             ('${STAGING_B}', '${ORG}', '${MILESTONE}', '${EXPORT}', 'eval_f5f7af36405a277b', '${SUB_B}', null, '${resultJson}'::jsonb);
    insert into public.assessment_final_related_diagram_captures
      (id, organization_id, assessment_submission_id, assessment_milestone_id, student_user_id)
      values ('${CAP}', '${ORG}', '${SUB}', '${MILESTONE}', '${STUDENT}'),
             ('${CAP_B}', '${ORG}', '${SUB_B}', '${MILESTONE}', '${STUDENT_B}');
    insert into public.assessment_final_related_diagram_reviews
      (capture_id, organization_id, rubric_scores, overall_comment, status, updated_by)
      values ('${CAP}', '${ORG}', '{"overall_level":4}'::jsonb, '教員の既存コメント', 'draft', '${TEACHER}');
    select set_config('request.jwt.claim.sub', '${TEACHER}', false);
  `);

  const originalBefore = await one(`select normalized_result->'relatedDiagram'->>'level' as level from public.assessment_final_combined_ai_staging where id = '${STAGING}'`);
  const imported = await one(`
    select public.import_final_related_diagram_rd_ai_results(
      '${MILESTONE}', '[${rdJson}]'::jsonb
    ) as result
  `);
  assert.equal((imported.result as { ok: boolean }).ok, true);
  await db.exec(`
    insert into public.assessment_final_related_diagram_rd_ai
      (organization_id, assessment_milestone_id, staging_id, anonymous_eval_id, normalized_result, created_by)
    select organization_id, assessment_milestone_id, '${STAGING_B}', anonymous_eval_id, normalized_result, created_by
    from public.assessment_final_related_diagram_rd_ai
    where staging_id = '${STAGING}'
  `);
  const originalAfter = await one(`select normalized_result->'relatedDiagram'->>'level' as level, normalized_result->'relatedDiagram'->'dimensionFindings' as findings from public.assessment_final_combined_ai_staging where id = '${STAGING}'`);
  assert.equal(originalAfter.level, originalBefore.level);
  assert.ok(originalAfter.findings);

  const levelAdopt = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING}', 'category', 'related_diagram', array[]::text[], 'fill_empty', false, '${levelJson}'::jsonb
    ) as result
  `);
  assert.equal((levelAdopt.result as { ok: boolean }).ok, true);
  const afterLevel = await one(`
    select rubric_scores->>'overall_level' as level, rubric_scores->>'rd1_form3_continuity' as rd1, overall_comment, adopted_level
    from public.assessment_final_related_diagram_reviews where capture_id = '${CAP}'
  `);
  assert.equal(afterLevel.level, "4");
  assert.equal(afterLevel.rd1, null);
  assert.equal(afterLevel.overall_comment, "教員の既存コメント");

  const rdOnly = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING}', 'category', 'related_diagram', array[]::text[], 'fill_empty', false, '${rdOnlyJson}'::jsonb
    ) as result
  `);
  assert.equal((rdOnly.result as { ok: boolean }).ok, true);
  const afterRd = await one(`
    select rubric_scores->>'rd1_form3_continuity' as rd1,
           rubric_scores->>'rd4_nursing_problem_focus' as rd4,
           rubric_scores->>'overall_level' as level,
           item_rationales->>'rd1_form3_continuity' as rationale,
           student_item_rationales->>'rd1_form3_continuity' as student_reason,
           overall_comment, adopted_level
    from public.assessment_final_related_diagram_reviews where capture_id = '${CAP}'
  `);
  assert.equal(afterRd.rd1, "4");
  assert.equal(afterRd.rd4, "4");
  assert.equal(afterRd.level, "4");
  assert.equal(afterRd.overall_comment, "教員の既存コメント");
  assert.ok(String(afterRd.rationale ?? "").length > 0);
  assert.ok(String(afterRd.student_reason ?? "").length > 0);
  assert.notEqual(afterRd.student_reason, afterRd.rationale);

  await db.exec(`
    update public.assessment_final_related_diagram_reviews
    set rubric_scores = jsonb_set(rubric_scores, '{rd2_relation_validity}', '2'::jsonb),
        item_rationales = jsonb_set(coalesce(item_rationales,'{}'::jsonb), '{rd2_relation_validity}', '"教員が直した理由"'::jsonb)
    where capture_id = '${CAP}'
  `);
  const protectedAdopt = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING}', 'item', 'related_diagram', array['rd2_relation_validity']::text[], 'fill_empty', false, '${rdOnlyJson}'::jsonb
    ) as result
  `);
  assert.equal((protectedAdopt.result as { ok: boolean }).ok, false);
  const kept = await one(`
    select rubric_scores->>'rd2_relation_validity' as rd2, item_rationales->>'rd2_relation_validity' as rationale
    from public.assessment_final_related_diagram_reviews where capture_id = '${CAP}'
  `);
  assert.equal(kept.rd2, "2");
  assert.equal(kept.rationale, "教員が直した理由");

  const latest = await one(`
    select id from public.assessment_final_combined_ai_adoptions
    where canceled_at is null order by created_at desc limit 1
  `);
  const canceled = await one(`select public.cancel_final_combined_ai_adoption('${latest.id}') as result`);
  assert.equal((canceled.result as { ok: boolean }).ok, true);
  const afterCancel = await one(`
    select rubric_scores->>'rd1_form3_continuity' as rd1,
           rubric_scores->>'rd2_relation_validity' as rd2,
           rubric_scores->>'overall_level' as level,
           overall_comment
    from public.assessment_final_related_diagram_reviews where capture_id = '${CAP}'
  `);
  assert.equal(afterCancel.rd1, null);
  assert.equal(afterCancel.rd2, "2");
  assert.equal(afterCancel.level, "4");
  assert.equal(afterCancel.overall_comment, "教員の既存コメント");

  const saved = await one(`
    select public.save_final_related_diagram_review_target(
      '${CAP}', null,
      '{"rd1_form3_continuity":3,"rd2_relation_validity":2,"rd3_cross_pattern_integration":3,"rd4_nursing_problem_focus":3,"overall_level":4}'::jsonb,
      '教員の既存コメント', '', '', '', '', 'draft',
      '{"rd1_form3_continuity":"教員理由"}'::jsonb,
      '{"rd1_form3_continuity":"学生向け理由"}'::jsonb
    ) as result
  `);
  assert.equal((saved.result as { ok: boolean }).ok, true);
  const reloaded = await one(`
    select rubric_scores->>'rd1_form3_continuity' as rd1,
           item_rationales->>'rd1_form3_continuity' as rationale,
           student_item_rationales->>'rd1_form3_continuity' as student_reason
    from public.assessment_final_related_diagram_reviews where capture_id = '${CAP}'
  `);
  assert.equal(reloaded.rd1, "3");
  assert.equal(reloaded.rationale, "教員理由");
  assert.equal(reloaded.student_reason, "学生向け理由");

  const whole = await one(`
    select public.adopt_final_combined_ai_candidate(
      '${STAGING_B}', 'category', 'related_diagram', array[]::text[], 'fill_empty', false, '${relatedWholeJson}'::jsonb
    ) as result
  `);
  assert.equal((whole.result as { ok: boolean }).ok, true);
  const afterWhole = await one(`
    select rubric_scores->>'rd1_form3_continuity' as rd1, rubric_scores->>'overall_level' as level, adopted_level::text as adopted_level
    from public.assessment_final_related_diagram_reviews where capture_id = '${CAP_B}'
  `);
  assert.equal(afterWhole.rd1, "4");
  assert.equal(afterWhole.level, "4");
  assert.equal(afterWhole.adopted_level, "4");

  await db.exec(`
    update public.assessment_final_related_diagram_reviews
    set status = 'completed', returned_at = now(), return_revoked_at = null
    where capture_id = '${CAP}'
  `);
  const relatedId = await one(`select id from public.assessment_final_related_diagram_reviews where capture_id = '${CAP}'`);
  await db.exec(`select set_config('request.jwt.claim.sub', '${STUDENT}', false)`);
  const mine = await one(`select public.get_my_returned_final_category_review('${relatedId.id}', 'related_diagram') as result`);
  const review = (mine.result as { review?: Record<string, unknown> }).review ?? {};
  assert.equal((mine.result as { ok: boolean }).ok, true);
  assert.equal("itemRationales" in review, false);
  assert.equal("privateNote" in review, false);
  assert.equal("teacherCheckItems" in review, false);
  assert.ok(review.studentItemRationales);
  assert.equal((review.rubricScores as { rd1_form3_continuity?: number }).rd1_form3_continuity, 3);

  await db.exec(`select set_config('request.jwt.claim.sub', '${STUDENT_B}', false)`);
  const other = await one(`select public.get_my_returned_final_category_review('${relatedId.id}', 'related_diagram') as result`);
  assert.equal((other.result as { ok: boolean }).ok, false);

  const originalStill = await one(`select normalized_result->'relatedDiagram'->>'level' as level from public.assessment_final_combined_ai_staging where id = '${STAGING}'`);
  assert.equal(originalStill.level, originalBefore.level);

  await db.close();
  console.log("0044 related diagram RD AI local checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
