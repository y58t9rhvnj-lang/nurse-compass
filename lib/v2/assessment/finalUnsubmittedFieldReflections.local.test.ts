/**
 * Applies 0040 then 0041 to an embedded PostgreSQL.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalUnsubmittedFieldReflections.local.test.ts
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
const CYCLE = "33333333-3333-4333-8333-333333333333";
const MILESTONE = "44444444-4444-4444-8444-444444444444";
const STUDENT = "10000000-0000-4000-8000-000000000001";
const LATER = "10000000-0000-4000-8000-000000000004";
const EMPTY = "10000000-0000-4000-8000-000000000005";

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
    create table public.form2_field_reflections (
      id uuid primary key default gen_random_uuid(),
      user_id uuid not null, organization_id uuid not null, academic_year integer not null,
      case_id text not null, patient_id text not null, form2_field_key text not null,
      reflection_text text not null default '', updated_at timestamptz not null default now()
    );
  `);
  await db.exec(readFileSync("supabase/migrations/0040_unsubmitted_final_evaluation_material.sql", "utf8"));
  await db.exec(`
    insert into auth.users (id) values ('${TEACHER}'), ('${STUDENT}'), ('${LATER}'), ('${EMPTY}');
    insert into public.organizations (id) values ('${ORG}');
    insert into public.profiles (id, role, organization_id, academic_year, exclude_from_assessment) values
      ('${TEACHER}', 'teacher', '${ORG}', 2026, false),
      ('${STUDENT}', 'student', '${ORG}', 2026, false),
      ('${LATER}', 'student', '${ORG}', 2026, false),
      ('${EMPTY}', 'student', '${ORG}', 2026, false);
    insert into public.assessment_cycles (id, organization_id, case_id) values ('${CYCLE}', '${ORG}', 'SP-001');
    insert into public.assessment_milestones (id, organization_id, assessment_cycle_id, milestone_type)
      values ('${MILESTONE}', '${ORG}', '${CYCLE}', 'final');
    insert into public.form2_records (
      user_id, organization_id, academic_year, case_id, payload, version, updated_at
    ) values
      ('${STUDENT}', '${ORG}', 2026, 'SP-001', '{"basicInformation":{"diagnosis":"保存"}}'::jsonb, 71, '2026-09-24T07:11:44Z'),
      ('${LATER}', '${ORG}', 2026, 'SP-001', '{"basicInformation":{"diagnosis":"後から取得"}}'::jsonb, 3, '2026-09-24T07:11:44Z'),
      ('${EMPTY}', '${ORG}', 2026, 'SP-001', '{"basicInformation":{"diagnosis":"考察なし"}}'::jsonb, 2, '2026-09-24T07:11:44Z');
    insert into public.form2_field_reflections (
      user_id, organization_id, academic_year, case_id, patient_id, form2_field_key, reflection_text, updated_at
    ) values
      ('${STUDENT}', '${ORG}', 2026, 'SP-001', 'A', 'history.currentLife', '眠れないことが気になる', '2026-09-20T00:00:00Z'),
      ('${STUDENT}', '${ORG}', 2025, 'SP-001', 'A', 'history.currentLife', '別年度の考察', '2026-09-20T00:00:00Z'),
      ('${LATER}', '${ORG}', 2026, 'SP-001', 'A', 'basicInformation.chiefComplaint', '夜の声がつらい', '2026-09-21T00:00:00Z');
    select set_config('request.jwt.claim.sub', '${TEACHER}', false);
  `);

  const oldCapture = await one(
    `select public.capture_unsubmitted_evaluation_material('${MILESTONE}', '${STUDENT}') as result`,
  );
  const old = oldCapture.result as { ok: boolean; materialId: string };
  assert.equal(old.ok, true);
  const emptyCapture = await one(
    `select public.capture_unsubmitted_evaluation_material('${MILESTONE}', '${EMPTY}') as result`,
  );
  const emptyOld = emptyCapture.result as { ok: boolean; materialId: string };
  assert.equal(emptyOld.ok, true);
  const before = await one(`select form2_version, form2_snapshot from public.assessment_unsubmitted_evaluation_materials where id = '${old.materialId}'`);
  assert.equal(before.form2_version, 71);

  await db.exec(readFileSync("supabase/migrations/0041_unsubmitted_field_reflections.sql", "utf8"));
  await db.exec(`select set_config('request.jwt.claim.sub', '${TEACHER}', false);`);

  const unchanged = await one(`select form2_version, field_reflections from public.assessment_unsubmitted_evaluation_materials where id = '${old.materialId}'`);
  assert.equal(unchanged.form2_version, 71);
  assert.equal(unchanged.field_reflections, null);

  const addon = await one(`select public.capture_unsubmitted_field_reflection_addon('${old.materialId}') as result`);
  const addonResult = addon.result as {
    ok: boolean;
    alreadyCaptured: boolean;
    captureSucceeded: boolean;
    emptyMeansNoSavedRows: boolean;
    audit: {
      originalMaterialUnchanged: boolean;
      reflectionCount: number;
      mismatchedYearOrCaseCount: number;
      captureSucceeded: boolean;
      captureFailed: boolean;
      timingKind: string;
      notOriginalCaptureTime: boolean;
      notSubmissionTime: boolean;
    };
  };
  assert.equal(addonResult.ok, true);
  assert.equal(addonResult.alreadyCaptured, false);
  assert.equal(addonResult.captureSucceeded, true);
  assert.equal(addonResult.emptyMeansNoSavedRows, false);
  assert.equal(addonResult.audit.originalMaterialUnchanged, true);
  assert.equal(addonResult.audit.reflectionCount, 1);
  assert.equal(addonResult.audit.mismatchedYearOrCaseCount, 1);
  assert.equal(addonResult.audit.captureSucceeded, true);
  assert.equal(addonResult.audit.captureFailed, false);
  assert.equal(addonResult.audit.timingKind, "addon_after_original_capture");
  assert.equal(addonResult.audit.notOriginalCaptureTime, true);
  assert.equal(addonResult.audit.notSubmissionTime, true);

  const emptyAddon = await one(`select public.capture_unsubmitted_field_reflection_addon('${emptyOld.materialId}') as result`);
  const emptyAddonResult = emptyAddon.result as {
    ok: boolean;
    captureSucceeded: boolean;
    reflectionCount: number;
    emptyMeansNoSavedRows: boolean;
    audit: { captureSucceeded: boolean; captureFailed: boolean; emptyMeansNoSavedRows: boolean };
  };
  assert.equal(emptyAddonResult.ok, true);
  assert.equal(emptyAddonResult.captureSucceeded, true);
  assert.equal(emptyAddonResult.reflectionCount, 0);
  assert.equal(emptyAddonResult.emptyMeansNoSavedRows, true);
  assert.equal(emptyAddonResult.audit.captureSucceeded, true);
  assert.equal(emptyAddonResult.audit.captureFailed, false);
  assert.equal(emptyAddonResult.audit.emptyMeansNoSavedRows, true);
  const emptyAddonRow = await one(`select field_reflections from public.assessment_unsubmitted_field_reflection_addons where material_id = '${emptyOld.materialId}'`);
  assert.equal(JSON.stringify(emptyAddonRow.field_reflections), "[]");
  const emptyMaterial = await one(`select field_reflections from public.assessment_unsubmitted_evaluation_materials where id = '${emptyOld.materialId}'`);
  assert.equal(emptyMaterial.field_reflections, null);

  const still = await one(`select form2_version, field_reflections from public.assessment_unsubmitted_evaluation_materials where id = '${old.materialId}'`);
  assert.equal(still.form2_version, 71);
  assert.equal(still.field_reflections, null);
  const addonRow = await one(`select field_reflections, source, source_saved_at is not null as has_saved from public.assessment_unsubmitted_field_reflection_addons`);
  assert.equal(addonRow.source, "form2_field_reflections");
  assert.equal(addonRow.has_saved, true);
  assert.equal(JSON.stringify(addonRow.field_reflections).includes("眠れないことが気になる"), true);
  assert.equal(JSON.stringify(addonRow.field_reflections).includes("別年度の考察"), false);

  const again = await one(`select public.capture_unsubmitted_field_reflection_addon('${old.materialId}') as result`);
  assert.equal((again.result as { alreadyCaptured: boolean }).alreadyCaptured, true);

  const fresh = await one(
    `select public.capture_unsubmitted_evaluation_material('${MILESTONE}', '${LATER}') as result`,
  );
  const freshResult = fresh.result as { ok: boolean; materialId: string; artifactStatus: { fieldReflections: string } };
  assert.equal(freshResult.ok, true);
  assert.equal(freshResult.artifactStatus.fieldReflections, "saved");
  const freshRow = await one(`select field_reflections from public.assessment_unsubmitted_evaluation_materials where id = '${freshResult.materialId}'`);
  assert.equal(JSON.stringify(freshRow.field_reflections).includes("夜の声がつらい"), true);

  const recapture = await one(
    `select public.capture_unsubmitted_evaluation_material('${MILESTONE}', '${STUDENT}') as result`,
  );
  assert.equal((recapture.result as { alreadyCaptured: boolean }).alreadyCaptured, true);
  const afterRecapture = await one(`select form2_version from public.assessment_unsubmitted_evaluation_materials where id = '${old.materialId}'`);
  assert.equal(afterRecapture.form2_version, 71);

  await db.close();
  console.log("unsubmitted field reflections 0041: ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
