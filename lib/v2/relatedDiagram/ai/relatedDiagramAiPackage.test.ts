/**
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/ai/relatedDiagramAiPackage.test.ts
 */
import assert from "node:assert/strict";
import { createEmptySemanticGraph, upsertCard } from "../semanticGraph";
import { buildRelatedDiagramAiMaterials } from "./relatedDiagramAiMaterials";
import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS,
  RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS,
} from "../relatedDiagramRubric";
import {
  buildRelatedDiagramAiPackage,
  resolveRelatedDiagramAiGoldRef,
} from "./relatedDiagramAiPackage";
import { relatedDiagramAiRubricBlock } from "./relatedDiagramAiInstructions";

function goldDoc() {
  return {
    schemaVersion: 1 as const,
    patientId: "A",
    caseId: "SP-001",
    title: "Aさん Gold Standard",
    purpose: "教材",
    initialUnderstanding: "様式用の初期理解。評価入力から除外する。",
    integratedUnderstanding: "様式用の統合理解。評価入力から除外する。",
    remainingUnknowns: ["地域生活の具体像"],
    assessmentCriteria: ["事実と解釈を区別できている"],
    criticalThinkingPoints: [
      {
        id: "CTP-01",
        title: "活動性",
        studentAssumption: "仮定",
        facts: ["SST参加は定着している。"],
        gordonLenses: ["activity_exercise"],
        meaning: ["様式用の意味づけ。評価入力から除外する。"],
        missing: ["前夜の睡眠"],
        update: "更新",
        nextQuestion: "次の問い",
        evidenceInformationIds: ["info-1"],
      },
    ],
  };
}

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

function snapshot() {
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
  return {
    diagramSnapshot: { graph: k.graph, routeScene: { kind: "route" } },
    form3Snapshot: null,
    knowledgeSnapshot: {
      schema: "rd.knowledgeSnapshot.v1",
      usedCardIds: ["card-k1"],
      cards: [{ id: "card-k1" }],
      connections: [],
    },
    sourceVersions: { relatedDiagram: 2, form3: null, knowledgeVersion: "kv1" },
  };
}

test("package uses submission snapshot only and marks form3 missing", () => {
  const raw = snapshot();
  const materials = buildRelatedDiagramAiMaterials(raw);
  assert.equal(materials.ok, true);
  if (!materials.ok) throw new Error("materials");
  assert.equal(materials.materials.limitations.form3Missing, true);
  assert.equal(materials.materials.limitations.originDoesNotProveStudentAuthorship, true);
  assert.equal(materials.materials.limitations.initialKnowledgeDiffUnavailable, true);
  assert.equal(materials.materials.limitations.countsAndLayoutAreNotScoringEvidence, true);
  const pkg = buildRelatedDiagramAiPackage({
    identity: {
      evaluationRequestId: "77777777-7777-4777-8777-777777777777",
      assessmentMilestoneId: "m1",
      relatedDiagramSubmissionId: "s1",
      submissionNumber: 1,
      caseId: "SP-001",
      patientId: "A",
      channel: "verification",
      isVerificationAccount: true,
      generatedAt: "2026-10-12T00:00:00.000Z",
      generatedByRole: "teacher",
    },
    materials: materials.materials,
    gold: resolveRelatedDiagramAiGoldRef({ patientId: "A", goldDocument: null }),
  });
  assert.equal(pkg.metadata.evaluation_kind, "related_diagram");
  assert.equal(pkg.metadata.gold_standard_version, null);
  assert.equal((pkg.gold_standard as { available?: boolean }).available, false);
  assert.equal(
    (pkg.student_submission.route_scene as { not_for_scoring?: boolean }).not_for_scoring,
    true,
  );
  assert.equal(pkg.student_submission.form3_missing, true);
  const notes = pkg.student_submission.limitation_notes as string[];
  assert.ok(notes.some((n) => n.includes("origin")));
  assert.ok(notes.some((n) => n.includes("初期")));
  assert.ok(!JSON.stringify(pkg).includes("current_head"));
});

test("package rubric includes approved 1-5 descriptors", () => {
  const block = relatedDiagramAiRubricBlock();
  const diagnostic = block.diagnostic_score_descriptors as typeof RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS;
  const overall = block.overall_level_descriptors as typeof RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS;
  for (const key of RELATED_DIAGRAM_DIAGNOSTIC_KEYS) {
    assert.deepEqual(diagnostic[key], RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS[key]);
  }
  assert.deepEqual(overall, RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS);
  assert.match(String(block.overall_level_gate), /RD-3/);
});

test("gold version is set only when the real Patient A document is present", () => {
  const without = resolveRelatedDiagramAiGoldRef({
    patientId: "A",
    goldDocument: null,
  });
  assert.equal(without.available, false);
  assert.equal(without.version, null);
  const fakeOther = resolveRelatedDiagramAiGoldRef({
    patientId: "Z",
    goldDocument: { schemaVersion: 1 } as never,
  });
  assert.equal(fakeOther.available, false);
  assert.equal(fakeOther.version, null);
});

test("gold package is case facts only and excludes model-answer fields", () => {
  const gold = resolveRelatedDiagramAiGoldRef({
    patientId: "A",
    goldDocument: goldDoc() as never,
  });
  const raw = snapshot();
  const materials = buildRelatedDiagramAiMaterials(raw);
  assert.equal(materials.ok, true);
  if (!materials.ok) throw new Error("materials");
  const pkg = buildRelatedDiagramAiPackage({
    identity: {
      evaluationRequestId: "77777777-7777-4777-8777-777777777777",
      assessmentMilestoneId: "m1",
      relatedDiagramSubmissionId: "s1",
      submissionNumber: 1,
      caseId: "SP-001",
      patientId: "A",
      channel: "verification",
      isVerificationAccount: true,
      generatedAt: "2026-10-12T00:00:00.000Z",
      generatedByRole: "teacher",
    },
    materials: materials.materials,
    gold,
  });
  const g = pkg.gold_standard as Record<string, unknown>;
  assert.equal(g.available, true);
  assert.equal(g.kind, "patient_a_case_facts");
  assert.equal(g.use, "case_facts_only");
  assert.equal(g.not_a_related_diagram_answer_key, true);
  assert.equal("assessment_criteria" in g, false);
  assert.equal("initial_understanding" in g, false);
  assert.equal("integrated_understanding" in g, false);
  assert.equal("meaning" in g, false);
  const ctps = g.critical_thinking_points as Array<Record<string, unknown>>;
  assert.ok(Array.isArray(ctps) && ctps.length > 0);
  assert.ok(Array.isArray(ctps[0]?.facts));
  assert.equal("meaning" in (ctps[0] ?? {}), false);
  const instructions = JSON.stringify(pkg.evaluation_instructions);
  assert.ok(instructions.includes("加点しない"));
  assert.ok(instructions.includes("補完して加点しない"));
});

console.log(`\n${passed} passed`);
