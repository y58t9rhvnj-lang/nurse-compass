/**
 * 0037 RPC / Action の文言検査。
 * 実PostgreSQLでのトランザクション動作は検証しない。
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/ai/relatedDiagramAi0037Rpc.contract.test.ts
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

function src(rel: string): string {
  return readFileSync(new URL(rel, import.meta.url), "utf8");
}

const sql = src("../../../../supabase/migrations/0037_related_diagram_ai_evaluation.sql");
const adoptAction = src("../../../../app/v2/actions/relatedDiagramAiAdopt.ts");
const importAction = src("../../../../app/v2/actions/relatedDiagramAiImport.ts");
const importCore = src("./relatedDiagramAiImport.ts");
const adoptRepo = src("./relatedDiagramAiAdoptionRepository.ts");
const stagingRepo = src("./relatedDiagramAiStagingRepository.ts");

test("SQL文言: 採用RPCは SECURITY DEFINER と search_path=public", () => {
  assert.match(sql, /create or replace function public\.adopt_related_diagram_ai_candidate\(/);
  const adopt = sql.slice(sql.indexOf("create or replace function public.adopt_related_diagram_ai_candidate"));
  assert.match(adopt, /security definer/);
  assert.match(adopt, /set search_path = public/);
  assert.match(
    sql,
    /grant execute on function public\.adopt_related_diagram_ai_candidate\([^)]+\)\s+to authenticated/,
  );
  assert.match(
    sql,
    /revoke all on function public\.adopt_related_diagram_ai_candidate\([^)]+\)\s+from public/,
  );
  assert.match(
    sql,
    /revoke all on function public\.adopt_related_diagram_ai_candidate\([^)]+\)\s+from anon/,
  );
});

test("SQL文言: 採用は同一TXで下書き・履歴・監査、失敗は RAISE", () => {
  const adopt = sql.slice(
    sql.indexOf("create or replace function public.adopt_related_diagram_ai_candidate"),
    sql.indexOf("create or replace function public.import_related_diagram_ai_result"),
  );
  assert.match(adopt, /for update/);
  assert.match(adopt, /insert into public\.related_diagram_reviews/);
  assert.match(adopt, /update public\.related_diagram_reviews/);
  assert.match(adopt, /insert into public\.related_diagram_ai_evaluation_adoptions/);
  assert.match(adopt, /insert into public\.related_diagram_ai_evaluation_audit_logs/);
  assert.match(adopt, /raise exception 'RD_AI_ADOPT:conflict'/);
  assert.match(adopt, /client_operation_id/);
  assert.match(adopt, /and updated_at = v_lock_updated_at/);
  assert.match(adopt, /and status = 'draft'/);
  assert.match(
    adopt,
    /and \(\s*returned_at is null\s*or return_revoked_at is not null\s*\)/,
  );
  assert.match(adopt, /on conflict \(related_diagram_submission_id\) do nothing/);
  assert.match(adopt, /v_role <> 'teacher'/);
  assert.match(adopt, /p_base_updated_at is null/);
  assert.match(adopt, /replace_confirmation_required/);
  assert.match(adopt, /overall_level_gate/);
  assert.match(adopt, /staging_superseded/);
  assert.match(adopt, /verification_channel_mismatch/);
  assert.equal(adopt.includes("createAdminSupabaseClient"), false);
});

test("SQL文言: 採用ロックは評価行→提出行→staging（0036確定と循環しない）", () => {
  const adopt = sql.slice(
    sql.indexOf("create or replace function public.adopt_related_diagram_ai_candidate"),
    sql.indexOf("create or replace function public.import_related_diagram_ai_result"),
  );
  const reviewLock = adopt.indexOf(
    "from public.related_diagram_reviews\n  where related_diagram_submission_id = p_related_diagram_submission_id",
  );
  const firstInsert = adopt.indexOf("insert into public.related_diagram_reviews (");
  const submissionLock = adopt.indexOf(
    "from public.related_diagram_submissions\n    where id = p_related_diagram_submission_id\n      and organization_id = v_org\n    for update",
  );
  const stagingLock = adopt.indexOf(
    "from public.related_diagram_ai_evaluation_staging\n    where id = p_staging_id",
  );
  assert.ok(reviewLock > 0);
  assert.ok(firstInsert > reviewLock);
  assert.ok(submissionLock > firstInsert);
  assert.ok(stagingLock > submissionLock);
  assert.equal(adopt.includes("hashtext('rd:'"), false);
  assert.match(sql, /0036 確定（評価行 → rd:milestone:student advisory → 提出行）と循環しない/);
});

test("SQL文言: 採用冪等は本人・組織・提出・staging・選択内容を照合する", () => {
  const adopt = sql.slice(
    sql.indexOf("create or replace function public.adopt_related_diagram_ai_candidate"),
    sql.indexOf("create or replace function public.import_related_diagram_ai_result"),
  );
  assert.match(adopt, /operation_selection_json/);
  assert.match(adopt, /v_existing.adopted_by is distinct from v_uid/);
  assert.match(adopt, /v_existing.related_diagram_submission_id is distinct from p_related_diagram_submission_id/);
  assert.match(adopt, /v_existing.staging_id is distinct from p_staging_id/);
  assert.match(adopt, /operation_mismatch/);
});

test("SQL文言: 取込RPCは課題・提出・版・経路・点数をRPC内で検証する", () => {
  const imp = sql.slice(sql.indexOf("create or replace function public.import_related_diagram_ai_result"));
  assert.match(imp, /evaluation_kind/);
  assert.match(imp, /package_schema_version/);
  assert.match(imp, /rubric_version/);
  assert.match(imp, /related_diagram_submission_id/);
  assert.match(imp, /rd1_form3_continuity/);
  assert.match(imp, /auto_apply_forbidden/);
  assert.match(imp, /private_note/);
  assert.match(imp, /overall_level_gate/);
  assert.match(imp, /v_submission.assessment_milestone_id is distinct from v_request.assessment_milestone_id/);
});

test("SQL文言: 取込RPCは advisory lock と two-phase を同一TX", () => {
  const imp = sql.slice(sql.indexOf("create or replace function public.import_related_diagram_ai_result"));
  assert.match(imp, /security definer/);
  assert.match(imp, /set search_path = public/);
  assert.match(imp, /pg_advisory_xact_lock\(\s*370037,/);
  assert.match(imp, /'invalid'/);
  assert.match(imp, /review_status = 'superseded'/);
  assert.match(imp, /set review_status = 'needs_review'/);
  assert.match(imp, /used_at = coalesce\(used_at, v_now\)/);
  assert.match(imp, /status in \('generated', 'used'\)/);
  assert.match(imp, /duplicate_result/);
  assert.match(imp, /one_active_conflict/);
  assert.match(imp, /rd_ai_eval_staging_org_result_hash_unique/);
  assert.match(imp, /rd_ai_eval_staging_one_active_per_submission/);
  assert.match(imp, /request_expired/);
  assert.match(imp, /channel_mismatch/);
  assert.match(imp, /v_role not in \('teacher', 'admin'\)/);
  assert.match(
    sql,
    /grant execute on function public\.import_related_diagram_ai_result\([^)]+\)\s+to authenticated/,
  );
});

test("SQL文言: used は一度きり消費ではない", () => {
  assert.match(sql, /一度きり消費ではない/);
  assert.match(sql, /同じrequestへ別結果の再取込を許す/);
});

test("Action文言: 採用は画面の baseUpdatedAt を置換せず RPC へ渡す", () => {
  assert.match(adoptAction, /rpcAdoptRelatedDiagramAiCandidate/);
  assert.match(adoptAction, /clientOperationId/);
  assert.match(adoptAction, /baseUpdatedAt: review \? input\.baseUpdatedAt : null/);
  assert.equal(adoptAction.includes("baseUpdatedAt: review.updatedAt"), false);
  assert.equal(adoptAction.includes("insertRelatedDiagramReviewDraft"), false);
  assert.equal(adoptAction.includes("updateRelatedDiagramReviewDraft"), false);
  assert.equal(adoptAction.includes("createAdminSupabaseClient"), false);
  assert.equal(adoptAction.includes("export type"), false);
  assert.match(adoptRepo, /adopt_related_diagram_ai_candidate/);
});

test("Action文言: 取込は user client の RPC。二段書き関数を使わない", () => {
  assert.match(importCore, /rpcImportRelatedDiagramAiResult/);
  assert.equal(importCore.includes("insertRelatedDiagramAiStagingThenSupersede"), false);
  assert.equal(importCore.includes("markRelatedDiagramAiRequestUsed"), false);
  assert.equal(importAction.includes("createAdminSupabaseClient"), false);
  assert.equal(importAction.includes("export type"), false);
  assert.match(stagingRepo, /import_related_diagram_ai_judgment/);
  assert.match(sql, /function public\.import_related_diagram_ai_result/);
  assert.equal(stagingRepo.includes("review_status: input.reviewStatus"), false);
});

test("SQL文言検査であり実PostgreSQLの同時実行検証ではないことを明示する", () => {
  const self = src("./relatedDiagramAi0037Rpc.contract.test.ts");
  assert.match(self, /実PostgreSQLでのトランザクション動作は検証しない/);
  assert.match(self, /同時実行検証ではない|実PostgreSQL/);
});

console.log(`\n${passed} passed`);
console.log("NOTE: SQL text inspection only. Transaction behavior is not proven on a live PostgreSQL.");
