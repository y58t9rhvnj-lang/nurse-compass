/**
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/ai/relatedDiagramAiAdoptionPlan.test.ts
 */
import assert from "node:assert/strict";
import { emptyRelatedDiagramRubricScores } from "../relatedDiagramRubric";
import {
  emptyRelatedDiagramAiDraftView,
  planRelatedDiagramAiAdoption,
} from "./relatedDiagramAiAdoptionPlan";
import type { RelatedDiagramAiNormalizedResult } from "./relatedDiagramAiResultValidate";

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

function result(): RelatedDiagramAiNormalizedResult {
  return {
    metadata: {
      resultSchemaVersion: 1,
      evaluationKind: "related_diagram",
      evaluationRequestId: "r",
      assessmentMilestoneId: "m",
      relatedDiagramSubmissionId: "s",
      submissionNumber: 1,
      packageSchemaVersion: 1,
      compassPolicyVersion: "rd.2026.1",
      rubricVersion: "rd-1",
      goldStandardVersion: null,
      caseVersion: null,
      generatedAt: null,
      locale: "ja-JP",
    },
    items: [],
    scores: {
      rd1_form3_continuity: 3,
      rd2_relation_validity: 3,
      rd3_cross_pattern_integration: 4,
      rd4_nursing_problem_focus: 4,
      overall_level: 4,
    },
    diagnosticTotal: 14,
    overallLevel: 4,
    overallRationale: "独立",
    confidence: "HIGH",
    aiReviewStatus: "AUTO_CLEAR",
    dimensionFindings: [],
    reviewPoints: [],
    teacherSummary: "",
    studentFeedbackDraft: {
      overallComment: "AI全体",
      strengths: "AIよい点",
      nextSteps: "AI次",
      missingInformation: "AI不足",
    },
    teacherObservation: { summary: "観察", notes: "メモ" },
    uncertaintyNotes: "",
    inventedPatientFactsDeclared: false,
  };
}

test("unselected items are not adopted", () => {
  const planned = planRelatedDiagramAiAdoption({
    draft: emptyRelatedDiagramAiDraftView(),
    baseUpdatedAt: "",
    selectedKeys: [],
    confirmReplacements: [],
    result: result(),
  });
  assert.equal(planned.ok, false);
  if (!planned.ok) assert.equal(planned.kind, "empty_adoption");
});

test("empty draft fields can be filled without confirmation", () => {
  const planned = planRelatedDiagramAiAdoption({
    draft: emptyRelatedDiagramAiDraftView(),
    baseUpdatedAt: "",
    selectedKeys: ["rd1_form3_continuity", "overall_comment"],
    confirmReplacements: [],
    result: result(),
  });
  assert.equal(planned.ok, true);
  if (!planned.ok) throw new Error("expected ok");
  assert.equal(planned.nextScores.rd1_form3_continuity, 3);
  assert.equal(planned.nextComments.overallComment, "AI全体");
  assert.equal(planned.nextComments.privateNote, "");
  assert.ok(planned.changes.every((c) => c.mode === "fill_empty"));
});

test("replacing an existing value requires confirmation", () => {
  const draft = emptyRelatedDiagramAiDraftView();
  draft.rubricScores = { ...emptyRelatedDiagramRubricScores(), rd1_form3_continuity: 2 };
  const planned = planRelatedDiagramAiAdoption({
    draft,
    baseUpdatedAt: "",
    selectedKeys: ["rd1_form3_continuity"],
    confirmReplacements: [],
    result: result(),
  });
  assert.equal(planned.ok, false);
  if (!planned.ok) {
    assert.equal(planned.kind, "replace_confirmation_required");
    assert.equal(planned.pendingReplacements?.[0]?.current, 2);
    assert.equal(planned.pendingReplacements?.[0]?.proposed, 3);
  }
});

test("confirmed replace writes the AI value", () => {
  const draft = emptyRelatedDiagramAiDraftView();
  draft.rubricScores = { ...emptyRelatedDiagramRubricScores(), rd1_form3_continuity: 2 };
  const planned = planRelatedDiagramAiAdoption({
    draft,
    baseUpdatedAt: "",
    selectedKeys: ["rd1_form3_continuity"],
    confirmReplacements: ["rd1_form3_continuity"],
    result: result(),
  });
  assert.equal(planned.ok, true);
  if (!planned.ok) throw new Error("expected ok");
  assert.equal(planned.nextScores.rd1_form3_continuity, 3);
  assert.equal(planned.changes[0]?.mode, "replace");
});

test("completed review is rejected", () => {
  const draft = emptyRelatedDiagramAiDraftView();
  draft.status = "completed";
  draft.updatedAt = "t1";
  const planned = planRelatedDiagramAiAdoption({
    draft,
    baseUpdatedAt: "t1",
    selectedKeys: ["rd1_form3_continuity"],
    confirmReplacements: [],
    result: result(),
  });
  assert.equal(planned.ok, false);
  if (!planned.ok) assert.equal(planned.kind, "review_completed");
});

test("updated_at conflict is rejected", () => {
  const draft = emptyRelatedDiagramAiDraftView();
  draft.updatedAt = "t1";
  const planned = planRelatedDiagramAiAdoption({
    draft,
    baseUpdatedAt: "t0",
    selectedKeys: ["rd1_form3_continuity"],
    confirmReplacements: [],
    result: result(),
  });
  assert.equal(planned.ok, false);
  if (!planned.ok) assert.equal(planned.kind, "conflict");
});

test("teacher_observation is never copied to private_note", () => {
  const draft = emptyRelatedDiagramAiDraftView();
  draft.privateNote = "教員メモ";
  const planned = planRelatedDiagramAiAdoption({
    draft,
    baseUpdatedAt: "",
    selectedKeys: ["overall_comment"],
    confirmReplacements: [],
    result: result(),
  });
  assert.equal(planned.ok, true);
  if (!planned.ok) throw new Error("expected ok");
  assert.equal(planned.nextComments.privateNote, "教員メモ");
});

test("overall 4 is rejected unless RD-3 and RD-4 are both >= 3 after merge", () => {
  const draft = emptyRelatedDiagramAiDraftView();
  const ai = result();
  ai.scores.rd3_cross_pattern_integration = 2;
  ai.overallLevel = 4;
  const planned = planRelatedDiagramAiAdoption({
    draft,
    baseUpdatedAt: "",
    selectedKeys: ["overall_level", "rd3_cross_pattern_integration"],
    confirmReplacements: [],
    result: ai,
  });
  assert.equal(planned.ok, false);
  if (!planned.ok) assert.equal(planned.kind, "overall_level_gate");
});

console.log(`\n${passed} passed`);
