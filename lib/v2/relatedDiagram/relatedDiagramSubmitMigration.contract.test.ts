/**
 * 0036 SQL contract (source inspection). Not a live-DB proof.
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/relatedDiagramSubmitMigration.contract.test.ts
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (e) {
    console.error(`FAIL - ${name}`);
    throw e;
  }
}

const sql = readFileSync(
  new URL("../../../supabase/migrations/0036_related_diagram_submit_and_review.sql", import.meta.url),
  "utf8",
);
const sql19 = readFileSync(
  new URL("../../../supabase/migrations/0019_assessment_milestones.sql", import.meta.url),
  "utf8",
);
const sql30 = readFileSync(
  new URL("../../../supabase/migrations/0030_related_diagram_v1_schema.sql", import.meta.url),
  "utf8",
);

test("A. related_diagram is added to milestone types; old five remain", () => {
  assert.match(sql, /related_diagram/);
  for (const t of ["form2", "form3_progress", "form3_complete", "final", "custom"]) {
    assert.match(sql, new RegExp(`'${t}'`));
  }
});

test("B2. old unique is dropped; numbering is milestone-scoped", () => {
  assert.match(
    sql,
    /drop constraint if exists related_diagram_submissions_related_diagram_id_submission_n_key/,
  );
  assert.equal(
    sql.includes(
      "related_diagram_submissions_related_diagram_id_submission_number_key",
    ),
    false,
  );
  const numbering = sql.slice(
    sql.indexOf("uq_rd_submissions_milestone_student_number"),
    sql.indexOf("uq_rd_submissions_milestone_client_request"),
  );
  assert.match(numbering, /assessment_milestone_id,\s*student_user_id,\s*submission_number/);
  assert.match(numbering, /where assessment_milestone_id is not null/);
  assert.equal(/unique\s*\(\s*related_diagram_id\s*,\s*submission_number\s*\)/i.test(sql), false);
});

test("B. existing submissions are not guessed onto a milestone", () => {
  assert.equal(/update\s+public\.related_diagram_submissions\s+set\s+assessment_milestone_id/i.test(sql), false);
  assert.match(sql, /推測で埋めない|推測しない/);
  assert.match(sql, /add column if not exists assessment_milestone_id uuid null/);
});

test("B3. new submit requires saved form3; existing null snapshots are not deleted", () => {
  assert.match(sql, /error',\s*'no_form3'/);
  assert.match(sql, /様式3を保存してから、関連図を提出してください/);
  assert.match(sql, /既存の form3_snapshot null 行は削除・補完しない/);
  assert.equal(/delete\s+from\s+public\.related_diagram_submissions/i.test(sql), false);
});

test("C. submit RPC locks draft + form3, checks versions, inserts once", () => {
  const start = sql.indexOf(
    "create or replace function public.submit_related_diagram_submission",
  );
  const fn = sql.slice(start, sql.indexOf("$$;", start));
  assert.match(fn, /for update/);
  assert.match(fn, /stale_related_diagram/);
  assert.match(fn, /stale_form3/);
  assert.match(fn, /pg_advisory_xact_lock/);
  assert.match(fn, /idempotent',\s*true/);
  assert.match(fn, /route_scene/);
  assert.match(fn, /form3_snapshot/);
  assert.match(fn, /knowledge_snapshot/);
  assert.match(fn, /milestone_type is distinct from 'related_diagram'/);
  assert.match(fn, /and s.organization_id = v_org/);
  assert.match(fn, /and organization_id = v_org/);
  assert.match(fn, /v_kg := null;/);
  assert.equal(/update\s+public\.related_diagram_records/i.test(fn), false);
});

test("D. assessment submit rejects related_diagram without changing 5-type path", () => {
  assert.match(sql, /related_diagram_milestone_not_allowed/);
  assert.match(sql, /この課題は関連図提出から提出してください/);
  assert.match(sql, /pg_advisory_xact_lock/);
  assert.match(sql, /client_request_id/);
  assert.match(sql19, /create or replace function public.submit_assessment_submission/);
});

test("E. snapshot columns cannot be updated; late review columns can", () => {
  assert.match(sql, /reject_related_diagram_submission_snapshot_mutation/);
  assert.match(sql, /late_review_status/);
  assert.match(sql, /diagram_snapshot is distinct from old.diagram_snapshot/);
});

test("F. student return RPC omits private_note", () => {
  const studentFn = sql.slice(sql.indexOf("get_my_returned_related_diagram_review"));
  assert.equal(studentFn.includes("private_note"), false);
  assert.equal(studentFn.includes("privateNote"), false);
  assert.match(studentFn, /overallLevel/);
  assert.match(studentFn, /diagnosticTotal/);
  assert.match(sql, /学生は SELECT 不可/);
});

test("G. complete trigger enforces Level 4 gate and candidate identity", () => {
  assert.match(sql, /related_diagram_review_level_gate/);
  assert.match(sql, /v_overall >= 4 and \(v_rd3 < 3 or v_rd4 < 3\)/);
  assert.match(sql, /related_diagram_review_not_candidate/);
  assert.match(sql, /old.status = 'completed'/);
  assert.match(sql, /related_diagram_evaluation_candidates/);
  const completeFn = sql.slice(
    sql.indexOf("enforce_related_diagram_review_complete"),
    sql.indexOf("trg_rd_reviews_complete_gate"),
  );
  assert.match(completeFn, /hashtext\('rd:' \|\| new.assessment_milestone_id/);
  assert.match(completeFn, /for update/);
  assert.match(completeFn, /related_diagram_review_identity_mismatch/);
  assert.match(completeFn, /assessment_cycle_id is distinct from new.assessment_cycle_id/);
  assert.match(completeFn, /related_diagram_review_identity_immutable/);
  assert.match(completeFn, /related_diagram_review_completed_immutable/);
  assert.match(completeFn, /related_diagram_review_publish_invalid/);
  assert.match(completeFn, /related_diagram_review_revoke_invalid/);
  assert.match(completeFn, /new.private_note is distinct from old.private_note/);
  assert.match(completeFn, /候補の再検証だけ省略/);
  assert.equal(
    completeFn.includes("if tg_op = 'UPDATE' and old.status = 'completed' then"),
    false,
  );
});

test("G2. submit / complete / late-review share the same advisory lock key", () => {
  assert.match(sql, /hashtext\('rd:' \|\| v_m.id::text \|\| ':' \|\| v_uid::text\)/);
  assert.match(
    sql,
    /hashtext\('rd:' \|\| new.assessment_milestone_id::text \|\| ':' \|\| new.student_user_id::text\)/,
  );
  assert.match(
    sql,
    /hashtext\('rd:' \|\| v_sub.assessment_milestone_id::text \|\| ':' \|\| v_sub.student_user_id::text\)/,
  );
});

test("G3. student return RPC keeps historical published reviews with latest flag", () => {
  assert.match(sql, /'isLatestSubmission', x.is_latest_submission/);
  assert.match(sql, /'latestSubmissionNumber', x.latest_submission_number/);
  assert.equal(/update\s+public\.related_diagram_reviews\s+set\s+related_diagram_submission_id/i.test(sql), false);
  assert.equal(/return_revoked_at\s*=\s*now\(\)/i.test(sql), false);
});

test("H. 0030 still has no authenticated INSERT on submissions", () => {
  assert.match(sql30, /grant select on public.related_diagram_submissions to authenticated/);
  assert.equal(
    /grant insert on public.related_diagram_submissions to authenticated/i.test(sql30),
    false,
  );
});

test("H2. precheck SQL does not reference assessment_milestone_id", () => {
  const pre = readFileSync(
    new URL("../../../scripts/sql/0036-related-diagram-precheck.sql", import.meta.url),
    "utf8",
  );
  const post = readFileSync(
    new URL("../../../scripts/sql/0036-related-diagram-postcheck.sql", import.meta.url),
    "utf8",
  );
  assert.equal(pre.includes("assessment_milestone_id"), false);
  assert.match(pre, /count\(\*\)/);
  assert.match(post, /assessment_milestone_id/);
  assert.match(post, /form3_snapshot is null/);
  assert.match(
    post,
    /related_diagram_submissions_related_diagram_id_submission_n_key/,
  );
  assert.match(post, /uq_rd_submissions_milestone_student_number/);
});

test("I. free canvas migration is not this file", () => {
  assert.equal(sql.includes("free_canvas"), false);
});

test("J. existing assessment Action also rejects related_diagram", () => {
  const action = readFileSync(
    new URL("../../../app/v2/actions/assessmentSubmission.ts", import.meta.url),
    "utf8",
  );
  assert.match(action, /related_diagram/);
  assert.match(action, /関連図提出から提出してください/);
});

console.log(`\n${passed} passed`);
console.log(
  "NOTE: this file inspects SQL text. It is not a live PostgreSQL execution.",
);
