/**
 * Applies 0039 to an embedded PostgreSQL and checks the capture rules.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalRelatedDiagramCapture.local.test.ts
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { createEmptySemanticGraph, upsertCard } from "@/lib/v2/relatedDiagram/semanticGraph";
import { buildRelatedDiagramAiMaterials } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiMaterials";
import {
  buildRelatedDiagramAiPackage,
  resolveRelatedDiagramAiGoldRef,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiPackage";
import { validateRelatedDiagramAiResult } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiResultValidate";

const require = createRequire("/tmp/rd-precheck-test/package.json");
const { PGlite } = require("@electric-sql/pglite") as {
  PGlite: new () => {
    exec: (sql: string) => Promise<void>;
    query: (sql: string, params?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>;
    close: () => Promise<void>;
  };
};

const ORG = "11111111-1111-4111-8111-111111111111";
const ORG_B = "22222222-2222-4222-8222-222222222222";
const TEACHER = "01010101-0101-4101-8101-010101010101";
const CYCLE = "33333333-3333-4333-8333-333333333333";
const MILESTONE = "44444444-4444-4444-8444-444444444444";
const OTHER_MILESTONE = "55555555-5555-4555-8555-555555555555";
const S1 = "10000000-0000-4000-8000-000000000001";
const S2 = "10000000-0000-4000-8000-000000000002";
const S3 = "10000000-0000-4000-8000-000000000003";
const S4 = "10000000-0000-4000-8000-000000000004";
const S5 = "10000000-0000-4000-8000-000000000005";
const SUB1 = "20000000-0000-4000-8000-000000000001";
const SUB2A = "20000000-0000-4000-8000-000000000021";
const SUB2B = "20000000-0000-4000-8000-000000000022";
const SUB3 = "20000000-0000-4000-8000-000000000003";
const SUB4 = "20000000-0000-4000-8000-000000000004";
const SUB5 = "20000000-0000-4000-8000-000000000005";
const RD1 = "30000000-0000-4000-8000-000000000001";
const RD2 = "30000000-0000-4000-8000-000000000002";
const RD3 = "30000000-0000-4000-8000-000000000003";
const RD4 = "30000000-0000-4000-8000-000000000004";
const RD5 = "30000000-0000-4000-8000-000000000005";
const REVIEW = "40000000-0000-4000-8000-000000000001";

function graph(text: string) {
  const empty = createEmptySemanticGraph();
  const added = upsertCard(empty, {
    id: "card-1",
    cardType: "information",
    text,
    state: null,
    origin: "direct_insight",
  });
  if (!added.ok) throw new Error("graph");
  return added.graph;
}

function qjson(value: unknown) {
  return `'${JSON.stringify(value).replaceAll("'", "''")}'::jsonb`;
}

async function main() {
  const db = new PGlite();
  const one = async (sql: string) => {
    const result = await db.query(sql);
    return result.rows[0] ?? {};
  };
  const fail = async (sql: string) => {
    try {
      await db.query(sql);
    } catch (error) {
      return error instanceof Error ? error.message : String(error);
    }
    throw new Error("expected the statement to fail");
  };

  await db.exec(`
    create schema if not exists auth;
    create table auth.users (id uuid primary key);
    create or replace function auth.uid() returns uuid
    language sql stable as $$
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
    create or replace function public.is_staff() returns boolean
    language sql stable as $$
      select exists (
        select 1 from public.profiles
        where id = auth.uid() and is_active and role in ('teacher', 'admin')
      )
    $$;
    create or replace function public.current_organization_id() returns uuid
    language sql stable as $$
      select organization_id from public.profiles where id = auth.uid()
    $$;
    create table public.assessment_cycles (
      id uuid primary key,
      organization_id uuid not null,
      case_id text not null,
      title text not null
    );
    create table public.assessment_milestones (
      id uuid primary key,
      organization_id uuid not null,
      assessment_cycle_id uuid not null,
      title text not null,
      milestone_type text not null,
      evaluation_type text not null,
      status text not null,
      opens_at timestamptz null,
      deadline_at timestamptz not null,
      submission_scope text not null default 'full'
    );
    create table public.assessment_submissions (
      id uuid primary key default gen_random_uuid(),
      assessment_cycle_id uuid not null,
      assessment_milestone_id uuid not null,
      organization_id uuid not null,
      student_user_id uuid not null,
      case_id text not null,
      submission_number integer not null,
      submitted_at timestamptz not null,
      timing_status text not null,
      late_review_status text null,
      is_withdrawn boolean not null default false,
      snapshot_schema_version integer not null,
      snapshot jsonb not null,
      source_versions jsonb not null,
      client_request_id text null
    );
    create table public.related_diagram_records (
      id uuid primary key,
      user_id uuid not null,
      organization_id uuid not null,
      academic_year integer not null,
      case_id text not null,
      assessment_cycle_id uuid null,
      status text not null default 'draft',
      semantic_graph jsonb not null,
      route_scene jsonb null,
      knowledge_group_id uuid null,
      knowledge_version text null,
      version integer not null default 1,
      updated_at timestamptz not null,
      unique (user_id, organization_id, academic_year, case_id)
    );
    create table public.assessment_reviews (
      id uuid primary key,
      organization_id uuid not null,
      assessment_submission_id uuid not null unique,
      rubric_scores jsonb not null,
      private_note text not null,
      status text not null
    );
    create view public.assessment_evaluation_candidates as
    select distinct on (s.assessment_milestone_id, s.student_user_id)
      s.assessment_milestone_id,
      s.assessment_cycle_id,
      s.student_user_id,
      s.organization_id,
      s.case_id,
      s.id as submission_id,
      s.submission_number,
      s.submitted_at,
      s.timing_status,
      s.late_review_status
    from public.assessment_submissions s
    where s.is_withdrawn = false
      and (
        (s.timing_status = 'late' and s.late_review_status = 'approved')
        or s.timing_status = 'on_time'
      )
    order by
      s.assessment_milestone_id,
      s.student_user_id,
      case
        when s.timing_status = 'late' and s.late_review_status = 'approved' then 0
        when s.timing_status = 'on_time' then 1
        else 2
      end,
      s.submission_number desc,
      s.submitted_at desc,
      s.id desc;
  `);

  const migration = readFileSync(
    new URL(
      "../../../supabase/migrations/0039_final_submission_related_diagram_capture.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.exec(migration);

  const snapshot = { form2: { marker: "F2" }, form3: { marker: "F3" } };
  const insertSubmission = (
    id: string,
    student: string,
    number: number,
    at: string,
    milestone = MILESTONE,
  ) => `
    insert into public.assessment_submissions (
      id, assessment_cycle_id, assessment_milestone_id, organization_id,
      student_user_id, case_id, submission_number, submitted_at, timing_status,
      late_review_status, snapshot_schema_version, snapshot, source_versions
    ) values (
      '${id}', '${CYCLE}', '${milestone}', '${ORG}', '${student}', 'SP-001',
      ${number}, '${at}', 'on_time', null, 1, ${qjson(snapshot)}, '{"form3":1}'::jsonb
    );
  `;
  const insertRecord = (
    id: string,
    student: string,
    org: string,
    year: number,
    caseId: string,
    at: string,
    text: string,
  ) => `
    insert into public.related_diagram_records (
      id, user_id, organization_id, academic_year, case_id, semantic_graph,
      version, updated_at
    ) values (
      '${id}', '${student}', '${org}', ${year}, '${caseId}',
      ${qjson(graph(text))}, 1, '${at}'
    );
  `;

  await db.exec(`
    insert into public.organizations values ('${ORG}'), ('${ORG_B}');
    insert into auth.users values
      ('${TEACHER}'), ('${S1}'), ('${S2}'), ('${S3}'), ('${S4}'), ('${S5}');
    insert into public.profiles values
      ('${TEACHER}', 'teacher', '${ORG}', true, 2026, false),
      ('${S1}', 'student', '${ORG}', true, 2026, false),
      ('${S2}', 'student', '${ORG}', true, 2026, false),
      ('${S3}', 'student', '${ORG}', true, 2026, true),
      ('${S4}', 'student', '${ORG}', true, 2026, false),
      ('${S5}', 'student', '${ORG}', true, 2026, false);
    insert into public.assessment_cycles values
      ('${CYCLE}', '${ORG}', 'SP-001', 'local');
    insert into public.assessment_milestones (
      id, organization_id, assessment_cycle_id, title, milestone_type,
      evaluation_type, status, deadline_at
    ) values
      ('${MILESTONE}', '${ORG}', '${CYCLE}', '最終提出', 'final', 'summative', 'open',
        '2026-12-03 14:59:00+00'),
      ('${OTHER_MILESTONE}', '${ORG}', '${CYCLE}', '関連図', 'related_diagram', 'summative', 'closed',
        '2026-10-19 01:03:00+00');
    ${insertSubmission(SUB1, S1, 1, "2026-12-02 00:00:00+00")}
    ${insertSubmission(SUB2A, S2, 1, "2026-12-01 00:00:00+00")}
    ${insertSubmission(SUB2B, S2, 2, "2026-12-02 03:00:00+00")}
    ${insertSubmission(SUB3, S3, 1, "2026-12-02 00:00:00+00")}
    ${insertSubmission(SUB4, S4, 1, "2026-12-01 00:00:00+00")}
    ${insertSubmission(SUB5, S5, 1, "2026-12-01 00:00:00+00")}
    ${insertRecord(RD1, S1, ORG, 2026, "SP-001", "2026-12-01 00:00:00+00", "CARD-S1")}
    ${insertRecord("30000000-0000-4000-8000-000000000011", S1, ORG_B, 2026, "SP-001", "2026-12-08 00:00:00+00", "OTHER-ORG")}
    ${insertRecord("30000000-0000-4000-8000-000000000012", S1, ORG, 2025, "SP-001", "2026-12-08 00:00:00+00", "OTHER-YEAR")}
    ${insertRecord("30000000-0000-4000-8000-000000000013", S1, ORG, 2026, "SP-999", "2026-12-08 00:00:00+00", "OTHER-CASE")}
    ${insertRecord(RD2, S2, ORG, 2026, "SP-001", "2026-11-30 00:00:00+00", "CARD-S2")}
    ${insertRecord(RD3, S3, ORG, 2026, "SP-001", "2026-12-01 00:00:00+00", "CARD-EXCLUDED")}
    ${insertRecord(RD4, S4, ORG, 2026, "SP-001", "2026-12-02 00:00:00+00", "CARD-AFTER-SUBMISSION")}
    ${insertRecord(RD5, S5, ORG, 2026, "SP-001", "2026-12-04 00:00:00+00", "CARD-BOTH")}
    insert into public.assessment_reviews values (
      '${REVIEW}', '${ORG}', '${SUB1}', '{"form2":5}'::jsonb, '様式の内部メモ', 'completed'
    );
  `);

  const beforeSubmission = await one(
    `select snapshot::text as snapshot, submitted_at::text as submitted_at, submission_number
     from public.assessment_submissions where id = '${SUB1}'`,
  );
  const beforeReview = await one(
    `select rubric_scores::text as scores, private_note, status
     from public.assessment_reviews where id = '${REVIEW}'`,
  );

  const candidate2 = await one(
    `select submission_id::text as submission_id
     from public.assessment_evaluation_candidates
     where student_user_id = '${S2}'`,
  );
  assert.equal(candidate2.submission_id, SUB2B);
  console.log("ok - multiple submissions select the latest on-time row");

  const excluded = await one(
    `select count(*)::int as n from public.assessment_evaluation_candidates c
     join public.profiles p on p.id = c.student_user_id
     where c.assessment_milestone_id = '${MILESTONE}'
       and p.exclude_from_assessment = false
       and p.role = 'student' and p.is_active`,
  );
  assert.equal(excluded.n, 4);
  console.log("ok - excluded student is outside the evaluation set");

  await db.query(`select set_config('request.jwt.claim.sub', '${TEACHER}', false)`);
  const plan1 = await one(
    `select public.final_related_diagram_capture_plan('${MILESTONE}'::uuid) as plan`,
  );
  const plan = plan1.plan as {
    candidateCount: number;
    ready: boolean;
    fingerprint: string;
    updatedAfterBoth: number;
    updatedAfterSubmission: number;
    updatedAfterDeadline: number;
  };
  assert.equal(plan.candidateCount, 4);
  assert.equal(plan.ready, true);
  assert.equal(plan.updatedAfterBoth, 1);
  assert.equal(plan.updatedAfterSubmission, 2);
  assert.equal(plan.updatedAfterDeadline, 1);
  console.log("ok - preview counts a figure that is both after submission and after the deadline");

  await db.query(
    `update public.related_diagram_records set version = 9 where id = '${RD1}'`,
  );
  const stale = await fail(
    `select public.apply_final_related_diagram_captures(
      '${MILESTONE}', '${TEACHER}', '${ORG}', 'SP-001', 4, '${plan.fingerprint}',
      'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    )`,
  );
  assert.match(stale, /preview_stale/);
  const none = await one(
    `select count(*)::int as n from public.assessment_final_related_diagram_captures`,
  );
  assert.equal(none.n, 0);
  await db.query(
    `update public.related_diagram_records set version = 1 where id = '${RD1}'`,
  );
  console.log("ok - a changed diagram version stops the batch before any row is written");

  await db.exec(`
    create or replace function public.fail_second_final_capture()
    returns trigger language plpgsql as $$
    begin
      if (select count(*) from public.assessment_final_related_diagram_captures) >= 1 then
        raise exception 'forced_failure';
      end if;
      return new;
    end $$;
    create trigger trg_fail_second
    before insert on public.assessment_final_related_diagram_captures
    for each row execute function public.fail_second_final_capture();
  `);
  await db.exec(`
    do $$
    begin
      perform public.apply_final_related_diagram_captures(
        '${MILESTONE}', '${TEACHER}', '${ORG}', 'SP-001', 4, '${plan.fingerprint}',
        'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
      );
    exception when others then
      if sqlerrm not like '%forced_failure%' then raise; end if;
    end $$;
  `);
  const rolled = await one(
    `select count(*)::int as n from public.assessment_final_related_diagram_captures`,
  );
  assert.equal(rolled.n, 0);
  await db.exec(`drop trigger trg_fail_second on public.assessment_final_related_diagram_captures`);
  console.log("ok - a failure midway rolls the batch back");

  const applied = await one(
    `select public.apply_final_related_diagram_captures(
      '${MILESTONE}', '${TEACHER}', '${ORG}', 'SP-001', 4, '${plan.fingerprint}',
      'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
    ) as result`,
  );
  const appliedRow = applied.result as { ok: boolean; captured: number };
  assert.equal(appliedRow.ok, true);
  assert.equal(appliedRow.captured, 4);

  const wrongOrg = await one(
    `select (diagram_snapshot->'graph'->'cards'->0->>'text') as text
     from public.assessment_final_related_diagram_captures
     where assessment_submission_id = '${SUB1}'`,
  );
  assert.equal(wrongOrg.text, "CARD-S1");
  const wrongStudent = await one(
    `select (diagram_snapshot->'graph'->'cards'->0->>'text') as text
     from public.assessment_final_related_diagram_captures
     where assessment_submission_id = '${SUB2B}'`,
  );
  assert.equal(wrongStudent.text, "CARD-S2");
  const older = await one(
    `select count(*)::int as n from public.assessment_final_related_diagram_captures
     where assessment_submission_id = '${SUB2A}'`,
  );
  assert.equal(older.n, 0);
  const excludedCapture = await one(
    `select count(*)::int as n from public.assessment_final_related_diagram_captures
     where student_user_id = '${S3}'`,
  );
  assert.equal(excludedCapture.n, 0);
  console.log("ok - capture stays on the matching student, year, organization, and case");

  const flags = await one(
    `select saved_after_submission, saved_after_deadline, fidelity
     from public.assessment_final_related_diagram_captures
     where assessment_submission_id = '${SUB5}'`,
  );
  assert.equal(flags.saved_after_submission, true);
  assert.equal(flags.saved_after_deadline, true);
  assert.equal(flags.fidelity, "latest_head_after_deadline");
  const afterOnly = await one(
    `select saved_after_submission, saved_after_deadline, fidelity
     from public.assessment_final_related_diagram_captures
     where assessment_submission_id = '${SUB4}'`,
  );
  assert.equal(afterOnly.saved_after_submission, true);
  assert.equal(afterOnly.saved_after_deadline, false);
  assert.notEqual(afterOnly.fidelity, "persisted_head_not_after_submission");
  console.log("ok - post-submission and post-deadline updates are recorded separately");

  await db.query(
    `update public.related_diagram_records
     set semantic_graph = ${qjson(graph("CARD-EDITED"))}
     where id = '${RD1}'`,
  );
  const again = await one(
    `select public.apply_final_related_diagram_captures(
      '${MILESTONE}', '${TEACHER}', '${ORG}', 'SP-001', 4,
      (public.final_related_diagram_capture_plan('${MILESTONE}'::uuid)->>'fingerprint'),
      'dddddddd-dddd-4ddd-8ddd-dddddddddddd'
    ) as result`,
  );
  assert.equal((again.result as { already: number }).already, 4);
  const frozen = await one(
    `select (diagram_snapshot->'graph'->'cards'->0->>'text') as text
     from public.assessment_final_related_diagram_captures
     where assessment_submission_id = '${SUB1}'`,
  );
  assert.equal(frozen.text, "CARD-S1");
  console.log("ok - a later student edit does not change the frozen figure");

  const capture = await one(
    `select id::text as id from public.assessment_final_related_diagram_captures
     where assessment_submission_id = '${SUB1}'`,
  );
  const saved = await one(
    `select public.save_final_related_diagram_review(
      '${capture.id}', '{"rd1":4,"rd2":3,"rd3":3,"rd4":3,"overall_level":4}'::jsonb,
      '総合', 'よい', '次', '不足', '教員だけのメモ', 'completed'
    ) as result`,
  );
  assert.equal((saved.result as { ok: boolean }).ok, true);
  const shown = await one(
    `select rubric_scores::text as scores, private_note, status
     from public.assessment_final_related_diagram_reviews
     where capture_id = '${capture.id}'`,
  );
  assert.match(String(shown.scores), /"rd1": 4/);
  assert.equal(shown.private_note, "教員だけのメモ");
  assert.equal(shown.status, "completed");
  console.log("ok - four-axis scores and the private note can be saved and read back");

  const blocked = await one(
    `select public.rollback_final_related_diagram_capture('${SUB1}'::uuid) as result`,
  );
  assert.equal((blocked.result as { error: string }).error, "review_protected");
  const still = await one(
    `select count(*)::int as n from public.assessment_final_related_diagram_reviews
     where capture_id = '${capture.id}'`,
  );
  assert.equal(still.n, 1);
  console.log("ok - rollback keeps a capture that already has an evaluation");

  const imported = await one(
    `select public.import_final_related_diagram_ai_judgment(
      '${capture.id}', '{"level":2}'::jsonb, '{"level":2,"teacher_summary":"参考"}'::jsonb, 'abc'
    ) as result`,
  );
  assert.equal((imported.result as { ok: boolean }).ok, true);
  const rubricUntouched = await one(
    `select rubric_scores::text as scores
     from public.assessment_final_related_diagram_reviews
     where capture_id = '${capture.id}'`,
  );
  assert.equal(rubricUntouched.scores, shown.scores);
  console.log("ok - imported AI JSON does not rewrite the teacher's scores");

  const materials = buildRelatedDiagramAiMaterials({
    diagramSnapshot: (
      await one(
        `select diagram_snapshot from public.assessment_final_related_diagram_captures
         where id = '${capture.id}'`,
      )
    ).diagram_snapshot,
    form3Snapshot: snapshot.form3,
    knowledgeSnapshot: null,
    sourceVersions: null,
    diagramSource: "latest_saved",
  });
  assert.equal(materials.ok, true);
  if (!materials.ok) throw new Error("materials");
  const pkg = buildRelatedDiagramAiPackage({
    identity: {
      evaluationRequestId: String(capture.id),
      assessmentMilestoneId: MILESTONE,
      relatedDiagramSubmissionId: String(capture.id),
      submissionNumber: 1,
      caseId: "SP-001",
      patientId: "A",
      channel: "production",
      isVerificationAccount: false,
      generatedAt: new Date().toISOString(),
      generatedByRole: "teacher",
    },
    materials: materials.materials,
    gold: resolveRelatedDiagramAiGoldRef({ patientId: "A", goldDocument: null }),
    diagramSource: "latest_saved",
  });
  assert.equal(pkg.metadata.evaluation_request_id, capture.id);
  assert.equal(pkg.student_submission.form3_snapshot, snapshot.form3);
  const validated = validateRelatedDiagramAiResult({
    source: JSON.stringify({
      metadata: {
        result_schema_version: 1,
        evaluation_kind: "related_diagram",
        evaluation_request_id: capture.id,
        assessment_milestone_id: MILESTONE,
        related_diagram_submission_id: capture.id,
        submission_number: 1,
        package_schema_version: 1,
        compass_policy_version: "rd.2026.1",
        rubric_version: "rd-1",
        gold_standard_version: null,
        case_version: null,
      },
      level: 2,
      level_rationale: "様式3の一部が図になっている。",
      confidence: "HIGH",
      review_status: "AUTO_CLEAR",
      teacher_summary: "確定や返却はしない。",
      dimension_findings: [
        { key: "form3_visualization", status: "partial", reason: "一部だけ対応する。", card_ids: ["card-1"], connection_ids: [], form3_refs: [] },
        { key: "cross_pattern_integration", status: "weak", reason: "パターンを越えていない。", card_ids: [], connection_ids: [], form3_refs: [] },
        { key: "understanding_update", status: "not_observed", reason: "更新は読めない。", card_ids: [], connection_ids: [], form3_refs: [] },
        { key: "nursing_focus", status: "not_applicable", reason: "看護問題がない。", card_ids: [], connection_ids: [], form3_refs: [] },
      ],
      review_points: [],
      invented_patient_facts: false,
      invented_patient_fact_details: "",
      staging_hint: { auto_apply_forbidden: true, teacher_authority: "required" },
    }),
    actorOrganizationId: ORG,
    requestLookup: "found",
    request: {
      id: String(capture.id),
      organizationId: ORG,
      relatedDiagramSubmissionId: String(capture.id),
      assessmentCycleId: CYCLE,
      assessmentMilestoneId: MILESTONE,
      studentUserId: S1,
      submissionNumber: 1,
      evaluationRequestId: String(capture.id),
      packageSchemaVersion: 1,
      resultSchemaVersion: 1,
      compassPolicyVersion: "rd.2026.1",
      rubricVersion: "rd-1",
      goldStandardVersion: null,
      caseVersion: null,
      exportSchemaVersion: 1,
      status: "generated",
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      isVerificationAccount: false,
      evaluationChannel: "production",
    },
    citationIndex: materials.materials.citationIndex,
  });
  assert.notEqual(validated.validationStatus, "invalid");
  console.log("ok - the AI package is built from the frozen figure and the final form 3");

  await db.exec(`
    grant usage on schema auth to authenticated;
    grant execute on function auth.uid() to authenticated;
    grant usage on schema public to authenticated;
    grant select on all tables in schema public to authenticated;
  `);
  await db.exec(`set role authenticated`);
  await db.query(`select set_config('request.jwt.claim.sub', '${S1}', false)`);
  const studentView = await one(
    `select count(*)::int as n from public.assessment_final_related_diagram_reviews`,
  );
  assert.equal(studentView.n, 0);
  await db.query(`select set_config('request.jwt.claim.sub', '${TEACHER}', false)`);
  const teacherView = await one(
    `select private_note from public.assessment_final_related_diagram_reviews`,
  );
  assert.equal(teacherView.private_note, "教員だけのメモ");
  await db.exec(`reset role`);
  console.log("ok - students cannot read the private note or the unpublished review");

  const afterSubmission = await one(
    `select snapshot::text as snapshot, submitted_at::text as submitted_at, submission_number
     from public.assessment_submissions where id = '${SUB1}'`,
  );
  assert.deepEqual(afterSubmission, beforeSubmission);
  const afterReview = await one(
    `select rubric_scores::text as scores, private_note, status
     from public.assessment_reviews where id = '${REVIEW}'`,
  );
  assert.deepEqual(afterReview, beforeReview);
  console.log("ok - form snapshots, submission times, and existing reviews stay unchanged");

  await db.query(`select set_config('request.jwt.claim.sub', '${S1}', false)`);
  const resubmit = await one(
    `select public.submit_assessment_submission(
      '${MILESTONE}', 'SP-001', ${qjson(snapshot)}, '{"form3":1}'::jsonb, 1, 'resubmit-1'
    ) as result`,
  );
  const resubmitRow = resubmit.result as { ok: boolean; submissionId: string; timingStatus: string };
  assert.equal(resubmitRow.ok, true);
  assert.equal(resubmitRow.timingStatus, "late");
  const newCapture = await one(
    `select count(*)::int as n from public.assessment_final_related_diagram_captures
     where assessment_submission_id = '${resubmitRow.submissionId}'`,
  );
  assert.equal(newCapture.n, 1);
  const newFigure = await one(
    `select (diagram_snapshot->'graph'->'cards'->0->>'text') as text
     from public.assessment_final_related_diagram_captures
     where assessment_submission_id = '${resubmitRow.submissionId}'`,
  );
  assert.equal(newFigure.text, "CARD-EDITED");
  const oldStill = await one(
    `select (diagram_snapshot->'graph'->'cards'->0->>'text') as text
     from public.assessment_final_related_diagram_captures
     where assessment_submission_id = '${SUB1}'`,
  );
  assert.equal(oldStill.text, "CARD-S1");
  const copied = await one(
    `select count(*)::int as n from public.assessment_final_related_diagram_reviews r
     join public.assessment_final_related_diagram_captures c on c.id = r.capture_id
     where c.assessment_submission_id = '${resubmitRow.submissionId}'`,
  );
  assert.equal(copied.n, 0);
  const candidateStill = await one(
    `select submission_id::text as submission_id
     from public.assessment_evaluation_candidates
     where student_user_id = '${S1}' and assessment_milestone_id = '${MILESTONE}'`,
  );
  assert.equal(candidateStill.submission_id, SUB1);
  console.log("ok - a later submission gets its own figure and does not inherit the old evaluation");

  const other = await fail(
    `select public.apply_final_related_diagram_captures(
      '${OTHER_MILESTONE}', '${TEACHER}', '${ORG}', 'SP-001', 1, 'nope',
      'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
    )`,
  );
  assert.match(other, /preview_stale|not_final/);
  console.log("ok - the verification related-diagram milestone is not a capture target");

  await db.close();
  console.log("local postgresql capture checks passed");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
