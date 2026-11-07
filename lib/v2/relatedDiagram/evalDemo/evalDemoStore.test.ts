import assert from "node:assert/strict";
import { resolveDevFixtureReadonlyScene } from "../resolveReadonlyScene";
import {
  EVAL_DEMO_MILESTONE_ID,
  EVAL_DEMO_STUDENT_A_ID,
  EVAL_DEMO_STUDENT_B_ID,
} from "./evalDemoIds";
import {
  createRelatedDiagramEvalDemoStore,
  EVAL_DEMO_OTHER_TEACHER_ACTOR,
  EVAL_DEMO_STUDENT_A_ACTOR,
  EVAL_DEMO_STUDENT_B_ACTOR,
  EVAL_DEMO_TEACHER_ACTOR,
} from "./evalDemoStore";

let passed = 0;
async function test(name: string, fn: () => Promise<void> | void) {
  try {
    await fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (e) {
    console.error(`FAIL - ${name}`);
    throw e;
  }
}

const scene = resolveDevFixtureReadonlyScene({ includeStyleDemo: false });

async function seedSavedDraft(
  store: ReturnType<typeof createRelatedDiagramEvalDemoStore>,
  studentId: string,
) {
  const inserted = await store.insert({
    user_id: studentId,
    organization_id: "demo-org",
    academic_year: 2026,
    case_id: "SP-001",
    semantic_graph: structuredClone(scene.graph),
    route_scene: { schema: "rd.routeScene.v1", routes: [] },
  });
  assert.equal(Boolean(inserted.row), true);
  return inserted.row!;
}

const scores = {
  rd1_form3_continuity: 3,
  rd2_relation_validity: 3,
  rd3_cross_pattern_integration: 3,
  rd4_nursing_problem_focus: 3,
  overall_level: 3,
};

async function main() {
await test("submit → complete → return is student-visible; unpublished is not", async () => {
  const store = createRelatedDiagramEvalDemoStore();
  await seedSavedDraft(store, EVAL_DEMO_STUDENT_A_ID);
  const submitted = store.submit(EVAL_DEMO_STUDENT_A_ACTOR, {
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    expectedRelatedDiagramVersion: 1,
    expectedForm3Version: 1,
    clientRequestId: "req-1",
  });
  assert.equal(submitted.ok, true);
  if (!submitted.ok) return;
  const hidden = store.listStudentReturned(EVAL_DEMO_STUDENT_A_ACTOR);
  assert.equal(hidden.ok && hidden.count, 0);

  const draft = store.saveReviewDraft(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    submissionId: submitted.data.submissionId,
    rubricScores: scores,
    overallComment: "公開前コメント",
    privateNote: "内部メモは学生に出さない",
  });
  assert.equal(draft.ok, true);
  if (!draft.ok) return;
  const completed = store.completeReview(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    submissionId: submitted.data.submissionId,
    reviewId: draft.review.id,
    baseUpdatedAt: draft.review.updatedAt,
    rubricScores: scores,
    overallComment: "公開前コメント",
    privateNote: "内部メモは学生に出さない",
  });
  assert.equal(completed.ok, true);
  if (!completed.ok) return;
  const unpublished = store.listStudentReturned(EVAL_DEMO_STUDENT_A_ACTOR);
  assert.equal(unpublished.ok, true);
  if (!unpublished.ok) return;
  assert.equal(unpublished.count, 0);

  const returned = store.returnReview(EVAL_DEMO_TEACHER_ACTOR, {
    reviewId: completed.review.id,
    submissionId: submitted.data.submissionId,
    baseUpdatedAt: completed.review.updatedAt,
  });
  assert.equal(returned.ok, true);
  if (!returned.ok) return;
  const visible = store.listStudentReturned(EVAL_DEMO_STUDENT_A_ACTOR);
  assert.equal(visible.ok && visible.count, 1);
  if (!visible.ok) return;
  const detail = store.studentReturnedDetail(EVAL_DEMO_STUDENT_A_ACTOR, visible.items[0]!.reviewId);
  assert.equal(detail.ok, true);
  if (!detail.ok) return;
  assert.equal("privateNote" in detail.review, false);
  assert.equal(detail.review.overallComment, "公開前コメント");
});

await test("snapshot stays frozen after later draft edits", async () => {
  const store = createRelatedDiagramEvalDemoStore();
  const row = await seedSavedDraft(store, EVAL_DEMO_STUDENT_A_ID);
  const original = row.semantic_graph.cards[0]?.text ?? "";
  const submitted = store.submit(EVAL_DEMO_STUDENT_A_ACTOR, {
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    expectedRelatedDiagramVersion: 1,
    expectedForm3Version: 1,
  });
  assert.equal(submitted.ok, true);
  if (!submitted.ok) return;
  store.mutateDraftFirstCardText(EVAL_DEMO_STUDENT_A_ID, "提出後に書き換えた本文");
  assert.equal(
    store.diagramSnapshotGraphText(submitted.data.submissionId),
    original,
  );
});

await test("resubmit keeps old review on the old submission number", async () => {
  const store = createRelatedDiagramEvalDemoStore();
  await seedSavedDraft(store, EVAL_DEMO_STUDENT_A_ID);
  const first = store.submit(EVAL_DEMO_STUDENT_A_ACTOR, {
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    expectedRelatedDiagramVersion: 1,
    expectedForm3Version: 1,
    clientRequestId: "a",
  });
  assert.equal(first.ok, true);
  if (!first.ok) return;
  const draft = store.saveReviewDraft(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    submissionId: first.data.submissionId,
    rubricScores: scores,
  });
  assert.equal(draft.ok, true);
  if (!draft.ok) return;
  const completed = store.completeReview(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    submissionId: first.data.submissionId,
    reviewId: draft.review.id,
    baseUpdatedAt: draft.review.updatedAt,
    rubricScores: scores,
  });
  assert.equal(completed.ok, true);
  if (!completed.ok) return;
  store.returnReview(EVAL_DEMO_TEACHER_ACTOR, {
    reviewId: completed.review.id,
    submissionId: first.data.submissionId,
    baseUpdatedAt: completed.review.updatedAt,
  });
  const updated = await store.update({
    userId: EVAL_DEMO_STUDENT_A_ID,
    caseId: "SP-001",
    expectedVersion: 1,
    semanticGraph: structuredClone(scene.graph),
    routeScene: { schema: "rd.routeScene.v1", routes: [] },
  });
  assert.equal(Boolean(updated.row), true);
  const second = store.submit(EVAL_DEMO_STUDENT_A_ACTOR, {
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    expectedRelatedDiagramVersion: 2,
    expectedForm3Version: 1,
    clientRequestId: "b",
  });
  assert.equal(second.ok, true);
  if (!second.ok) return;
  assert.equal(second.data.submissionNumber, 2);
  const listed = store.listStudentReturned(EVAL_DEMO_STUDENT_A_ACTOR);
  assert.equal(listed.ok && listed.count, 1);
  if (!listed.ok) return;
  assert.equal(listed.items[0]?.submissionNumber, 1);
  assert.equal(listed.items[0]?.isLatestSubmission, false);
  const detail = store.teacherDetail(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    viewingSubmissionId: first.data.submissionId,
  });
  assert.equal(detail.ok, true);
  if (!detail.ok) return;
  assert.equal(detail.review?.relatedDiagramSubmissionId, first.data.submissionId);
  assert.equal(detail.isViewingCandidate, false);
});

await test("other student and other-org teacher are denied", async () => {
  const store = createRelatedDiagramEvalDemoStore();
  await seedSavedDraft(store, EVAL_DEMO_STUDENT_A_ID);
  const submitted = store.submit(EVAL_DEMO_STUDENT_A_ACTOR, {
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    expectedRelatedDiagramVersion: 1,
    expectedForm3Version: 1,
  });
  assert.equal(submitted.ok, true);
  if (!submitted.ok) return;
  const draft = store.saveReviewDraft(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    submissionId: submitted.data.submissionId,
    rubricScores: scores,
  });
  assert.equal(draft.ok, true);
  if (!draft.ok) return;
  const completed = store.completeReview(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    submissionId: submitted.data.submissionId,
    reviewId: draft.review.id,
    baseUpdatedAt: draft.review.updatedAt,
    rubricScores: scores,
  });
  assert.equal(completed.ok, true);
  if (!completed.ok) return;
  store.returnReview(EVAL_DEMO_TEACHER_ACTOR, {
    reviewId: completed.review.id,
    submissionId: submitted.data.submissionId,
    baseUpdatedAt: completed.review.updatedAt,
  });
  const otherStudent = store.listStudentReturned(EVAL_DEMO_STUDENT_B_ACTOR);
  assert.equal(otherStudent.ok && otherStudent.count, 0);
  const otherTeacher = store.teacherDetail(EVAL_DEMO_OTHER_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
  });
  assert.equal(otherTeacher.ok, false);
  const bSubmitA = store.submit(EVAL_DEMO_STUDENT_B_ACTOR, {
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    expectedRelatedDiagramVersion: 1,
    expectedForm3Version: 1,
  });
  assert.equal(bSubmitA.ok, false);
});

await test("clientRequestId replay does not create a second submission", async () => {
  const store = createRelatedDiagramEvalDemoStore();
  await seedSavedDraft(store, EVAL_DEMO_STUDENT_A_ID);
  const first = store.submit(EVAL_DEMO_STUDENT_A_ACTOR, {
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    expectedRelatedDiagramVersion: 1,
    expectedForm3Version: 1,
    clientRequestId: "same",
  });
  const second = store.submit(EVAL_DEMO_STUDENT_A_ACTOR, {
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    expectedRelatedDiagramVersion: 1,
    expectedForm3Version: 1,
    clientRequestId: "same",
  });
  assert.equal(first.ok && second.ok, true);
  if (!first.ok || !second.ok) return;
  assert.equal(second.data.idempotent, true);
  assert.equal(second.data.submissionId, first.data.submissionId);
  assert.equal(second.data.submissionNumber, 1);
});

await test("warnings are collected and do not block submit", async () => {
  const store = createRelatedDiagramEvalDemoStore();
  const graph = structuredClone(scene.graph);
  graph.cards.push({
    ...graph.cards[0]!,
    id: "warn-out",
    text: "",
    layout: { x: 9000, y: 9000, width: 160, height: 80, zIndex: 1 },
  });
  await store.insert({
    user_id: EVAL_DEMO_STUDENT_A_ID,
    organization_id: "demo-org",
    academic_year: 2026,
    case_id: "SP-001",
    semantic_graph: graph,
    route_scene: { schema: "rd.routeScene.v1", routes: [] },
  });
  const preview = store.preview(EVAL_DEMO_STUDENT_A_ACTOR, EVAL_DEMO_MILESTONE_ID);
  assert.equal(preview.ok, true);
  if (!preview.ok) return;
  assert.ok(preview.data.warnings.some((w) => w.code === "card_outside_a3"));
  const submitted = store.submit(EVAL_DEMO_STUDENT_A_ACTOR, {
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    expectedRelatedDiagramVersion: 1,
    expectedForm3Version: 1,
  });
  assert.equal(submitted.ok, true);
});

await test("late submit stays pending and is not a candidate until approved", async () => {
  const store = createRelatedDiagramEvalDemoStore();
  await seedSavedDraft(store, EVAL_DEMO_STUDENT_A_ID);
  store.setNowIso("2026-11-22T00:00:00.000Z");
  const submitted = store.submit(EVAL_DEMO_STUDENT_A_ACTOR, {
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    expectedRelatedDiagramVersion: 1,
    expectedForm3Version: 1,
  });
  assert.equal(submitted.ok, true);
  if (!submitted.ok) return;
  assert.equal(submitted.data.timingStatus, "late");
  assert.equal(submitted.data.lateReviewStatus, "pending");
  const before = store.teacherDetail(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
  });
  assert.equal(before.ok, true);
  if (!before.ok) return;
  assert.equal(before.candidateSubmissionId, null);
  const draft = store.saveReviewDraft(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    submissionId: submitted.data.submissionId,
    rubricScores: scores,
  });
  assert.equal(draft.ok, true);
  if (!draft.ok) return;
  const blocked = store.completeReview(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    submissionId: submitted.data.submissionId,
    reviewId: draft.review.id,
    baseUpdatedAt: draft.review.updatedAt,
    rubricScores: scores,
  });
  assert.equal(blocked.ok, false);
  const approved = store.reviewLate(EVAL_DEMO_TEACHER_ACTOR, {
    submissionId: submitted.data.submissionId,
    decision: "approved",
  });
  assert.equal(approved.ok, true);
  const after = store.teacherDetail(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
  });
  assert.equal(after.ok, true);
  if (!after.ok) return;
  assert.equal(after.candidateSubmissionId, submitted.data.submissionId);
  const completed = store.completeReview(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    submissionId: submitted.data.submissionId,
    reviewId: draft.review.id,
    baseUpdatedAt: draft.review.updatedAt,
    rubricScores: scores,
  });
  assert.equal(completed.ok, true);
});

await test("revoke hides the review from the student again", async () => {
  const store = createRelatedDiagramEvalDemoStore();
  await seedSavedDraft(store, EVAL_DEMO_STUDENT_A_ID);
  const submitted = store.submit(EVAL_DEMO_STUDENT_A_ACTOR, {
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    expectedRelatedDiagramVersion: 1,
    expectedForm3Version: 1,
  });
  assert.equal(submitted.ok, true);
  if (!submitted.ok) return;
  const draft = store.saveReviewDraft(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    submissionId: submitted.data.submissionId,
    rubricScores: scores,
  });
  assert.equal(draft.ok, true);
  if (!draft.ok) return;
  const completed = store.completeReview(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: EVAL_DEMO_STUDENT_A_ID,
    submissionId: submitted.data.submissionId,
    reviewId: draft.review.id,
    baseUpdatedAt: draft.review.updatedAt,
    rubricScores: scores,
  });
  assert.equal(completed.ok, true);
  if (!completed.ok) return;
  const published = store.returnReview(EVAL_DEMO_TEACHER_ACTOR, {
    reviewId: completed.review.id,
    submissionId: submitted.data.submissionId,
    baseUpdatedAt: completed.review.updatedAt,
  });
  assert.equal(published.ok, true);
  if (!published.ok) return;
  store.revokeReview(EVAL_DEMO_TEACHER_ACTOR, {
    reviewId: published.review.id,
    submissionId: submitted.data.submissionId,
    baseUpdatedAt: published.review.updatedAt,
    reason: "デモ取消",
  });
  const listed = store.listStudentReturned(EVAL_DEMO_STUDENT_A_ACTOR);
  assert.equal(listed.ok && listed.count, 0);
});

console.log(`\n${passed} passed`);
}

void main();
