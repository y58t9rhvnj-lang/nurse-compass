/**
 * 学生提出画面の表示ヘルパー回帰。
 * 本番 iPad で related_diagram / 未知 milestone_type が workspaceTarget 未処理のまま
 * target.label 参照で error boundary に落ちた不具合の固定。
 *
 * Run: npx tsx lib/v2/assessment/studentSubmissionDisplay.test.ts
 */
import assert from "node:assert/strict";
import {
  formatSubmissionScopeJa,
  milestoneTypeLabel,
  evaluationTypeLabel,
  defaultScopeForType,
} from "./submissionScope";
import {
  isEmptySubmissionsCopy,
  studentSubmissionWorkspaceTarget,
  studentTaskLoadErrorMessage,
} from "./studentSubmissionDisplay";
import {
  buildStudentSubmissionTasks,
  relatedDiagramFetchFailureBlocksTaskList,
} from "./studentSubmissionTasks";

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

test("related_diagram の確認先は常に label を持つ（本番 crash 回帰）", () => {
  const target = studentSubmissionWorkspaceTarget("related_diagram");
  assert.equal(target.view, "related-diagram");
  assert.equal(typeof target.label, "string");
  assert.ok(target.label.length > 0);
  assert.equal(target.label, "関連図を確認する");
});

test("未知 milestone_type でも undefined.label にならない", () => {
  for (const type of [undefined, null, "", "unknown_future_type", "RELATED_DIAGRAM"]) {
    const target = studentSubmissionWorkspaceTarget(type);
    assert.equal(typeof target.view, "string");
    assert.equal(typeof target.label, "string");
    assert.ok(target.label.length > 0);
    assert.equal(target.view, "clinical-workspace");
    assert.equal(target.label, "課題を確認する");
  }
});

test("既知種別の確認先は維持する", () => {
  assert.equal(
    studentSubmissionWorkspaceTarget("form2").label,
    "様式2を確認する",
  );
  assert.equal(studentSubmissionWorkspaceTarget("form3_progress").view, "form3");
  assert.equal(studentSubmissionWorkspaceTarget("final").view, "clinical-workspace");
});

test("関連図・未知種別のラベル / 提出範囲は undefined を返さない", () => {
  const rdScope = defaultScopeForType("related_diagram");
  assert.equal(milestoneTypeLabel("related_diagram"), "関連図");
  assert.equal(milestoneTypeLabel("not-a-type"), "提出課題");
  assert.equal(
    formatSubmissionScopeJa("related_diagram", rdScope),
    "患者A関連図・様式3（提出時点）",
  );
  assert.equal(
    formatSubmissionScopeJa("not-a-type", null),
    "提出範囲を確認してください",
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
  const fixed = studentSubmissionWorkspaceTarget("related_diagram");
  assert.equal(fixed.label, "関連図を確認する");
});

test("related_diagram 課題は未提出でも一覧タスクになり確認先が取れる", () => {
  const { tasks, pendingBadgeCount } = buildStudentSubmissionTasks({
    milestones: [
      {
        milestone: {
          id: "m1",
          assessmentCycleId: "c1",
          organizationId: "o1",
          title: "関連図",
          description: null,
          milestoneType: "related_diagram",
          sequenceNumber: 1,
          opensAt: null,
          deadlineAt: "2026-12-01T00:00:00.000Z",
          closesAt: null,
          submissionScope: defaultScopeForType("related_diagram"),
          evaluationType: "formative",
          status: "open",
          createdBy: "t1",
          createdAt: "2026-01-01T00:00:00.000Z",
          updatedAt: "2026-01-01T00:00:00.000Z",
        },
        cycleTitle: "サイクル",
        caseId: "SP-001",
      },
    ],
    submissions: [],
    serverNow: "2026-06-01T00:00:00.000Z",
  });
  assert.equal(tasks.length, 1);
  assert.equal(tasks[0]?.milestoneType, "related_diagram");
  assert.equal(pendingBadgeCount, 1);
  const target = studentSubmissionWorkspaceTarget(tasks[0]?.milestoneType);
  assert.equal(typeof target.label, "string");
  assert.equal(target.view, "related-diagram");
});

test("取得失敗メッセージは空データ文言と区別する", () => {
  const unauthorized = studentTaskLoadErrorMessage("unauthorized");
  const dbError = studentTaskLoadErrorMessage("db_error");
  const notConfigured = studentTaskLoadErrorMessage("not_configured");
  assert.equal(isEmptySubmissionsCopy(unauthorized), false);
  assert.equal(isEmptySubmissionsCopy(dbError), false);
  assert.equal(isEmptySubmissionsCopy(notConfigured), false);
  assert.match(unauthorized, /ログイン/);
  assert.match(dbError, /読み込めませんでした/);
  assert.equal(
    isEmptySubmissionsCopy("現在、表示できる提出課題はありません。"),
    true,
  );
});

console.log(`\n${passed} passed`);
