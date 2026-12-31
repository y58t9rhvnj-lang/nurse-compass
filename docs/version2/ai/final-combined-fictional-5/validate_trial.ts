/**
 * Validate fictional trial import JSON.
 * Run: node scripts/v2/runWithAlias.mjs docs/version2/ai/final-combined-fictional-5/validate_trial.ts
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  readFinalCombinedAiImport,
  validateFinalCombinedAiImportEnvelope,
  validateFinalCombinedAiResults,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import resultSchema from "@/docs/version2/ai/schemas/final-combined-ai-result.schema.json";

const dir = dirname(fileURLToPath(import.meta.url));
const pack = JSON.parse(readFileSync(join(dir, "評価用_匿名5件.json"), "utf8")) as {
  exportId: string;
  promptVersion: string;
  materialVersion: string;
  caseReferenceVersion: string;
  materialFingerprint: string;
  evaluationInputFingerprint: string;
  criteriaVersions: {
    form2Policy: "2026.4";
    form3Policy: "2026.6";
    form3SourceRevision: "lecture-cards.1";
    assessmentRubric: "3";
    relatedDiagramPolicy: "rd.2026.1";
    relatedDiagramRubric: "rd-1";
  };
  students: Array<{
    anonymousEvalId: string;
    form2?: { body?: unknown };
    form3: { body: unknown };
    patientUnderstanding?: { body?: unknown };
    informationCards?: { body?: unknown };
    fieldReflections?: unknown;
  }>;
};
const raw = JSON.parse(readFileSync(join(dir, "評価結果_匿名5件.json"), "utf8"));
const envelope = validateFinalCombinedAiImportEnvelope(raw, {
  exportId: pack.exportId,
  promptVersion: pack.promptVersion,
  materialVersion: pack.materialVersion,
  caseReferenceVersion: pack.caseReferenceVersion,
  materialFingerprint: pack.materialFingerprint,
  evaluationInputFingerprint: pack.evaluationInputFingerprint,
  criteriaVersions: pack.criteriaVersions,
});
if (!envelope.ok) {
  console.error(envelope.issues);
  process.exit(1);
}
const form3ByAnonymousId = Object.fromEntries(pack.students.map((student) => [student.anonymousEvalId, student.form3.body]));
const materialsByAnonymousId = Object.fromEntries(pack.students.map((student) => [
  student.anonymousEvalId,
  {
    form2: student.form2?.body,
    form3: student.form3.body,
    relatedDiagram: (student as { relatedDiagram?: { body?: unknown } }).relatedDiagram?.body,
    patientUnderstanding: student.patientUnderstanding?.body,
    informationCards: student.informationCards?.body,
    fieldReflections: student.fieldReflections,
  },
]));
const checked = validateFinalCombinedAiResults({
  results: envelope.results,
  expectedIds: pack.students.map((student) => student.anonymousEvalId),
  coverage: "complete",
  form3ByAnonymousId,
  materialsByAnonymousId,
});
if (!checked.ok) {
  console.error(checked.issues);
  process.exit(1);
}
for (const result of checked.results) {
  const form3 = result.form3 as { status?: string };
  if (form3.status !== "saved") {
    console.error("form3 not saved", result.anonymousEvalId, form3);
    process.exit(1);
  }
}
const schema = resultSchema as {
  required: string[];
  properties: Record<string, unknown>;
  additionalProperties: boolean;
  $defs: {
    studentResult: { required: string[]; additionalProperties: boolean; properties: Record<string, unknown> };
    rubricKey: { enum: string[] };
  };
};
if (schema.additionalProperties !== false) throw new Error("schema additionalProperties");
for (const key of schema.required) {
  if (!(key in (raw as Record<string, unknown>))) throw new Error(`missing ${key}`);
}
for (const key of Object.keys(raw as Record<string, unknown>)) {
  if (!(key in schema.properties)) throw new Error(`extra ${key}`);
}
const keys = schema.$defs.rubricKey.enum;
for (const result of checked.results) {
  for (const key of schema.$defs.studentResult.required) {
    if (!(key in result)) throw new Error(`missing result ${key}`);
  }
  for (const key of Object.keys(result)) {
    if (!(key in schema.$defs.studentResult.properties)) throw new Error(`extra result ${key}`);
  }
  for (const sectionName of ["form2", "form3"] as const) {
    const section = result[sectionName] as { status: string; items?: Array<{ rubricKey: string }> };
    if (section.status === "saved") {
      const got = (section.items ?? []).map((item) => item.rubricKey).sort().join(",");
      if (got !== [...keys].sort().join(",")) throw new Error(`${sectionName} keys`);
    }
  }
}
console.log("trial import validation: ok", checked.results.length);
console.log("trial result schema keys: ok");
