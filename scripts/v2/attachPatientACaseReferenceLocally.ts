/**
 * Attach the in-app Patient A reference to the existing 67-person pack.
 * Keeps student materials, anonymous IDs, and fingerprint.
 * Does not write production. Does not evaluate students.
 * Run: node scripts/v2/runWithAlias.mjs scripts/v2/attachPatientACaseReferenceLocally.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import {
  FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
  FINAL_COMBINED_AI_MATERIAL_VERSION,
  FINAL_COMBINED_AI_PROMPT,
  FINAL_COMBINED_AI_PROMPT_VERSION,
} from "@/lib/v2/assessment/finalCombinedAiPrompt";
import { splitFinalCombinedAiDocument } from "@/lib/v2/assessment/finalCombinedEvaluation";
import {
  buildPatientACaseReference,
  caseReferenceCatalogIssues,
  caseReferenceContainsForbiddenKeys,
} from "@/lib/v2/assessment/patientACaseReference";

const EXPORT_ID = "3ebb7aa9-8b52-45c4-8f9e-6bf88c98c2e2";
const FINGERPRINT = "f7692be39dd9b92e149fc4c8dc3776e983bfcfee61c72e02ab512aa167a357d2";
const BASE = "/Users/taishifukushima/Desktop/最終評価67名_判定改善_外部提出禁止";
const OUT = "/Users/taishifukushima/Desktop/最終評価67名_患者事例参照_外部提出禁止";
const PREVIOUS_TRIAL = new Set([
  "eval_89dbbb1f8b6d3c5b",
  "eval_de2541393264b6a5",
  "eval_4facb8194a39a7bd",
  "eval_87729da7c99e9959",
  "eval_bd98062789c34d83",
]);
const NEW_TRIAL = [
  "eval_8a6af95e479ff05b",
  "eval_da4cb3f2d56a2dac",
  "eval_0d11243533e2a9fa",
  "eval_f1c4b29fce830ad5",
  "eval_b68b5071363f6c2f",
] as const;

type Student = Record<string, unknown> & { anonymousEvalId: string; source?: string };
type Part = {
  exportId?: string;
  promptVersion?: string;
  materialVersion?: string;
  materialFingerprint?: string;
  students: Student[];
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function studentFingerprintPayload(student: Student): string {
  return JSON.stringify({
    anonymousEvalId: student.anonymousEvalId,
    source: student.source,
    form2: student.form2,
    form3: student.form3,
    informationCards: student.informationCards,
    evidence: student.evidence,
    fieldReflections: student.fieldReflections,
    patientUnderstanding: student.patientUnderstanding,
    relatedDiagram: student.relatedDiagram,
    citationCatalog: student.citationCatalog,
    form3EvaluationMaterials: student.form3EvaluationMaterials,
    label: student.label,
  });
}

function main() {
  if (!existsSync(BASE)) throw new Error("baseline_pack_missing");
  if (existsSync(OUT)) throw new Error("output_folder_already_exists");
  if (FINAL_COMBINED_AI_PROMPT_VERSION !== "final-combined.2026.12.31.4") throw new Error("prompt_version_mismatch");
  if (FINAL_COMBINED_AI_MATERIAL_VERSION !== "final-combined.material.2026.12.31.4") throw new Error("material_version_mismatch");
  if (FINAL_COMBINED_AI_CASE_REFERENCE_VERSION !== "patient-a.sp-001.in-app.2026.07.15") {
    throw new Error("case_reference_version_mismatch");
  }

  const baseline = JSON.parse(readFileSync(`${BASE}/final-combined-ai-67.json`, "utf8")) as {
    exportId: string;
    parts: Part[];
  };
  if (baseline.exportId !== EXPORT_ID) throw new Error("export_mismatch");
  const students = baseline.parts.flatMap((part) => part.students);
  if (students.length !== 67) throw new Error("student_count_mismatch");
  if (new Set(students.map((student) => student.anonymousEvalId)).size !== 67) throw new Error("duplicate_anonymous_id");
  if (baseline.parts.some((part) => part.promptVersion !== "final-combined.2026.12.31.3")) {
    throw new Error("baseline_prompt_mismatch");
  }
  if (baseline.parts.some((part) => part.materialFingerprint !== FINGERPRINT)) {
    throw new Error("baseline_fingerprint_mismatch");
  }

  const caseReference = buildPatientACaseReference();
  if (caseReferenceContainsForbiddenKeys(caseReference).length > 0) throw new Error("forbidden_case_keys");
  if (caseReferenceCatalogIssues(caseReference).length > 0) throw new Error("case_catalog_incomplete");

  const document = {
    exportId: EXPORT_ID,
    kind: "final_combined_evaluation",
    externalSend: false,
    promptVersion: FINAL_COMBINED_AI_PROMPT_VERSION,
    materialVersion: FINAL_COMBINED_AI_MATERIAL_VERSION,
    caseReferenceVersion: FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
    materialFingerprint: FINGERPRINT,
    prompt: FINAL_COMBINED_AI_PROMPT,
    resultSchema: baseline.parts[0] && "resultSchema" in baseline.parts[0]
      ? (baseline.parts[0] as Part & { resultSchema: unknown }).resultSchema
      : undefined,
    caseReference,
    students,
  };

  const baselineById = new Map(students.map((student) => [student.anonymousEvalId, studentFingerprintPayload(student)]));

  for (const id of NEW_TRIAL) {
    if (PREVIOUS_TRIAL.has(id)) throw new Error("trial_overlaps_previous");
    if (!students.some((student) => student.anonymousEvalId === id)) throw new Error("trial_student_missing");
  }
  if (new Set(NEW_TRIAL).size !== 5) throw new Error("trial_duplicate");

  mkdirSync(OUT, { recursive: true });
  mkdirSync(`${OUT}/試行5名`, { recursive: true });
  writeFileSync(`${OUT}/00_外部提出禁止.txt`, "このフォルダの学生資料は外部へ出さないでください。対応表と選定理由は置いていません。旧プロンプト資料とは別フォルダです。\n");
  const parts = splitFinalCombinedAiDocument(document, 10).map((part, index) => ({
    ...part,
    part: index + 1,
  }));
  writeFileSync(`${OUT}/final-combined-ai-67.json`, JSON.stringify({ exportId: EXPORT_ID, parts }, null, 2));
  const written = JSON.parse(readFileSync(`${OUT}/final-combined-ai-67.json`, "utf8")) as { parts: Part[] };
  const writtenStudents = written.parts.flatMap((part) => part.students);
  if (writtenStudents.length !== 67) throw new Error("written_count_mismatch");
  if (writtenStudents.some((student) => baselineById.get(student.anonymousEvalId) !== studentFingerprintPayload(student))) {
    throw new Error("student_material_changed");
  }
  if (written.parts.some((part) => part.materialFingerprint !== FINGERPRINT)) throw new Error("written_fingerprint_mismatch");
  if (written.parts.some((part) => part.promptVersion !== FINAL_COMBINED_AI_PROMPT_VERSION)) {
    throw new Error("written_prompt_mismatch");
  }
  for (const part of parts) {
    writeFileSync(`${OUT}/part-0${part.part}.json`, JSON.stringify(part, null, 2));
  }
  for (const id of NEW_TRIAL) {
    const student = students.find((row) => row.anonymousEvalId === id);
    if (!student) throw new Error("trial_student_missing");
    writeFileSync(
      `${OUT}/試行5名/${id}.json`,
      JSON.stringify({ ...document, students: [student] }, null, 2),
    );
  }

  const verification = {
    exportId: EXPORT_ID,
    baselineFolder: BASE,
    baselinePromptVersion: "final-combined.2026.12.31.3",
    promptVersion: FINAL_COMBINED_AI_PROMPT_VERSION,
    materialVersion: FINAL_COMBINED_AI_MATERIAL_VERSION,
    caseReferenceVersion: FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
    materialFingerprint: FINGERPRINT,
    fingerprintMatched: true,
    anonymousIdsMatched: true,
    studentMaterialsUnchanged: true,
    studentCount: 67,
    caseReferenceAttached: true,
    caseCatalogCount: caseReference.catalog.length,
    forbiddenCaseKeys: [],
    previousTrialExcluded: true,
    newTrialCount: 5,
    selectionReasonsInModelFiles: false,
    productionWrite: false,
    realStudentEvaluationStarted: false,
    externalSend: false,
    oldFoldersUntouched: existsSync(`${BASE}/final-combined-ai-67.json`),
  };
  writeFileSync(`${OUT}/検証結果.json`, JSON.stringify(verification, null, 2));
  mkdirSync("tmp/0041-pack", { recursive: true });
  writeFileSync("tmp/0041-pack/new-trial5-selection.local.json", JSON.stringify({
    previousTrial: [...PREVIOUS_TRIAL],
    selected: [
      { anonymousEvalId: NEW_TRIAL[0], role: "normal_submit_with_reflections" },
      { anonymousEvalId: NEW_TRIAL[1], role: "normal_submit_different_learning_content" },
      { anonymousEvalId: NEW_TRIAL[2], role: "form2_reflection_body_empty" },
      { anonymousEvalId: NEW_TRIAL[3], role: "unresolved_related_diagram_refs" },
      { anonymousEvalId: NEW_TRIAL[4], role: "related_diagram_updated_after_deadline" },
    ],
    selectionUsedGrades: false,
    selectionUsedTextVolume: false,
    selectionUsedCardCounts: false,
    reasonsPassedToModel: false,
  }, null, 2));
  console.log(JSON.stringify({
    studentCount: 67,
    fingerprintMatched: true,
    promptVersion: FINAL_COMBINED_AI_PROMPT_VERSION,
    caseReferenceVersion: FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
    caseCatalogCount: caseReference.catalog.length,
    newTrialCount: 5,
    productionWrite: false,
    realStudentEvaluationStarted: false,
  }));
}

main();
