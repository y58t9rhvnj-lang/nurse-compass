/**
 * 0038 is additive. 0036 and 0037 are not rewritten.
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/ai/relatedDiagramAi0038Rpc.contract.test.ts
 * SQL text inspection only. This does not execute PostgreSQL.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

const sql = readFileSync(
  new URL("../../../../supabase/migrations/0038_related_diagram_ai_judgment.sql", import.meta.url),
  "utf8",
);
const previous = readFileSync(
  new URL("../../../../supabase/migrations/0037_related_diagram_ai_evaluation.sql", import.meta.url),
  "utf8",
);

test("0038 adds a qualitative import and does not replace 0037", () => {
  assert.match(sql, /import_related_diagram_ai_judgment/);
  assert.match(sql, /dimension_findings/);
  assert.match(sql, /teacher_disposition/);
  assert.equal(sql.includes("item_evaluations") && sql.includes("jsonb_array_length(p_raw_result_json->'item_evaluations')"), false);
  assert.match(previous, /function public\.import_related_diagram_ai_result/);
  assert.match(previous, /overall_level_gate/);
  assert.equal(sql.includes("create or replace function public.import_related_diagram_ai_result"), false);
  assert.equal(sql.includes("create or replace function public.adopt_related_diagram_ai_candidate"), false);
});

test("0038 checks snapshot evidence and shares the 0037 import lock", () => {
  assert.match(sql, /evidence_not_in_snapshot/);
  assert.match(sql, /diagram_snapshot->'graph'->'cards'/);
  assert.match(sql, /form3_snapshot->'assessmentCards'/);
  assert.match(sql, /pg_advisory_xact_lock\(\s*370037,/);
  assert.equal(sql.includes("370038"), false);
});

test("0038 import rejects score gates and does not write teacher reviews", () => {
  assert.match(sql, /item_evaluations/);
  assert.match(sql, /diagnostic_total/);
  assert.match(sql, /auto_apply_forbidden/);
  assert.match(sql, /submission_number/);
  assert.match(sql, /review_status = 'superseded'/);
  assert.equal(sql.includes("insert into public.related_diagram_reviews"), false);
  assert.equal(sql.includes("overall_level_gate"), false);
  assert.match(sql, /security definer/);
  assert.match(sql, /set search_path = public/);
  assert.match(sql, /grant execute on function public\.import_related_diagram_ai_judgment/);
  assert.match(sql, /from anon/);
});

test("disposition records teacher choice without returning the review", () => {
  assert.match(sql, /set_related_diagram_ai_teacher_disposition/);
  assert.match(sql, /v_role is distinct from 'teacher'/);
  assert.match(sql, /'dismissed'/);
  assert.equal(sql.includes("returned_at"), false);
  assert.match(sql, /related_diagram.ai_eval.disposition/);
});

console.log(`\n${passed} passed`);
