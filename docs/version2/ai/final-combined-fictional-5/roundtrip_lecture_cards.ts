/**
 * Fictional lecture-cards round-trip. Does not write production data.
 * Run: node scripts/v2/runWithAlias.mjs docs/version2/ai/final-combined-fictional-5/roundtrip_lecture_cards.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildFinalCombinedAiDocument,
  readFinalCombinedAiImport,
  validateFinalCombinedAiResults,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import { redisplayCombinedAiCandidate } from "@/lib/v2/assessment/finalCombinedAiRedisplay";
import { prepareAiEvaluationPackageStudentSubmission } from "@/lib/v2/assessment/aiEvaluationPackageSubmission";
import type { AiAnonymizedAssessmentRecord } from "@/lib/v2/assessment/aiExportAnonymize";
import resultSchema from "@/docs/version2/ai/schemas/final-combined-ai-result.schema.json";

const dir = dirname(fileURLToPath(import.meta.url));
const materials = JSON.parse(readFileSync(join(dir, "materials_shuffled.json"), "utf8")) as Array<{
  anonymousEvalId: string;
  source: "submitted";
  form2: unknown;
  form3: unknown;
  informationCards: unknown[];
  evidenceLinks: unknown[];
  patientUnderstanding: unknown;
  relatedDiagram: unknown;
}>;
const previousResults = JSON.parse(readFileSync(join(dir, "評価結果_匿名5件.json"), "utf8"));

const packed = materials.map((row) => ({
  ...row,
  redact: [] as string[],
  patientName: "患者A",
}));
const exported = buildFinalCombinedAiDocument(packed);
assert.equal(exported.externalSend, false);
assert.match(exported.prompt, /2026\.6/);
assert.match(exported.prompt, /lecture-cards|保存形式/);
assert.match(exported.prompt, /informationCards と assessmentCards/);
assert.equal(exported.prompt.includes("2026.5"), false);

for (const student of exported.students) {
  const body = student.form3EvaluationMaterials.status === "saved"
    ? student.form3EvaluationMaterials.body as {
      provenance?: string;
      sourceRevision?: string;
      policyVersion?: string;
      lectureEvidence?: { informationCards?: unknown[]; missing?: unknown[] };
    }
    : null;
  assert.equal(body?.provenance, "lecture_cards");
  assert.equal(body?.sourceRevision, "lecture-cards.1");
  assert.equal(body?.policyVersion, "2026.6");
  assert.ok((body?.lectureEvidence?.informationCards?.length ?? 0) > 0);
}

const first = materials[0];
const prepared = prepareAiEvaluationPackageStudentSubmission({
  schema_version: 1,
  export_kind: "assessment_submission",
  anonymous_ids: { case_id: "case_x", cycle_id: "cyc_x", milestone_id: "ms_x", submission_id: "sub_x" },
  meta: {
    timing_status: "on_time",
    submission_number: 1,
    submitted_at: "2026-11-03T00:00:00.000Z",
    evaluation_type: "summative",
    milestone_type: "form3_complete",
    cycle_title: "架空",
    milestone_title: "様式3",
  },
  included_artifacts: ["様式3"],
  form2: null,
  form3: first.form3,
  information_cards: [],
  field_reflections: [],
  patient_understanding: null,
  evidence_links: [],
  source_versions: { form2: null, form3: 2, patient_understanding: null },
} as AiAnonymizedAssessmentRecord, {
  includeForm2: false,
  includeForm3: true,
  includeInformationCards: false,
  includeEvidenceLinks: false,
  includeFieldReflections: false,
  includePatientUnderstanding: false,
});
const preparedForm3 = prepared.form3 as Record<string, unknown>;
assert.equal(preparedForm3.evaluationProvenance, "lecture_cards");
assert.equal(preparedForm3.evaluationSourceRevision, "lecture-cards.1");
assert.ok(preparedForm3.lectureEvidence);

const envelope = readFinalCombinedAiImport(previousResults);
assert.equal("exportId" in envelope, true);
if (!("exportId" in envelope)) throw new Error("envelope");
const materialsByAnonymousId = Object.fromEntries(materials.map((row) => [
  row.anonymousEvalId,
  {
    form2: row.form2,
    form3: row.form3,
    relatedDiagram: row.relatedDiagram,
    patientUnderstanding: row.patientUnderstanding,
    informationCards: row.informationCards,
  },
]));
const checked = validateFinalCombinedAiResults({
  results: envelope.results,
  expectedIds: materials.map((row) => row.anonymousEvalId),
  coverage: "complete",
  materialsByAnonymousId,
});
if (!checked.ok) {
  console.error(checked.issues);
  throw new Error("fictional import validation failed");
}

const schema = resultSchema as { additionalProperties: boolean; required: string[] };
assert.equal(schema.additionalProperties, false);
for (const key of schema.required) {
  assert.equal(key in (previousResults as Record<string, unknown>), true);
}

for (const result of checked.results) {
  const id = String(result.anonymousEvalId);
  const view = redisplayCombinedAiCandidate(result, materialsByAnonymousId[id]);
  assert.ok(view.form3.length > 0);
  assert.ok(Array.isArray(view.emphasis.form3Refs));
  assert.ok(Array.isArray(view.reviewNotes));
  assert.equal("autoFinalize" in result && result.autoFinalize === false, true);
}

const lectureForm3 = first.form3 as { informationCards: Array<{ id: string }>; assessmentCards: unknown[] };
const foreign = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [first.anonymousEvalId],
  materialsByAnonymousId,
  results: [{
    ...(envelope.results as Array<Record<string, unknown>>).find((row) => row.anonymousEvalId === first.anonymousEvalId),
    form3: {
      status: "saved",
      items: ((envelope.results as Array<Record<string, unknown>>).find((row) => row.anonymousEvalId === first.anonymousEvalId)?.form3 as { items: Array<Record<string, unknown>> }).items.map((item, index) => index === 0
        ? { ...item, citations: [{ fieldPath: "form3.body.informationCards[0].content", anonymousObjectId: "foreign-card-id" }] }
        : item),
    },
  }],
});
assert.equal(foreign.ok, false);

const missingCited = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [first.anonymousEvalId],
  materialsByAnonymousId: {
    [first.anonymousEvalId]: {
      form3: {
        ...(first.form3 as Record<string, unknown>),
        assessmentCards: [{
          id: "assess-missing",
          interpretation: "根拠が欠けている",
          evidenceInformationIds: ["missing-info"],
          status: "draft",
          patternKey: "sleep_rest",
        }],
      },
      relatedDiagram: first.relatedDiagram,
    },
  },
  results: [{
    ...(envelope.results as Array<Record<string, unknown>>).find((row) => row.anonymousEvalId === first.anonymousEvalId),
    form3: {
      status: "saved",
      items: ((envelope.results as Array<Record<string, unknown>>).find((row) => row.anonymousEvalId === first.anonymousEvalId)?.form3 as { items: Array<Record<string, unknown>> }).items.map((item, index) => index === 0
        ? { ...item, citations: [{ fieldPath: "form3.body.informationCards[0].content", anonymousObjectId: "missing-info" }] }
        : item),
    },
  }],
});
assert.equal(missingCited.ok, false);

const legacyDoc = buildFinalCombinedAiDocument([{
  anonymousEvalId: first.anonymousEvalId,
  source: "submitted",
  form2: first.form2,
  form3: { patterns: { sleep_rest: { informationSO: "S: 眠れない", interpretation: "休息が必要" } } },
  informationCards: [],
  evidenceLinks: [],
  patientUnderstanding: first.patientUnderstanding,
  relatedDiagram: first.relatedDiagram,
  redact: [],
  patientName: "患者A",
}]);
const legacyBody = legacyDoc.students[0].form3EvaluationMaterials.body as { provenance?: string; primarySource?: string };
assert.equal(legacyBody.provenance, "legacy_final");
assert.equal(legacyBody.primarySource, "legacy_final");

const unsaved = buildFinalCombinedAiDocument([{
  anonymousEvalId: first.anonymousEvalId,
  source: "submitted",
  form2: first.form2,
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  patientUnderstanding: null,
  relatedDiagram: null,
  redact: [],
  patientName: "患者A",
}]);
assert.equal(unsaved.students[0].form3.status, "not_saved");
assert.equal(unsaved.students[0].form3EvaluationMaterials.status, "not_saved");

assert.equal(lectureForm3.informationCards.length > 0, true);
console.log("lecture cards fictional round-trip: ok", checked.results.length);
