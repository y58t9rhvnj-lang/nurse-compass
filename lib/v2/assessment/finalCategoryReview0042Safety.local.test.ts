/**
 * Confirms 0042 does not change existing final-evaluation rows.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCategoryReview0042Safety.local.test.ts
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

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
const MATERIAL = "50000000-0000-4000-8000-000000000001";
const EXPORT = "60000000-0000-4000-8000-000000000001";
const STAGING = "70000000-0000-4000-8000-000000000001";
const LEGACY = "40000000-0000-4000-8000-000000000001";
const RD_REVIEW = "80000000-0000-4000-8000-000000000001";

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
      assessment_cycle_id uuid not null, student_user_id uuid not null, payload text not null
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
      assessment_milestone_id uuid not null, student_user_id uuid not null, frozen_payload text not null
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
    insert into auth.users (id) values ('${TEACHER}'), ('${STUDENT}');
    insert into public.organizations (id) values ('${ORG}');
    insert into public.profiles (id, role, organization_id) values
      ('${TEACHER}', 'teacher', '${ORG}'),
      ('${STUDENT}', 'student', '${ORG}');
    insert into public.assessment_cycles (id, organization_id, title) values ('${CYCLE}', '${ORG}', 'cycle');
    insert into public.assessment_milestones (id, organization_id, assessment_cycle_id, milestone_type, title)
      values ('${MILESTONE}', '${ORG}', '${CYCLE}', 'final', '最終提出');
    insert into public.assessment_submissions (id, organization_id, assessment_milestone_id, assessment_cycle_id, student_user_id)
      values ('${SUB}', '${ORG}', '${MILESTONE}', '${CYCLE}', '${STUDENT}');
    insert into public.assessment_reviews (id, assessment_submission_id, private_note, rubric_scores)
      values ('${LEGACY}', '${SUB}', '既存下書き', '{"information_gathering":5}'::jsonb);
    insert into public.assessment_unsubmitted_evaluation_materials
      (id, organization_id, assessment_milestone_id, assessment_cycle_id, student_user_id, payload)
      values ('${MATERIAL}', '${ORG}', '${MILESTONE}', '${CYCLE}', '${STUDENT}', '取得資料');
    insert into public.assessment_final_combined_ai_exports (id, organization_id, assessment_milestone_id)
      values ('${EXPORT}', '${ORG}', '${MILESTONE}');
    insert into public.assessment_final_combined_ai_staging
      (id, organization_id, assessment_milestone_id, export_id, anonymous_eval_id, assessment_submission_id, unsubmitted_material_id, normalized_result)
      values ('${STAGING}', '${ORG}', '${MILESTONE}', '${EXPORT}', 'eval_aaaaaaaa', '${SUB}', null, '{"form2":{"status":"saved"}}'::jsonb);
    insert into public.assessment_final_related_diagram_captures
      (id, organization_id, assessment_submission_id, assessment_milestone_id, student_user_id, frozen_payload)
      values ('${CAP}', '${ORG}', '${SUB}', '${MILESTONE}', '${STUDENT}', '固定図');
    insert into public.assessment_final_related_diagram_reviews
      (id, capture_id, organization_id, rubric_scores, status, updated_by)
      values ('${RD_REVIEW}', '${CAP}', '${ORG}', '{"overall_level":2}'::jsonb, 'draft', '${TEACHER}');
  `);

  const snapshot = async () => ({
    submissions: await one(`select count(*)::int as n, md5(string_agg(id::text, ',' order by id)) as hash from public.assessment_submissions`),
    captures: await one(`select count(*)::int as n, md5(string_agg(id::text || frozen_payload, ',' order by id)) as hash from public.assessment_final_related_diagram_captures`),
    materials: await one(`select count(*)::int as n, md5(string_agg(id::text || payload, ',' order by id)) as hash from public.assessment_unsubmitted_evaluation_materials`),
    staging: await one(`select count(*)::int as n, md5(string_agg(id::text || normalized_result::text, ',' order by id)) as hash from public.assessment_final_combined_ai_staging`),
    reviews: await one(`select count(*)::int as n, md5(string_agg(id::text || private_note || rubric_scores::text, ',' order by id)) as hash from public.assessment_reviews`),
    rdReviews: await one(`select count(*)::int as n, md5(string_agg(id::text || rubric_scores::text, ',' order by id)) as hash from public.assessment_final_related_diagram_reviews`),
  });

  const before = await snapshot();
  await db.exec(readFileSync("supabase/migrations/0042_final_category_reviews_and_adoption.sql", "utf8"));
  const after = await snapshot();
  assert.deepEqual(after, before);
  const newReviews = await one(`select count(*)::int as n from public.assessment_final_category_reviews`);
  const adoptions = await one(`select count(*)::int as n from public.assessment_final_combined_ai_adoptions`);
  assert.equal(newReviews.n, 0);
  assert.equal(adoptions.n, 0);
  const captureStill = await one(`select capture_id, rubric_scores->>'overall_level' as level from public.assessment_final_related_diagram_reviews where id = '${RD_REVIEW}'`);
  assert.equal(captureStill.capture_id, CAP);
  assert.equal(captureStill.level, "2");

  await db.close();
  console.log("0042 safety checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
