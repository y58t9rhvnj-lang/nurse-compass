/**
 * Evaluation-input identity for combined AI results.
 * Student-material fingerprint stays separate.
 * Old results are rejected; they are never rewritten into the current version.
 */

import { createHash } from "crypto";
import {
  AI_EVAL_FORM2_COMPASS_POLICY_VERSION,
  AI_EVAL_FORM3_COMPASS_POLICY_VERSION,
  AI_EVAL_RUBRIC_VERSION,
} from "@/lib/v2/assessment/aiEvaluationVersions";
import {
  FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
  FINAL_COMBINED_AI_MATERIAL_VERSION,
  FINAL_COMBINED_AI_PROMPT_VERSION,
} from "@/lib/v2/assessment/finalCombinedAiPrompt";
import { FORM3_LECTURE_SOURCE_REVISION } from "@/lib/v2/assessment/form3LectureEvidence";
import {
  RELATED_DIAGRAM_AI_POLICY_VERSION,
  RELATED_DIAGRAM_AI_RUBRIC_VERSION,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVersions";

export type CombinedAiCriteriaVersions = {
  form2Policy: typeof AI_EVAL_FORM2_COMPASS_POLICY_VERSION;
  form3Policy: typeof AI_EVAL_FORM3_COMPASS_POLICY_VERSION;
  form3SourceRevision: typeof FORM3_LECTURE_SOURCE_REVISION;
  assessmentRubric: typeof AI_EVAL_RUBRIC_VERSION;
  relatedDiagramPolicy: typeof RELATED_DIAGRAM_AI_POLICY_VERSION;
  relatedDiagramRubric: typeof RELATED_DIAGRAM_AI_RUBRIC_VERSION;
};

export type CombinedAiImportIdentity = {
  exportId: string;
  promptVersion: string;
  materialVersion: string;
  caseReferenceVersion: string;
  materialFingerprint: string;
  evaluationInputFingerprint: string;
  criteriaVersions: CombinedAiCriteriaVersions;
};

export type CombinedAiIdentityIssue = { code: string; message: string };

export const FINAL_COMBINED_AI_CRITERIA_VERSIONS: CombinedAiCriteriaVersions = {
  form2Policy: AI_EVAL_FORM2_COMPASS_POLICY_VERSION,
  form3Policy: AI_EVAL_FORM3_COMPASS_POLICY_VERSION,
  form3SourceRevision: FORM3_LECTURE_SOURCE_REVISION,
  assessmentRubric: AI_EVAL_RUBRIC_VERSION,
  relatedDiagramPolicy: RELATED_DIAGRAM_AI_POLICY_VERSION,
  relatedDiagramRubric: RELATED_DIAGRAM_AI_RUBRIC_VERSION,
};

const REQUIRED_IDENTITY_KEYS = [
  "exportId",
  "promptVersion",
  "materialVersion",
  "caseReferenceVersion",
  "materialFingerprint",
  "evaluationInputFingerprint",
  "criteriaVersions",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function caseReferenceDigest(caseReference: unknown): string {
  return createHash("sha256").update(JSON.stringify(caseReference ?? null)).digest("hex");
}

export function combinedEvaluationInputFingerprint(input: {
  materialFingerprint: string;
  promptVersion: string;
  materialVersion: string;
  caseReferenceVersion: string;
  criteriaVersions: CombinedAiCriteriaVersions;
  caseReferenceDigest: string;
}): string {
  return createHash("sha256").update(JSON.stringify({
    materialFingerprint: input.materialFingerprint,
    promptVersion: input.promptVersion,
    materialVersion: input.materialVersion,
    caseReferenceVersion: input.caseReferenceVersion,
    criteriaVersions: input.criteriaVersions,
    caseReferenceDigest: input.caseReferenceDigest,
  })).digest("hex");
}

export function buildCombinedAiImportIdentity(input: {
  exportId: string;
  materialFingerprint: string;
  caseReference: unknown;
}): CombinedAiImportIdentity {
  const criteriaVersions = FINAL_COMBINED_AI_CRITERIA_VERSIONS;
  return {
    exportId: input.exportId,
    promptVersion: FINAL_COMBINED_AI_PROMPT_VERSION,
    materialVersion: FINAL_COMBINED_AI_MATERIAL_VERSION,
    caseReferenceVersion: FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
    materialFingerprint: input.materialFingerprint,
    evaluationInputFingerprint: combinedEvaluationInputFingerprint({
      materialFingerprint: input.materialFingerprint,
      promptVersion: FINAL_COMBINED_AI_PROMPT_VERSION,
      materialVersion: FINAL_COMBINED_AI_MATERIAL_VERSION,
      caseReferenceVersion: FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
      criteriaVersions,
      caseReferenceDigest: caseReferenceDigest(input.caseReference),
    }),
    criteriaVersions,
  };
}

function criteriaEqual(left: unknown, right: CombinedAiCriteriaVersions): boolean {
  if (!isRecord(left)) return false;
  return left.form2Policy === right.form2Policy
    && left.form3Policy === right.form3Policy
    && left.form3SourceRevision === right.form3SourceRevision
    && left.assessmentRubric === right.assessmentRubric
    && left.relatedDiagramPolicy === right.relatedDiagramPolicy
    && left.relatedDiagramRubric === right.relatedDiagramRubric;
}

export function readCombinedAiImportIdentity(input: unknown): CombinedAiImportIdentity | { ok: false; issues: CombinedAiIdentityIssue[] } {
  if (!isRecord(input)) {
    return { ok: false, issues: [{ code: "version_missing", message: "評価結果の版情報がありません。" }] };
  }
  const missing = REQUIRED_IDENTITY_KEYS.filter((key) => !(key in input) || input[key] == null || input[key] === "");
  if (missing.length > 0 || !isRecord(input.criteriaVersions)) {
    return { ok: false, issues: [{ code: "version_missing", message: "評価結果に必要な版情報がありません。" }] };
  }
  return {
    exportId: String(input.exportId),
    promptVersion: String(input.promptVersion),
    materialVersion: String(input.materialVersion),
    caseReferenceVersion: String(input.caseReferenceVersion),
    materialFingerprint: String(input.materialFingerprint),
    evaluationInputFingerprint: String(input.evaluationInputFingerprint),
    criteriaVersions: {
      form2Policy: String(input.criteriaVersions.form2Policy) as CombinedAiCriteriaVersions["form2Policy"],
      form3Policy: String(input.criteriaVersions.form3Policy) as CombinedAiCriteriaVersions["form3Policy"],
      form3SourceRevision: String(input.criteriaVersions.form3SourceRevision) as CombinedAiCriteriaVersions["form3SourceRevision"],
      assessmentRubric: String(input.criteriaVersions.assessmentRubric) as CombinedAiCriteriaVersions["assessmentRubric"],
      relatedDiagramPolicy: String(input.criteriaVersions.relatedDiagramPolicy) as CombinedAiCriteriaVersions["relatedDiagramPolicy"],
      relatedDiagramRubric: String(input.criteriaVersions.relatedDiagramRubric) as CombinedAiCriteriaVersions["relatedDiagramRubric"],
    },
  };
}

export function validateCombinedAiImportIdentity(
  input: unknown,
  expected: CombinedAiImportIdentity,
): { ok: true; identity: CombinedAiImportIdentity } | { ok: false; issues: CombinedAiIdentityIssue[] } {
  const read = readCombinedAiImportIdentity(input);
  if ("ok" in read) return read;
  const issues: CombinedAiIdentityIssue[] = [];
  if (read.exportId !== expected.exportId) {
    issues.push({ code: "export", message: "書き出しIDが一致しません。" });
  }
  if (read.promptVersion !== expected.promptVersion) {
    issues.push({ code: "prompt_version", message: "プロンプト版が現行の評価条件と一致しません。" });
  }
  if (read.materialVersion !== expected.materialVersion) {
    issues.push({ code: "material_version", message: "資料版が現行の評価条件と一致しません。" });
  }
  if (read.caseReferenceVersion !== expected.caseReferenceVersion) {
    issues.push({ code: "case_reference_version", message: "患者事例の参照版が現行の評価条件と一致しません。" });
  }
  if (!criteriaEqual(read.criteriaVersions, expected.criteriaVersions)) {
    issues.push({ code: "criteria_version", message: "評価基準の版が現行の評価条件と一致しません。" });
  }
  if (read.materialFingerprint !== expected.materialFingerprint) {
    issues.push({ code: "material_fingerprint", message: "学生資料のfingerprintが書き出し時と一致しません。" });
  }
  if (read.evaluationInputFingerprint !== expected.evaluationInputFingerprint) {
    issues.push({ code: "evaluation_input_fingerprint", message: "評価入力のfingerprintが書き出し時と一致しません。" });
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, identity: read };
}

export function validateCombinedAiImportParts(
  parts: unknown[],
  expected: CombinedAiImportIdentity,
): { ok: true } | { ok: false; issues: CombinedAiIdentityIssue[] } {
  if (parts.length === 0) {
    return { ok: false, issues: [{ code: "version_missing", message: "評価結果に必要な版情報がありません。" }] };
  }
  const identities: CombinedAiImportIdentity[] = [];
  for (const part of parts) {
    const checked = validateCombinedAiImportIdentity(part, expected);
    if (!checked.ok) return checked;
    identities.push(checked.identity);
  }
  const first = identities[0];
  const mixed = identities.some((identity) =>
    identity.exportId !== first.exportId
    || identity.promptVersion !== first.promptVersion
    || identity.materialVersion !== first.materialVersion
    || identity.caseReferenceVersion !== first.caseReferenceVersion
    || identity.materialFingerprint !== first.materialFingerprint
    || identity.evaluationInputFingerprint !== first.evaluationInputFingerprint
    || !criteriaEqual(identity.criteriaVersions, first.criteriaVersions),
  );
  if (mixed) {
    return { ok: false, issues: [{ code: "version_mix", message: "分割ファイル間で評価条件の版が混在しています。" }] };
  }
  return { ok: true };
}
