/**
 * Import identity checks for combined AI results.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCombinedAiImportIdentity.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildFinalCombinedAiDocument,
  expectedCombinedAiImportIdentity,
  readFinalCombinedAiImport,
  validateCombinedAiImportParts,
  validateFinalCombinedAiImportEnvelope,
  validateFinalCombinedAiResults,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import { exampleFinalCombinedMaterials } from "@/lib/v2/assessment/finalCombinedEvaluationExamples";

const pack = JSON.parse(readFileSync("docs/version2/ai/final-combined-fictional-5/評価用_匿名5件.json", "utf8")) as {
  exportId: string;
  promptVersion: string;
  materialVersion: string;
  caseReferenceVersion: string;
  materialFingerprint: string;
  evaluationInputFingerprint: string;
  criteriaVersions: Record<string, string>;
  students: Array<{
    anonymousEvalId: string;
    form2?: { body?: unknown };
    form3?: { body?: unknown };
    relatedDiagram?: { body?: unknown };
    fieldReflections?: unknown;
    patientUnderstanding?: { body?: unknown };
    informationCards?: { body?: unknown };
  }>;
};
const raw = JSON.parse(readFileSync("docs/version2/ai/final-combined-fictional-5/評価結果_匿名5件.json", "utf8")) as Record<string, unknown>;

assert.equal(pack.promptVersion, "final-combined.2026.12.31.4");
assert.equal(pack.materialVersion, "final-combined.material.2026.12.31.4");
assert.equal(pack.caseReferenceVersion, "patient-a.sp-001.in-app.2026.07.15");
assert.equal(typeof pack.evaluationInputFingerprint, "string");
assert.equal(pack.criteriaVersions.form2Policy, "2026.4");
assert.equal(pack.criteriaVersions.form3Policy, "2026.6");
assert.equal(pack.criteriaVersions.form3SourceRevision, "lecture-cards.1");
assert.equal(pack.criteriaVersions.relatedDiagramPolicy, "rd.2026.1");
assert.equal(pack.criteriaVersions.relatedDiagramRubric, "rd-1");
assert.notEqual(pack.materialFingerprint, pack.evaluationInputFingerprint);

const expected = {
  exportId: pack.exportId,
  promptVersion: pack.promptVersion,
  materialVersion: pack.materialVersion,
  caseReferenceVersion: pack.caseReferenceVersion,
  materialFingerprint: pack.materialFingerprint,
  evaluationInputFingerprint: pack.evaluationInputFingerprint,
  criteriaVersions: pack.criteriaVersions as {
    form2Policy: "2026.4";
    form3Policy: "2026.6";
    form3SourceRevision: "lecture-cards.1";
    assessmentRubric: "3";
    relatedDiagramPolicy: "rd.2026.1";
    relatedDiagramRubric: "rd-1";
  },
};

const current = validateFinalCombinedAiImportEnvelope(raw, expected);
assert.equal(current.ok, true);
if (!current.ok) throw new Error("current");
const materialsByAnonymousId = Object.fromEntries(pack.students.map((student) => [
  student.anonymousEvalId,
  {
    form2: student.form2?.body,
    form3: student.form3?.body,
    relatedDiagram: student.relatedDiagram?.body,
    fieldReflections: student.fieldReflections,
    patientUnderstanding: student.patientUnderstanding?.body,
    informationCards: student.informationCards?.body,
  },
]));
const imported = validateFinalCombinedAiResults({
  coverage: "complete",
  expectedIds: pack.students.map((student) => student.anonymousEvalId),
  materialsByAnonymousId,
  results: current.results,
});
assert.equal(imported.ok, true);

const oldPrompt = validateFinalCombinedAiImportEnvelope({ ...raw, promptVersion: "final-combined.2026.12.31.3" }, expected);
assert.equal(oldPrompt.ok, false);
if (!oldPrompt.ok) assert.equal(oldPrompt.issues.some((issue) => issue.code === "prompt_version"), true);

const oldMaterial = validateFinalCombinedAiImportEnvelope({ ...raw, materialVersion: "final-combined.material.2026.12.31.3" }, expected);
assert.equal(oldMaterial.ok, false);
if (!oldMaterial.ok) assert.equal(oldMaterial.issues.some((issue) => issue.code === "material_version"), true);

const wrongCase = validateFinalCombinedAiImportEnvelope({ ...raw, caseReferenceVersion: "patient-a.sp-001.in-app.2026.07.12" }, expected);
assert.equal(wrongCase.ok, false);
if (!wrongCase.ok) assert.equal(wrongCase.issues.some((issue) => issue.code === "case_reference_version"), true);

const wrongFingerprint = validateFinalCombinedAiImportEnvelope({ ...raw, evaluationInputFingerprint: "0".repeat(64) }, expected);
assert.equal(wrongFingerprint.ok, false);
if (!wrongFingerprint.ok) assert.equal(wrongFingerprint.issues.some((issue) => issue.code === "evaluation_input_fingerprint"), true);

const missing = readFinalCombinedAiImport({ exportId: pack.exportId, results: raw.results });
assert.equal("ok" in missing && missing.ok === false, true);

const otherExport = validateFinalCombinedAiImportEnvelope({ ...raw, exportId: "other-export" }, expected);
assert.equal(otherExport.ok, false);
if (!otherExport.ok) assert.equal(otherExport.issues.some((issue) => issue.code === "export"), true);

const otherStudent = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [pack.students[0].anonymousEvalId],
  materialsByAnonymousId,
  results: [{ ...(raw.results as Array<Record<string, unknown>>)[1] }],
});
assert.equal(otherStudent.ok, false);

const mixed = validateCombinedAiImportParts([
  raw,
  { ...raw, promptVersion: "final-combined.2026.12.31.3" },
], expected);
assert.equal(mixed.ok, false);

const sameParts = validateCombinedAiImportParts([raw, raw], expected);
assert.equal(sameParts.ok, true);

const materials = exampleFinalCombinedMaterials();
const document = buildFinalCombinedAiDocument(materials, "example-export");
const recomputed = expectedCombinedAiImportIdentity({ exportId: "example-export", materials });
assert.equal(document.materialFingerprint, recomputed.materialFingerprint);
assert.equal(document.evaluationInputFingerprint, recomputed.evaluationInputFingerprint);
assert.notEqual(document.materialFingerprint, document.evaluationInputFingerprint);

console.log("combined AI import identity: ok");
