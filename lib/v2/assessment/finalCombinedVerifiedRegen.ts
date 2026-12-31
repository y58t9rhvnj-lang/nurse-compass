/**
 * Verified local regeneration of a combined evaluation pack.
 * Reuses an existing export ID and anonymous IDs.
 * Does not write production records and does not disable the normal reuse refusal.
 */

import {
  FINAL_COMBINED_AI_MATERIAL_VERSION,
  FINAL_COMBINED_AI_PROMPT_VERSION,
} from "@/lib/v2/assessment/finalCombinedAiPrompt";
import {
  buildFinalCombinedAiDocument,
  combinedMaterialFingerprint,
  type CombinedEvaluationMaterial,
} from "@/lib/v2/assessment/finalCombinedEvaluation";

export type CombinedExportManifestRow = {
  anonymousEvalId: string;
  submissionId: string | null;
  materialId: string | null;
};

export type CombinedPackedTarget = CombinedEvaluationMaterial & {
  submissionId: string | null;
  materialId: string | null;
};

export type CombinedRegenIssue = { code: string; message: string };

export const NORMAL_REUSE_REFUSAL =
  "評価資料に各項目の考察を含めるため、既存の書き出し記録と旧評価結果を区別できません。新しい書き出し記録が必要です。";

function targetKey(row: { submissionId: string | null; materialId: string | null }): string | null {
  if (row.submissionId) return `submission:${row.submissionId}`;
  if (row.materialId) return `material:${row.materialId}`;
  return null;
}

export function assignAnonymousIdsFromManifest(
  packed: CombinedPackedTarget[],
  manifest: CombinedExportManifestRow[],
): { ok: true; materials: CombinedEvaluationMaterial[] } | { ok: false; issues: CombinedRegenIssue[] } {
  const issues: CombinedRegenIssue[] = [];
  if (manifest.length !== packed.length) {
    issues.push({ code: "count", message: "対応表の件数と現在の資料件数が一致しません。" });
  }
  const byTarget = new Map<string, CombinedExportManifestRow>();
  const seenIds = new Set<string>();
  for (const row of manifest) {
    const key = targetKey(row);
    if (!key || !/^eval_[a-f0-9]{8,}$/.test(row.anonymousEvalId)) {
      issues.push({ code: "manifest", message: "対応表の匿名IDまたは対象が不正です。" });
      continue;
    }
    if (seenIds.has(row.anonymousEvalId) || byTarget.has(key)) {
      issues.push({ code: "duplicate", message: "対応表に重複があります。" });
      continue;
    }
    seenIds.add(row.anonymousEvalId);
    byTarget.set(key, row);
  }
  const materials: CombinedEvaluationMaterial[] = [];
  for (const row of packed) {
    const key = targetKey(row);
    const mapped = key ? byTarget.get(key) : undefined;
    if (!mapped) {
      issues.push({ code: "unmapped", message: "現在の資料に対応する匿名IDがありません。" });
      continue;
    }
    materials.push({
      anonymousEvalId: mapped.anonymousEvalId,
      source: row.source,
      form2: row.form2,
      form3: row.form3,
      informationCards: row.informationCards,
      evidenceLinks: row.evidenceLinks,
      fieldReflections: row.fieldReflections,
      patientUnderstanding: row.patientUnderstanding,
      relatedDiagram: row.relatedDiagram,
      redact: row.redact,
      patientName: row.patientName,
    });
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, materials };
}

export function verifyCombinedPackCorrespondence(input: {
  exportId: string;
  expectedExportId: string;
  materials: CombinedEvaluationMaterial[];
  preservedAnonymousIds: string[];
  preservedFingerprint: string;
  mappingAnonymousIds: string[];
}): { ok: true; fingerprint: string } | { ok: false; issues: CombinedRegenIssue[] } {
  const issues: CombinedRegenIssue[] = [];
  if (input.exportId !== input.expectedExportId) {
    issues.push({ code: "export", message: "既存の書き出しIDと一致しません。" });
  }
  const fingerprint = combinedMaterialFingerprint(input.materials);
  if (fingerprint !== input.preservedFingerprint) {
    issues.push({ code: "fingerprint", message: "学生資料のfingerprintが保全資料と一致しません。" });
  }
  const currentIds = input.materials.map((material) => material.anonymousEvalId).slice().sort();
  const preservedIds = input.preservedAnonymousIds.slice().sort();
  const mappingIds = input.mappingAnonymousIds.slice().sort();
  if (currentIds.join(",") !== preservedIds.join(",") || currentIds.join(",") !== mappingIds.join(",")) {
    issues.push({ code: "anonymous_id", message: "匿名IDの対応が完全には一致しません。" });
  }
  if (new Set(currentIds).size !== currentIds.length) {
    issues.push({ code: "duplicate_id", message: "匿名IDが重複しています。" });
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, fingerprint };
}

export function buildVerifiedLocalRegeneration(input: {
  exportId: string;
  expectedExportId: string;
  packed: CombinedPackedTarget[];
  manifest: CombinedExportManifestRow[];
  preservedAnonymousIds: string[];
  preservedFingerprint: string;
}): {
  ok: true;
  document: ReturnType<typeof buildFinalCombinedAiDocument> & { exportId: string };
  verification: {
    exportId: string;
    promptVersion: string;
    materialVersion: string;
    previousPromptVersion: string;
    materialFingerprint: string;
    studentCount: number;
    citationCatalogPresent: boolean;
    productionWrite: false;
    reuseRefusalDisabled: false;
  };
} | { ok: false; issues: CombinedRegenIssue[] } {
  const assigned = assignAnonymousIdsFromManifest(input.packed, input.manifest);
  if (!assigned.ok) return assigned;
  const correspondence = verifyCombinedPackCorrespondence({
    exportId: input.exportId,
    expectedExportId: input.expectedExportId,
    materials: assigned.materials,
    preservedAnonymousIds: input.preservedAnonymousIds,
    preservedFingerprint: input.preservedFingerprint,
    mappingAnonymousIds: input.manifest.map((row) => row.anonymousEvalId),
  });
  if (!correspondence.ok) return correspondence;
  const document = {
    exportId: input.exportId,
    ...buildFinalCombinedAiDocument(assigned.materials),
  };
  const citationCatalogPresent = document.students.every((student) => Array.isArray(student.citationCatalog));
  if (!citationCatalogPresent) {
    return { ok: false, issues: [{ code: "catalog", message: "citationCatalog が揃っていません。" }] };
  }
  if (document.promptVersion !== FINAL_COMBINED_AI_PROMPT_VERSION) {
    return { ok: false, issues: [{ code: "prompt", message: "改善後のプロンプト版ではありません。" }] };
  }
  if (document.materialVersion !== FINAL_COMBINED_AI_MATERIAL_VERSION) {
    return { ok: false, issues: [{ code: "material", message: "資料版が一致しません。" }] };
  }
  return {
    ok: true,
    document,
    verification: {
      exportId: input.exportId,
      promptVersion: document.promptVersion,
      materialVersion: document.materialVersion,
      previousPromptVersion: "final-combined.2026.12.31.3",
      materialFingerprint: correspondence.fingerprint,
      studentCount: document.students.length,
      citationCatalogPresent,
      productionWrite: false,
      reuseRefusalDisabled: false,
    },
  };
}
