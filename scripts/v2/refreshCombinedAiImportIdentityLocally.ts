/**
 * Refresh document-level import identity on the local 67-person pack.
 * Does not change student materials, anonymous IDs, or material fingerprint.
 * Does not write production.
 * Run: node scripts/v2/runWithAlias.mjs scripts/v2/refreshCombinedAiImportIdentityLocally.ts
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
  FINAL_COMBINED_AI_MATERIAL_VERSION,
  FINAL_COMBINED_AI_PROMPT,
  FINAL_COMBINED_AI_PROMPT_VERSION,
} from "@/lib/v2/assessment/finalCombinedAiPrompt";
import { buildCombinedAiImportIdentity } from "@/lib/v2/assessment/finalCombinedAiImportIdentity";
import { splitFinalCombinedAiDocument } from "@/lib/v2/assessment/finalCombinedEvaluation";
import { buildPatientACaseReference } from "@/lib/v2/assessment/patientACaseReference";
import resultSchema from "@/docs/version2/ai/schemas/final-combined-ai-result.schema.json";

const EXPORT_ID = "3ebb7aa9-8b52-45c4-8f9e-6bf88c98c2e2";
const FINGERPRINT = "f7692be39dd9b92e149fc4c8dc3776e983bfcfee61c72e02ab512aa167a357d2";
const OUT = "/Users/taishifukushima/Desktop/最終評価67名_患者事例参照_外部提出禁止";
const NEW_TRIAL = [
  "eval_8a6af95e479ff05b",
  "eval_da4cb3f2d56a2dac",
  "eval_0d11243533e2a9fa",
  "eval_f1c4b29fce830ad5",
  "eval_b68b5071363f6c2f",
] as const;

type Student = Record<string, unknown> & { anonymousEvalId: string };
type Part = {
  materialFingerprint?: string;
  students: Student[];
};

function studentPayload(student: Student): string {
  return JSON.stringify(student);
}

function main() {
  if (!existsSync(`${OUT}/final-combined-ai-67.json`)) throw new Error("case_pack_missing");
  const pack = JSON.parse(readFileSync(`${OUT}/final-combined-ai-67.json`, "utf8")) as { exportId: string; parts: Part[] };
  if (pack.exportId !== EXPORT_ID) throw new Error("export_mismatch");
  const students = pack.parts.flatMap((part) => part.students);
  if (students.length !== 67) throw new Error("student_count_mismatch");
  const before = new Map(students.map((student) => [student.anonymousEvalId, studentPayload(student)]));

  const caseReference = buildPatientACaseReference();
  const identity = buildCombinedAiImportIdentity({
    exportId: EXPORT_ID,
    materialFingerprint: FINGERPRINT,
    caseReference,
  });
  const document = {
    exportId: EXPORT_ID,
    kind: "final_combined_evaluation",
    externalSend: false,
    promptVersion: FINAL_COMBINED_AI_PROMPT_VERSION,
    materialVersion: FINAL_COMBINED_AI_MATERIAL_VERSION,
    caseReferenceVersion: FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
    materialFingerprint: FINGERPRINT,
    evaluationInputFingerprint: identity.evaluationInputFingerprint,
    criteriaVersions: identity.criteriaVersions,
    prompt: FINAL_COMBINED_AI_PROMPT,
    resultSchema,
    caseReference,
    students,
  };
  const parts = splitFinalCombinedAiDocument(document, 10).map((part, index) => ({
    ...part,
    part: index + 1,
  }));
  writeFileSync(`${OUT}/final-combined-ai-67.json`, JSON.stringify({ exportId: EXPORT_ID, parts }, null, 2));
  for (const part of parts) {
    writeFileSync(`${OUT}/part-0${part.part}.json`, JSON.stringify(part, null, 2));
  }
  for (const id of NEW_TRIAL) {
    const student = students.find((row) => row.anonymousEvalId === id);
    if (!student) throw new Error("trial_student_missing");
    writeFileSync(`${OUT}/試行5名/${id}.json`, JSON.stringify({ ...document, students: [student] }, null, 2));
  }

  const written = JSON.parse(readFileSync(`${OUT}/final-combined-ai-67.json`, "utf8")) as { parts: Array<Part & { evaluationInputFingerprint?: string; promptVersion?: string }> };
  const writtenStudents = written.parts.flatMap((part) => part.students);
  if (writtenStudents.some((student) => before.get(student.anonymousEvalId) !== studentPayload(student))) {
    throw new Error("student_material_changed");
  }
  if (written.parts.some((part) => part.materialFingerprint !== FINGERPRINT)) throw new Error("fingerprint_changed");
  if (written.parts.some((part) => part.evaluationInputFingerprint !== identity.evaluationInputFingerprint)) {
    throw new Error("evaluation_input_fingerprint_missing");
  }
  const trialFiles = readdirSync(`${OUT}/試行5名`).filter((name) => name.endsWith(".json"));
  if (trialFiles.length !== 5) throw new Error("trial_count");
  for (const name of trialFiles) {
    const trial = JSON.parse(readFileSync(`${OUT}/試行5名/${name}`, "utf8")) as {
      exportId?: string;
      promptVersion?: string;
      materialVersion?: string;
      caseReferenceVersion?: string;
      materialFingerprint?: string;
      evaluationInputFingerprint?: string;
      criteriaVersions?: unknown;
      students: Student[];
    };
    if (trial.exportId !== EXPORT_ID) throw new Error("trial_export");
    if (trial.promptVersion !== FINAL_COMBINED_AI_PROMPT_VERSION) throw new Error("trial_prompt");
    if (trial.materialVersion !== FINAL_COMBINED_AI_MATERIAL_VERSION) throw new Error("trial_material");
    if (trial.caseReferenceVersion !== FINAL_COMBINED_AI_CASE_REFERENCE_VERSION) throw new Error("trial_case");
    if (trial.materialFingerprint !== FINGERPRINT) throw new Error("trial_fingerprint");
    if (trial.evaluationInputFingerprint !== identity.evaluationInputFingerprint) throw new Error("trial_input_fingerprint");
    if (!trial.criteriaVersions) throw new Error("trial_criteria");
    if (trial.students.length !== 1) throw new Error("trial_not_independent");
  }
  writeFileSync(`${OUT}/検証結果.json`, JSON.stringify({
    exportId: EXPORT_ID,
    promptVersion: FINAL_COMBINED_AI_PROMPT_VERSION,
    materialVersion: FINAL_COMBINED_AI_MATERIAL_VERSION,
    caseReferenceVersion: FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
    materialFingerprint: FINGERPRINT,
    evaluationInputFingerprint: identity.evaluationInputFingerprint,
    criteriaVersions: identity.criteriaVersions,
    studentMaterialsUnchanged: true,
    productionWrite: false,
    realStudentEvaluationStarted: false,
  }, null, 2));
  console.log(JSON.stringify({
    studentCount: 67,
    materialFingerprint: FINGERPRINT,
    evaluationInputFingerprint: identity.evaluationInputFingerprint,
    trialAligned: true,
    productionWrite: false,
  }));
}

main();
