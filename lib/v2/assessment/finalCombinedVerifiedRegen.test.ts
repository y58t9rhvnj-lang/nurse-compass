/**
 * Verified local regeneration checks.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCombinedVerifiedRegen.test.ts
 */
import assert from "node:assert/strict";
import {
  anonymousEvalId,
  combinedMaterialFingerprint,
  type CombinedEvaluationMaterial,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import {
  NORMAL_REUSE_REFUSAL,
  assignAnonymousIdsFromManifest,
  buildVerifiedLocalRegeneration,
  verifyCombinedPackCorrespondence,
} from "@/lib/v2/assessment/finalCombinedVerifiedRegen";

const submittedId = anonymousEvalId("secret", "submission:sub-1");
const unsubmittedId = anonymousEvalId("secret", "material:mat-1");

function material(id: string, source: CombinedEvaluationMaterial["source"], text: string): CombinedEvaluationMaterial {
  return {
    anonymousEvalId: id,
    source,
    form2: { history: { currentLife: text } },
    form3: source === "submitted" ? { assessmentCards: [{ id: "assess-1", interpretation: "解釈" }] } : null,
    informationCards: [],
    evidenceLinks: [],
    fieldReflections: {
      availability: "present",
      status: "saved",
      body: [{ form2_field_key: "history.currentLife", reflection_text: "眠れないことが気になる" }],
      reason: null,
    },
    patientUnderstanding: { overviewText: "架空の患者理解" },
    relatedDiagram: source === "submitted" ? { graph: { cards: [{ id: "card-1", text: "睡眠" }], connections: [] } } : null,
    redact: [],
    patientName: "患者A",
  };
}

const packed = [
  { ...material("pending-1", "submitted", "夜眠れない"), submissionId: "sub-1", materialId: null },
  { ...material("pending-2", "unsubmitted_teacher_capture", "日中も横になる"), submissionId: null, materialId: "mat-1" },
];
const manifest = [
  { anonymousEvalId: submittedId, submissionId: "sub-1", materialId: null },
  { anonymousEvalId: unsubmittedId, submissionId: null, materialId: "mat-1" },
];

const assigned = assignAnonymousIdsFromManifest(packed, manifest);
assert.equal(assigned.ok, true);
if (!assigned.ok) throw new Error("assign");
assert.deepEqual(assigned.materials.map((row) => row.anonymousEvalId), [submittedId, unsubmittedId]);

const fingerprint = combinedMaterialFingerprint(assigned.materials);
const verified = buildVerifiedLocalRegeneration({
  exportId: "export-keep",
  expectedExportId: "export-keep",
  packed,
  manifest,
  preservedAnonymousIds: [submittedId, unsubmittedId],
  preservedFingerprint: fingerprint,
});
assert.equal(verified.ok, true);
if (!verified.ok) throw new Error("verified");
assert.equal(verified.document.exportId, "export-keep");
assert.equal(verified.document.promptVersion, "final-combined.2026.12.31.4");
assert.equal(verified.document.materialVersion, "final-combined.material.2026.12.31.4");
assert.equal(verified.document.caseReferenceVersion, "patient-a.sp-001.in-app.2026.07.15");
assert.equal(verified.document.materialFingerprint, fingerprint);
assert.equal(verified.document.students.every((student) => Array.isArray(student.citationCatalog)), true);
assert.equal(verified.verification.productionWrite, false);
assert.equal(verified.verification.reuseRefusalDisabled, false);
assert.equal(verified.verification.previousPromptVersion, "final-combined.2026.12.31.3");

const fingerprintMismatch = verifyCombinedPackCorrespondence({
  exportId: "export-keep",
  expectedExportId: "export-keep",
  materials: assigned.materials,
  preservedAnonymousIds: [submittedId, unsubmittedId],
  preservedFingerprint: "0".repeat(64),
  mappingAnonymousIds: [submittedId, unsubmittedId],
});
assert.equal(fingerprintMismatch.ok, false);

const idMismatch = buildVerifiedLocalRegeneration({
  exportId: "export-keep",
  expectedExportId: "export-keep",
  packed,
  manifest,
  preservedAnonymousIds: [submittedId, "eval_ffffffffffffffff"],
  preservedFingerprint: fingerprint,
});
assert.equal(idMismatch.ok, false);

const unmapped = assignAnonymousIdsFromManifest(packed, [
  { anonymousEvalId: submittedId, submissionId: "other", materialId: null },
  { anonymousEvalId: unsubmittedId, submissionId: null, materialId: "mat-1" },
]);
assert.equal(unmapped.ok, false);

assert.match(NORMAL_REUSE_REFUSAL, /新しい書き出し記録が必要です/);

console.log("verified regen: ok");
