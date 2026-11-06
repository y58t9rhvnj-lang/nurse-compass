/**
 * 学生提出画面の表示ヘルパー回帰。
 * 本番 crash（undefined.label）を固定しつつ、開発中の related_diagram 提出と
 * 未知種別の準備中・取得失敗の再試行を混ぜない。
 *
 * Run: npx tsx lib/v2/assessment/studentSubmissionDisplay.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  formatSubmissionScopeJa,
  milestoneTypeLabel,
  evaluationTypeLabel,
  defaultScopeForType,
} from "./submissionScope";
import {
  isEmptySubmissionsCopy,
  isSupportedStudentSubmissionType,
  studentSubmissionWorkspaceTarget,
  studentTaskLoadErrorMessage,
} from "./studentSubmissionDisplay";
import {
  buildStudentSubmissionTasks,
  relatedDiagramFetchFailureBlocksTaskList,
} from "./studentSubmissionTasks";
import type { AssessmentMilestoneRow } from "./types";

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

function milestone(
  type: string,
  overrides: Partial<AssessmentMilestoneRow> = {},
): AssessmentMilestoneRow {
  return {
    id: "m1",
    assessmentCycleId: "c1",
    organizationId: "o1",
    title: "課題",
    description: null,
    milestoneType: type as AssessmentMilestoneRow["milestoneType"],
    sequenceNumber: 1,
    opensAt: null,
    deadlineAt: "2026-12-01T00:00:00.000Z",
    closesAt: null,
    submissionScope: defaultScopeForType(
      type === "related_diagram" ? "related_diagram" : "form2",
    ),
    evaluationType: "formative",
    status: "open",
    createdBy: "t1",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

test("本番 HEAD 相当の switch は related_diagram で label 参照が落ちる", () => {
  function headWorkspaceTarget(type: string): { label: string } | undefined {
    switch (type) {
      case "form2":
        return { label: "様式2を確認する" };
      case "form3_progress":
      case "form3_complete":
        return { label: "様式3を確認する" };
      case "final":
      case "custom":
        return { label: "様式2を確認する" };
    }
  }
  assert.throws(() => {
    const target = headWorkspaceTarget("related_diagram");
    void target!.label;
  }, TypeError);
});

test("related_diagram は確認先あり・提出対象", () => {
  const target = studentSubmissionWorkspaceTarget("related_diagram");
  assert.equal(target.available, true);
  assert.equal(target.view, "related-diagram");
  assert.equal(target.label, "関連図を確認する");
  assert.equal(isSupportedStudentSubmissionType("related_diagram"), true);
});

test("未知 milestone_type でも undefined.label にならず提出不可", () => {
  for (const type of [undefined, null, "", "unknown_future_type"]) {
    const target = studentSubmissionWorkspaceTarget(type);
    assert.equal(target.available, false);
    assert.equal(target.view, null);
    assert.equal(target.label, "準備中");
  }
});

test("既知種別の確認先と提出可否は維持する", () => {
  assert.equal(studentSubmissionWorkspaceTarget("form2").available, true);
  assert.equal(
    studentSubmissionWorkspaceTarget("form2").label,
    "様式2を確認する",
  );
  assert.equal(studentSubmissionWorkspaceTarget("form3_complete").view, "form3");
  assert.equal(isSupportedStudentSubmissionType("form2"), true);
  assert.equal(isSupportedStudentSubmissionType("form3_progress"), true);
  assert.equal(isSupportedStudentSubmissionType("custom"), true);
});

test("related_diagram 課題は一覧に出して提出可。未知種別はバッジ対象外", () => {
  const { tasks, pendingBadgeCount } = buildStudentSubmissionTasks({
    milestones: [
      { milestone: milestone("related_diagram"), cycleTitle: "C", caseId: "SP-001" },
      { milestone: milestone("form2", { id: "m2", sequenceNumber: 2 }), cycleTitle: "C", caseId: "SP-001" },
      {
        milestone: milestone("future_type", { id: "m3", sequenceNumber: 3 }),
        cycleTitle: "C",
        caseId: "SP-001",
      },
    ],
    submissions: [],
    serverNow: "2026-06-01T00:00:00.000Z",
  });
  const rd = tasks.find((t) => String(t.milestoneType) === "related_diagram");
  const form2 = tasks.find((t) => t.milestoneType === "form2");
  const unknown = tasks.find((t) => String(t.milestoneType) === "future_type");
  assert.ok(rd);
  assert.ok(form2);
  assert.ok(unknown);
  assert.equal(rd?.canSubmit, true);
  assert.equal(form2?.canSubmit, true);
  assert.equal(unknown?.canSubmit, false);
  assert.equal(pendingBadgeCount, 2);
});

test("関連図・未知種別のラベルは undefined を返さない", () => {
  const rdScope = defaultScopeForType("related_diagram");
  assert.equal(milestoneTypeLabel("related_diagram"), "関連図");
  assert.equal(milestoneTypeLabel("not-a-type"), "提出課題");
  assert.equal(
    formatSubmissionScopeJa("related_diagram", rdScope),
    "患者A関連図・様式3（提出時点）",
  );
  assert.equal(formatSubmissionScopeJa("not-a-type", null), "準備中");
  assert.equal(
    formatSubmissionScopeJa("form2", defaultScopeForType("form2")),
    "様式2・患者理解",
  );
  assert.equal(evaluationTypeLabel("formative"), "形成評価");
  assert.equal(evaluationTypeLabel("mystery"), "評価種別未設定");
});

test("関連図提出の取得失敗は関連図課題があるときだけ一覧失敗にする", () => {
  assert.equal(
    relatedDiagramFetchFailureBlocksTaskList(["form2", "related_diagram"], true),
    true,
  );
  assert.equal(
    relatedDiagramFetchFailureBlocksTaskList(["form2", "form3_complete"], true),
    false,
  );
  assert.equal(
    relatedDiagramFetchFailureBlocksTaskList(["related_diagram"], false),
    false,
  );
});

test("取得失敗メッセージは課題なし・未提出と区別する", () => {
  const unauthorized = studentTaskLoadErrorMessage("unauthorized");
  const dbError = studentTaskLoadErrorMessage("db_error");
  assert.equal(isEmptySubmissionsCopy(unauthorized), false);
  assert.equal(isEmptySubmissionsCopy(dbError), false);
  assert.match(unauthorized, /ログイン/);
  assert.match(dbError, /読み込めませんでした/);
  assert.equal(
    isEmptySubmissionsCopy("現在、表示できる提出課題はありません。"),
    true,
  );
});

test("提出画面は関連図提出へ接続し、未知種別の準備中と再試行がある", () => {
  const workspace = src(
    "../../../components/v2/assessment/StudentSubmissionsWorkspace.tsx",
  );
  const action = src("../../../app/v2/actions/assessmentSubmission.ts");
  assert.match(workspace, /関連図を開いて提出/);
  assert.match(workspace, /\/v2\/student\/related-diagram\?milestone=/);
  assert.match(workspace, /準備中/);
  assert.match(workspace, /再試行/);
  assert.match(workspace, /現在、表示できる提出課題はありません/);
  assert.match(action, /listOwnRelatedDiagramSubmissionsForCase/);
  assert.match(action, /\[v2-student-tasks\]/);
});

console.log(`\n${passed} passed`);
