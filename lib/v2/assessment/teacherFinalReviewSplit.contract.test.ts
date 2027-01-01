/**
 * Teacher final-review split display contract.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/teacherFinalReviewSplit.contract.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync("app/v2/teacher/reviews/[milestoneId]/[studentId]/page.tsx", "utf8");
const client = readFileSync("components/v2/assessment/TeacherReviewStudentDetailClient.tsx", "utf8");
const pane = readFileSync("components/v2/assessment/FinalCombinedAiStudentPane.tsx", "utf8");
const review = readFileSync("components/v2/assessment/TeacherAssessmentReviewPanel.tsx", "utf8");
const diagram = readFileSync("components/v2/assessment/FinalRelatedDiagramPanel.tsx", "utf8");
const actions = readFileSync("app/v2/actions/finalCombinedEvaluation.ts", "utf8");
const workspace = readFileSync("components/v2/assessment/FinalCategoryWorkspace.tsx", "utf8");
const studentReturn = readFileSync("components/v2/assessment/FinalCategoryReturnView.tsx", "utf8");
const studentWorkspace = readFileSync("components/v2/assessment/StudentFeedbackWorkspace.tsx", "utf8");

assert.match(page, /milestoneType === "final"/);
assert.match(page, /flex h-dvh min-h-0 flex-col overflow-hidden/);
assert.match(client, /data-final-review-split="true"/);
assert.match(client, /landscape:flex-row/);
assert.match(client, /data-final-review-pane="submission"/);
assert.match(client, /data-final-review-pane="evaluation"/);
assert.match(client, /overflow-y-auto overscroll-contain/);
assert.match(client, /getFinalCombinedAiCandidateForStudentAction/);
assert.match(client, /getUnsubmittedEvaluationMaterialViewAction/);
assert.match(client, /提出記録は作成しません/);
assert.match(client, /layout="embedded"/);
assert.match(client, /collapseLegacyAi/);
assert.match(client, /FinalCategoryWorkspace/);
assert.match(client, /既存の提出評価（保全）/);
assert.match(client, /preserveReadOnly/);
assert.match(review, /preserveReadOnly/);
assert.match(review, /保全中の提出評価/);
assert.match(client, /pane="submission"/);
assert.doesNotMatch(client, /旧AI評価の書き出しと取込/);
assert.match(pane, /AI評価（確認用）/);
assert.match(pane, /引用根拠/);
assert.match(pane, /様式2のAI評価7観点/);
assert.match(pane, /様式3のAI評価7観点/);
assert.match(pane, /根拠情報カードとアセスメントの対応/);
assert.match(pane, /関連図のAI定性評価/);
assert.match(pane, /最終総括AI評価7観点/);
assert.match(pane, /思考過程の連続性/);
assert.match(pane, /学生へのフィードバック案/);
assert.match(pane, /評価不能/);
assert.match(review, /layout\?: "overlay" \| "embedded"/);
assert.match(review, /hideLegacyAi/);
assert.match(review, /教員の正式評価/);
assert.match(diagram, /pane\?: "full" \| "submission" \| "review"/);
assert.match(diagram, /下書き保存/);
assert.match(diagram, /関連図評価を確定/);
assert.doesNotMatch(diagram, /旧AI評価の書き出しと取込/);
assert.match(actions, /getFinalCombinedAiCandidateForStudentAction/);
assert.match(actions, /getUnsubmittedEvaluationMaterialViewAction/);
assert.doesNotMatch(actions, /create table|alter table|drop table/i);
assert.doesNotMatch(client, /autoFinalize|autoReturn/);
assert.match(workspace, /未生成/);
assert.match(workspace, /学生向け評価理由/);
assert.match(workspace, /この学生の採用可能な評価を一括採用/);
assert.doesNotMatch(workspace, /教員確認が必要/);
assert.match(studentReturn, /if \(!body\.trim\(\)\) return null/);
assert.doesNotMatch(studentReturn, /教員確認が必要|未生成/);
assert.doesNotMatch(studentWorkspace, /教員確認が必要/);

console.log("teacher final review split contract: ok");
