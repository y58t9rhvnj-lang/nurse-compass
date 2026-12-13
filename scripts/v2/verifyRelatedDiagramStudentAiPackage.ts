/**
 * One-shot check: a demo student submission becomes a blind evaluation package,
 * and a qualitative result that cites that submission can be imported.
 * Run: ./node_modules/.bin/jiti scripts/v2/verifyRelatedDiagramStudentAiPackage.ts
 */
import assert from "node:assert/strict";
import { resolveDevFixtureReadonlyScene } from "../../lib/v2/relatedDiagram/resolveReadonlyScene";
import {
  EVAL_DEMO_MILESTONE_ID,
  EVAL_DEMO_STUDENT_A_ID,
} from "../../lib/v2/relatedDiagram/evalDemo/evalDemoIds";
import {
  createRelatedDiagramEvalDemoStore,
  EVAL_DEMO_STUDENT_A_ACTOR,
  EVAL_DEMO_TEACHER_ACTOR,
} from "../../lib/v2/relatedDiagram/evalDemo/evalDemoStore";
import {
  blindPackageContainsAnswerKey,
  buildBlindRelatedDiagramAiPackage,
} from "../../lib/v2/relatedDiagram/ai/relatedDiagramAiBlindPackage";
import { buildRelatedDiagramAiCitationIndex } from "../../lib/v2/relatedDiagram/ai/relatedDiagramAiCitation";
import { validateRelatedDiagramAiResult } from "../../lib/v2/relatedDiagram/ai/relatedDiagramAiResultValidate";

const store = createRelatedDiagramEvalDemoStore();
const scene = resolveDevFixtureReadonlyScene({ includeStyleDemo: false });
const inserted = await store.insert({
  user_id: EVAL_DEMO_STUDENT_A_ID,
  organization_id: "demo-org",
  academic_year: 2026,
  case_id: "SP-001",
  semantic_graph: structuredClone(scene.graph),
  route_scene: { schema: "rd.routeScene.v1", routes: [] },
});
assert.equal(Boolean(inserted.row), true);

const submitted = store.submit(EVAL_DEMO_STUDENT_A_ACTOR, {
  assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
  expectedRelatedDiagramVersion: 1,
  expectedForm3Version: 1,
  clientRequestId: "verify-student-a",
});
assert.equal(submitted.ok, true);
if (!submitted.ok) throw new Error("submit failed");

const detail = store.teacherDetail(EVAL_DEMO_TEACHER_ACTOR, {
  milestoneId: EVAL_DEMO_MILESTONE_ID,
  studentId: EVAL_DEMO_STUDENT_A_ID,
});
assert.equal(detail.ok, true);
if (!detail.ok || !detail.viewingSnapshot || !detail.viewingSubmissionId) {
  throw new Error("teacher cannot see the submission");
}

const built = buildBlindRelatedDiagramAiPackage({
  identity: {
    evaluationRequestId: "11111111-1111-4111-8111-0000000000aa",
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    relatedDiagramSubmissionId: detail.viewingSubmissionId,
    submissionNumber: 1,
    caseId: "student-a-submission",
    patientId: null,
    channel: "verification",
    isVerificationAccount: true,
    generatedAt: "2026-12-13T00:00:00.000Z",
    generatedByRole: "teacher",
  },
  diagramSnapshot: detail.viewingSnapshot.diagram,
  form3Snapshot: detail.viewingSnapshot.form3,
  knowledgeSnapshot: detail.viewingSnapshot.knowledge,
  sourceVersions: detail.history[0]?.sourceVersions ?? null,
});
assert.equal(built.ok, true);
if (!built.ok) throw new Error(built.message);
assert.equal(blindPackageContainsAnswerKey(built.package), null);
const cards = (
  built.package.student_submission.graph as { cards: Array<{ id: string }> }
).cards;
assert.ok(cards.length > 0);
const cardId = cards[0].id;

const index = buildRelatedDiagramAiCitationIndex({
  diagramSnapshot: detail.viewingSnapshot.diagram,
  form3Snapshot: detail.viewingSnapshot.form3,
  knowledgeSnapshot: detail.viewingSnapshot.knowledge,
});
const validated = validateRelatedDiagramAiResult({
  source: {
    metadata: {
      ...built.package.metadata,
    },
    level: 2,
    level_rationale: "提出図の一部は追える。",
    confidence: "MEDIUM",
    review_status: "REVIEW",
    teacher_summary: "教員が確認する。確定しない。",
    dimension_findings: [
      ["form3_visualization", "partial"],
      ["cross_pattern_integration", "weak"],
      ["understanding_update", "not_observed"],
      ["nursing_focus", "not_applicable"],
    ].map(([key, status]) => ({
      key,
      status,
      reason: "提出資料に基づく確認用の文。",
      card_ids: [cardId],
      connection_ids: [],
      form3_refs: [],
    })),
    review_points: [],
    staging_hint: { auto_apply_forbidden: true },
    uncertainty: { invented_patient_facts: false, notes: "" },
  },
  actorOrganizationId: "demo-local",
  request: {
    id: "11111111-1111-4111-8111-0000000000aa",
    organizationId: "demo-local",
    relatedDiagramSubmissionId: detail.viewingSubmissionId,
    assessmentCycleId: "demo-cycle",
    assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
    studentUserId: EVAL_DEMO_STUDENT_A_ID,
    submissionNumber: 1,
    evaluationRequestId: "11111111-1111-4111-8111-0000000000aa",
    packageSchemaVersion: 1,
    resultSchemaVersion: 1,
    compassPolicyVersion: "rd.2026.1",
    rubricVersion: "rd-1",
    goldStandardVersion: null,
    caseVersion: null,
    exportSchemaVersion: 1,
    status: "generated",
    expiresAt: "2099-01-01T00:00:00.000Z",
    isVerificationAccount: true,
    evaluationChannel: "verification",
  },
  requestLookup: "found",
  citationIndex: index,
});
assert.equal(validated.errors.map((e) => e.message).join("\n"), "");
assert.equal(validated.normalized?.dimensionFindings[0]?.cardIds[0], cardId);
console.log(`ok - student A submission exported ${cards.length} cards and imported card ${cardId}`);
