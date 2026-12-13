/**
 * Evaluation package for an external model.
 * Contains the submission snapshot and the judgment prompt.
 * Does not contain expected levels, trace labels, or teacher 1–5 descriptors.
 */

import { buildRelatedDiagramAiMaterials } from "./relatedDiagramAiMaterials";
import {
  buildRelatedDiagramAiPackage,
  type RelatedDiagramAiPackage,
  type RelatedDiagramAiPackageIdentity,
} from "./relatedDiagramAiPackage";
import { relatedDiagramAiCaseMaterials } from "./relatedDiagramAiCaseMaterials";
import { RELATED_DIAGRAM_AI_JUDGMENT_CASES } from "./relatedDiagramAiJudgmentCases";

const ANSWER_KEYS = [
  "expected",
  "expectationReason",
  "updatesUnderstanding",
  "contradictsUnderstanding",
  "patientSpecific",
  "dataIntact",
  "crossPattern",
  "diagnostic_score_descriptors",
  "overall_level_descriptors",
  "diagnostic_total",
  "overall_level_gate",
  "teacher_diagnostic_scores",
];

export function buildBlindRelatedDiagramAiPackage(input: {
  identity: RelatedDiagramAiPackageIdentity;
  diagramSnapshot: unknown;
  form3Snapshot: unknown;
  knowledgeSnapshot: unknown;
  sourceVersions: unknown;
}):
  | { ok: true; package: RelatedDiagramAiPackage }
  | { ok: false; kind: string; message: string } {
  const materials = buildRelatedDiagramAiMaterials({
    diagramSnapshot: input.diagramSnapshot,
    form3Snapshot: input.form3Snapshot,
    knowledgeSnapshot: input.knowledgeSnapshot,
    sourceVersions: input.sourceVersions,
  });
  if (!materials.ok) return materials;
  const pkg = buildRelatedDiagramAiPackage({
    identity: input.identity,
    materials: materials.materials,
    gold: {
      available: false,
      version: null,
      caseVersion: null,
      document: null,
    },
  });
  return { ok: true, package: externalizeRelatedDiagramAiPackage(pkg) };
}

/** File handed to an external model. No gold document and no teacher 1–5 descriptors. */
export function externalizeRelatedDiagramAiPackage(
  pkg: RelatedDiagramAiPackage,
): RelatedDiagramAiPackage {
  const rubric = { ...pkg.rubric };
  for (const key of [
    "diagnostic_score_descriptors",
    "overall_level_descriptors",
    "diagnostic_total",
    "overall_level_gate",
    "teacher_diagnostic_scores",
    "criteria",
    "labels",
    "diagnostic_keys",
  ]) {
    delete rubric[key];
  }
  rubric.note = "教員の1〜5点の説明は、この評価入力に含めない。";
  return {
    ...pkg,
    metadata: {
      ...pkg.metadata,
      gold_standard_version: null,
      case_version: null,
    },
    rubric,
    gold_standard: {
      available: false,
      version: null,
      note: "模範解答も正解レベルも添付していない。",
    },
  };
}

export function relatedDiagramAiFixturePackage(caseId: string) {
  const materials = relatedDiagramAiCaseMaterials(caseId);
  const index = RELATED_DIAGRAM_AI_JUDGMENT_CASES.findIndex((item) => item.id === caseId);
  return buildBlindRelatedDiagramAiPackage({
    identity: {
      evaluationRequestId: materials.evaluationRequestId,
      assessmentMilestoneId: "55555555-5555-4555-8555-555555555555",
      relatedDiagramSubmissionId: materials.submissionId,
      submissionNumber: index + 1,
      caseId: materials.publicId,
      patientId: null,
      channel: "verification",
      isVerificationAccount: true,
      generatedAt: "2026-12-13T00:00:00.000Z",
      generatedByRole: "teacher",
    },
    diagramSnapshot: materials.diagramSnapshot,
    form3Snapshot: materials.form3Snapshot,
    knowledgeSnapshot: materials.knowledgeSnapshot,
    sourceVersions: materials.sourceVersions,
  });
}

export function relatedDiagramAiFixtureFiles(): Array<{ fileName: string; body: string }> {
  return RELATED_DIAGRAM_AI_JUDGMENT_CASES.map((item) => {
    const materials = relatedDiagramAiCaseMaterials(item.id);
    const built = relatedDiagramAiFixturePackage(item.id);
    if (!built.ok) throw new Error(built.message);
    return {
      fileName: `${materials.publicId}.json`,
      body: `${JSON.stringify(built.package, null, 2)}\n`,
    };
  });
}

export function blindPackageContainsAnswerKey(value: unknown): string | null {
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = blindPackageContainsAnswerKey(entry);
      if (found) return found;
    }
    return null;
  }
  if (!value || typeof value !== "object") return null;
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (ANSWER_KEYS.includes(key)) return key;
    const found = blindPackageContainsAnswerKey(entry);
    if (found) return found;
  }
  return null;
}
