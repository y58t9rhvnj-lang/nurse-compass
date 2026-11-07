/**
 * Phase 2 UI contract (source inspection). Not a live-DB proof.
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/relatedDiagramPhase2Ui.contract.test.ts
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relatedDiagramRowToTaskSubmission } from "./relatedDiagramSubmissionList";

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

test("A. student tasks merge related_diagram_submissions", () => {
  const action = src("../../../app/v2/actions/assessmentSubmission.ts");
  assert.match(action, /listOwnRelatedDiagramSubmissionsForCase/);
  assert.match(action, /relatedDiagramRowToTaskSubmission/);
  assert.match(action, /relatedDiagramFetchFailureBlocksTaskList/);
  const workspace = src(
    "../../../components/v2/assessment/StudentSubmissionsWorkspace.tsx",
  );
  assert.match(workspace, /task.milestoneType === "related_diagram"/);
  assert.match(workspace, /関連図を開いて提出/);
  assert.match(workspace, /\/v2\/student\/related-diagram\?milestone=/);
  assert.match(workspace, /studentSubmissionWorkspaceTarget/);
  assert.match(workspace, /studentTaskLoadErrorMessage/);
  assert.match(workspace, /再試行/);
  assert.match(workspace, /現在、表示できる提出課題はありません/);
  assert.equal(workspace.includes("submitRelatedDiagramAction"), false);
  assert.equal(workspace.includes('persistStatus: "saved"'), false);
});

test("B. same diagram can be #1 on two milestones in mapper", () => {
  const base = {
    id: "s1",
    relatedDiagramId: "rd1",
    organizationId: "org",
    studentUserId: "stu",
    academicYear: 2026,
    caseId: "SP-001",
    assessmentCycleId: "c1",
    assessmentMilestoneId: "m1",
    submissionNumber: 1,
    submittedAt: "2026-10-01T00:00:00.000Z",
    timingStatus: "on_time" as const,
    lateReviewStatus: null,
    diagramSnapshot: {},
    form3Snapshot: null,
    form3SnapshotRef: null,
    knowledgeSnapshot: {},
    sourceVersions: {},
    clientRequestId: "req-1",
  };
  const a = relatedDiagramRowToTaskSubmission(base);
  const b = relatedDiagramRowToTaskSubmission({
    ...base,
    id: "s2",
    assessmentMilestoneId: "m2",
    clientRequestId: "req-2",
  });
  assert.equal(a?.submissionNumber, 1);
  assert.equal(b?.submissionNumber, 1);
  assert.equal(a?.assessmentMilestoneId, "m1");
  assert.equal(b?.assessmentMilestoneId, "m2");
});

test("C. snapshot parser requires graph and ignores client extras", () => {
  const read = src("./relatedDiagramSnapshotRead.ts");
  assert.match(read, /validateSemanticGraph/);
  assert.match(read, /if \(!graph \|\| typeof graph !== "object"\) return null/);
  assert.match(read, /form3DataFromRelatedDiagramSnapshot/);
});

test("D. teacher create type and review pages branch related_diagram", () => {
  const create = src(
    "../../../components/v2/assessment/TeacherAssessmentMilestonesClient.tsx",
  );
  assert.match(create, /"related_diagram"/);
  const studentsPage = src(
    "../../../app/v2/teacher/reviews/[milestoneId]/page.tsx",
  );
  assert.match(studentsPage, /RelatedDiagramTeacherStudentsClient/);
  const list = src(
    "../../../components/v2/relatedDiagram/RelatedDiagramTeacherStudentsClient.tsx",
  );
  assert.match(list, /未提出/);
  assert.match(list, /評価対象あり/);
  assert.match(list, /未返却のみ/);
  assert.equal(
    list.includes("@/components/v2/assessment/TeacherAiExportDialog"),
    false,
  );
  assert.equal(list.includes("一括AI"), false);
  assert.equal(list.includes("一括承認"), false);
  assert.equal(list.includes("選択した評価を確定"), false);
  assert.match(list, /RelatedDiagramTeacherAiImportDialog/);
  assert.match(list, /検証用: AI評価結果を取込/);
  assert.equal(list.includes("一括AI Package"), false);
  assert.equal(list.includes("一括AI結果"), false);
  const detailPage = src(
    "../../../app/v2/teacher/reviews/[milestoneId]/[studentId]/page.tsx",
  );
  assert.match(detailPage, /RelatedDiagramTeacherStudentDetailClient/);
  const viewer = src(
    "../../../components/v2/relatedDiagram/RelatedDiagramSubmissionViewer.tsx",
  );
  assert.match(viewer, /interactive=\{false\}/);
  assert.equal(viewer.includes("onSave"), false);
  const panel = src(
    "../../../components/v2/relatedDiagram/RelatedDiagramTeacherReviewPanel.tsx",
  );
  assert.match(panel, /診断合計/);
  assert.match(panel, /学生へ返却/);
  assert.match(panel, /評価を開く/);
  assert.match(panel, /評価を確定/);
  assert.equal(panel.includes("総合点"), false);
  assert.equal(panel.includes("ASSESSMENT_RUBRIC_KEYS"), false);
  const write = src("../../../app/v2/actions/relatedDiagramReviewWrite.ts");
  assert.equal(write.includes("export type {"), false);
  assert.match(write, /related_diagram_reviews_submission_unique/);
  const detail = src(
    "../../../components/v2/relatedDiagram/RelatedDiagramTeacherStudentDetailClient.tsx",
  );
  assert.ok(detail.includes("finally"));
  assert.ok(detail.includes("setPending(false)"));
  assert.ok(detail.includes('setSaveNotice("保存済み")'));
  assert.match(panel, /saveNotice/);
  assert.match(panel, /RelatedDiagramTeacherAiCandidatePanel/);
  assert.equal(panel.includes("TeacherAiEvaluationCandidatePanel"), false);
});

test("E. student feedback has a separate related-diagram section", () => {
  const fb = src(
    "../../../components/v2/assessment/StudentFeedbackWorkspace.tsx",
  );
  assert.match(fb, /関連図の評価/);
  assert.match(fb, /診断合計/);
  assert.match(fb, /RELATED_DIAGRAM_OVERALL_LEVEL_LABEL/);
  assert.match(fb, /最新提出への評価ではない/);
  assert.equal(fb.includes("総合点"), false);
  assert.equal(fb.includes("privateNote"), false);
  assert.equal(fb.includes("private_note"), false);
  assert.equal(fb.includes("teacher_observation"), false);
  assert.equal(fb.includes("related_diagram_ai"), false);
  const studentFb = src("../../../app/v2/actions/relatedDiagramStudentFeedback.ts");
  assert.equal(studentFb.includes("relatedDiagramAi"), false);
  assert.equal(studentFb.includes("teacher_observation"), false);
});

test("F. editor submit dialog opens only when persistStatus is saved", () => {
  const editor = src(
    "../../../components/v2/relatedDiagram/RelatedDiagramStudentEditor.tsx",
  );
  const ws = src(
    "../../../components/v2/relatedDiagram/RelatedDiagramDevFixtureWorkspace.tsx",
  );
  const dialog = src(
    "../../../components/v2/relatedDiagram/RelatedDiagramSubmitDialog.tsx",
  );
  assert.match(editor, /showSubmitGuide/);
  assert.match(editor, /submitMilestoneId/);
  assert.match(ws, /canOpenRelatedDiagramSubmitDialog/);
  assert.match(ws, /submitRelatedDiagramAction/);
  assert.match(ws, /submitApi\?\.submit \?\? submitRelatedDiagramAction/);
  const submitCallStart = ws.indexOf("const res = await confirmSubmit(");
  assert.ok(submitCallStart >= 0);
  const submitCall = ws.slice(submitCallStart, submitCallStart + 420);
  assert.equal(submitCall.includes("persistStatus"), false);
  assert.match(dialog, /最後に保存した内容を提出します/);
  assert.match(dialog, /様式3を保存してから、関連図を提出してください/);
  assert.match(dialog, /提出前の確認（提出はできます）/);
  assert.match(dialog, /提出前に考えること/);
  assert.equal(dialog.includes("warnings.length > 0"), true);
});

test("G. teacher candidate badge is VIEW id only", () => {
  const teacher = src("./relatedDiagramTeacherReview.ts");
  assert.match(teacher, /isEvaluationCandidate: candidateSubmissionId === s.id/);
  assert.equal(teacher.includes("isRelatedDiagramEvaluationCandidate"), false);
  const detail = src(
    "../../../components/v2/relatedDiagram/RelatedDiagramTeacherStudentDetailClient.tsx",
  );
  assert.match(detail, /現在の評価対象/);
  assert.match(detail, /資料欠落/);
  assert.match(detail, /関連図/);
  assert.match(detail, /提出履歴/);
  assert.equal(
    detail.includes("@/components/v2/assessment/TeacherAiExportDialog"),
    false,
  );
  assert.match(detail, /RelatedDiagramTeacherAiExportDialog/);
  assert.match(detail, /RelatedDiagramTeacherAiImportDialog/);
  assert.match(detail, /この提出をAI解析用エクスポート/);
});

console.log(`\n${passed} passed`);
