/**
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/ai/relatedDiagramAiResultValidate.test.ts
 */
import assert from "node:assert/strict";
import { createEmptySemanticGraph, upsertCard } from "../semanticGraph";
import { buildRelatedDiagramAiCitationIndex } from "./relatedDiagramAiCitation";
import {
  validateRelatedDiagramAiResult,
  type RelatedDiagramAiRequestSnapshot,
} from "./relatedDiagramAiResultValidate";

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

const REQ: RelatedDiagramAiRequestSnapshot = {
  id: "11111111-1111-4111-8111-111111111111",
  organizationId: "22222222-2222-4222-8222-222222222222",
  relatedDiagramSubmissionId: "33333333-3333-4333-8333-333333333333",
  assessmentCycleId: "44444444-4444-4444-8444-444444444444",
  assessmentMilestoneId: "55555555-5555-4555-8555-555555555555",
  studentUserId: "66666666-6666-4666-8666-666666666666",
  submissionNumber: 1,
  evaluationRequestId: "77777777-7777-4777-8777-777777777777",
  packageSchemaVersion: 1,
  resultSchemaVersion: 1,
  compassPolicyVersion: "rd.2026.1",
  rubricVersion: "rd-1",
  goldStandardVersion: "patient-a/1",
  caseVersion: "patient-a/1",
  exportSchemaVersion: 1,
  status: "generated",
  expiresAt: new Date(Date.now() + 86400000).toISOString(),
  isVerificationAccount: true,
  evaluationChannel: "verification",
};

function graphSnapshot() {
  let g = createEmptySemanticGraph();
  const k = upsertCard(g, {
    id: "card-k1",
    cardType: "knowledge",
    text: "知識",
    state: null,
    origin: "knowledge_library",
  });
  assert.equal(k.ok, true);
  if (!k.ok) throw new Error("card");
  return { graph: k.graph, routeScene: null };
}

function citationIndex() {
  return buildRelatedDiagramAiCitationIndex({
    diagramSnapshot: graphSnapshot(),
    form3Snapshot: null,
    knowledgeSnapshot: { cards: [{ id: "card-k1" }], connections: [] },
  });
}

function validResult(overrides: Record<string, unknown> = {}) {
  return {
    metadata: {
      result_schema_version: 1,
      evaluation_kind: "related_diagram",
      evaluation_request_id: REQ.evaluationRequestId,
      assessment_milestone_id: REQ.assessmentMilestoneId,
      related_diagram_submission_id: REQ.relatedDiagramSubmissionId,
      submission_number: 1,
      package_schema_version: 1,
      compass_policy_version: "rd.2026.1",
      rubric_version: "rd-1",
      gold_standard_version: "patient-a/1",
      case_version: "patient-a/1",
    },
    level: 2,
    level_rationale: "様式3は図になっているが、パターンを越えていない。",
    confidence: "HIGH",
    review_status: "AUTO_CLEAR",
    teacher_summary: "段階判定は Level 2。確定や返却はしない。",
    dimension_findings: [
      {
        key: "form3_visualization",
        status: "partial",
        reason: "カードはあるが線が追えない。",
        card_ids: ["card-k1"],
        connection_ids: [],
        form3_refs: [],
      },
      {
        key: "cross_pattern_integration",
        status: "weak",
        reason: "パターンを越えていない。",
        card_ids: [],
        connection_ids: [],
        form3_refs: [],
      },
      {
        key: "understanding_update",
        status: "not_observed",
        reason: "更新は読めない。",
        card_ids: [],
        connection_ids: [],
        form3_refs: [],
      },
      {
        key: "nursing_focus",
        status: "not_applicable",
        reason: "看護問題がない。",
        card_ids: [],
        connection_ids: [],
        form3_refs: [],
      },
    ],
    review_points: [],
    student_feedback_draft: {
      overall_comment: "全体",
      strengths: "よい点",
      next_steps: "次",
      missing_information: "不足",
    },
    teacher_observation: { summary: "観察", notes: "" },
    uncertainty: { invented_patient_facts: false, notes: "自己申告" },
    staging_hint: { auto_apply_forbidden: true },
    ...overrides,
  };
}

function validate(result: unknown, request = REQ) {
  return validateRelatedDiagramAiResult({
    source: result,
    actorOrganizationId: REQ.organizationId,
    request,
    requestLookup: "found",
    citationIndex: citationIndex(),
  });
}

test("valid result is warning because invented_patient_facts false is unverified", () => {
  const v = validate(validResult());
  assert.equal(v.errors.length, 0);
  assert.equal(v.validationStatus, "warning");
  assert.equal(v.reviewStatus, "needs_review");
  assert.equal(v.normalized?.overallLevel, 2);
  assert.equal(v.normalized?.diagnosticTotal, 0);
  assert.equal(v.normalized?.scores.rd1_form3_continuity, undefined);
  assert.ok(
    v.warnings.some((w) => w.code === "invented_patient_facts_unverified"),
  );
});

test("missing dimension is rejected", () => {
  const result = validResult();
  (result.dimension_findings as unknown[]).pop();
  const v = validate(result);
  assert.ok(v.errors.some((e) => e.code === "missing_dimension_key"));
});

test("duplicate dimension is rejected", () => {
  const result = validResult();
  const items = result.dimension_findings as Array<Record<string, unknown>>;
  items[1] = { ...items[0] };
  const v = validate(result);
  assert.ok(v.errors.some((e) => e.code === "duplicate_dimension_key"));
});

test("per-axis scores are rejected", () => {
  const result = validResult();
  (result.dimension_findings as Array<Record<string, unknown>>)[0].score = 4;
  const v = validate(result);
  assert.ok(v.errors.some((e) => e.code === "diagnostic_scores_forbidden"));
});

test("wrong submission id is rejected", () => {
  const result = validResult();
  (result.metadata as Record<string, unknown>).related_diagram_submission_id =
    "99999999-9999-4999-8999-999999999999";
  const v = validate(result);
  assert.ok(v.errors.some((e) => e.code === "submission_mismatch"));
});

test("wrong request id is rejected", () => {
  const v = validateRelatedDiagramAiResult({
    source: validResult(),
    actorOrganizationId: REQ.organizationId,
    request: null,
    requestLookup: "missing",
    citationIndex: citationIndex(),
  });
  assert.ok(v.errors.some((e) => e.code === "request_not_found"));
});

test("version mismatch is rejected", () => {
  const result = validResult();
  (result.metadata as Record<string, unknown>).rubric_version = "3";
  const v = validate(result);
  assert.ok(v.errors.some((e) => e.code === "rubric_version_mismatch"));
});

test("citation id not in submission is rejected", () => {
  const result = validResult();
  (result.dimension_findings as Array<Record<string, unknown>>)[0].card_ids = [
    "ghost-card",
  ];
  const v = validate(result);
  assert.ok(v.errors.some((e) => e.code === "citation_not_in_submission"));
});

test("level 4 does not require teacher 1-5 gates", () => {
  const result = validResult({ level: 4, level_rationale: "焦点化まで説明できる。" });
  const v = validate(result);
  assert.equal(v.errors.some((e) => e.code === "overall_level_gate"), false);
  assert.equal(v.normalized?.overallLevel, 4);
});

test("diagnostic totals are rejected", () => {
  const result = validResult({
    diagnostic_total: { value: 99, max: 20 },
  });
  const v = validate(result);
  assert.ok(v.errors.some((e) => e.code === "diagnostic_scores_forbidden"));
});

test("a null level requires REQUIRED", () => {
  const result = validResult({ level: null, review_status: "AUTO_CLEAR" });
  const v = validate(result);
  assert.ok(v.errors.some((e) => e.code === "level_null_requires_review"));
});

test("private_note is rejected", () => {
  const v = validate(validResult({ private_note: "secret" }));
  assert.ok(v.errors.some((e) => e.code === "private_note_contaminated"));
});

test("invented_patient_facts true is rejected", () => {
  const v = validate(
    validResult({
      uncertainty: { invented_patient_facts: true },
    }),
  );
  assert.ok(v.errors.some((e) => e.code === "invented_patient_facts"));
});

test("form 7-key result is rejected", () => {
  const v = validate({
    metadata: {
      result_schema_version: 1,
      evaluation_kind: "form2",
      evaluation_request_id: REQ.evaluationRequestId,
    },
    item_evaluations: [],
    staging_hint: { auto_apply_forbidden: true },
  });
  assert.ok(v.errors.some((e) => e.code === "evaluation_kind_mismatch"));
});

test("used request is still valid for a later different result", () => {
  const v = validateRelatedDiagramAiResult({
    source: validResult(),
    actorOrganizationId: REQ.organizationId,
    request: { ...REQ, status: "used" },
    requestLookup: "found",
    citationIndex: citationIndex(),
  });
  assert.equal(
    v.errors.some((e) => e.code === "request_expired" || e.code === "request_used"),
    false,
  );
  assert.equal(v.reviewStatus, "needs_review");
});

test("org mismatch is rejected", () => {
  const v = validateRelatedDiagramAiResult({
    source: validResult(),
    actorOrganizationId: "00000000-0000-4000-8000-000000000000",
    request: REQ,
    requestLookup: "found",
    citationIndex: citationIndex(),
  });
  assert.ok(v.errors.some((e) => e.code === "organization_mismatch"));
});

console.log(`\n${passed} passed`);
