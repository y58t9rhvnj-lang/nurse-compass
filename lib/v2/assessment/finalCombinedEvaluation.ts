/**
 * Combined final evaluation package for submitted students and one
 * teacher-captured unsubmitted student. Scores stay in their existing
 * rubrics. Missing work is not a zero, and being unsubmitted is not a penalty.
 */

import { createHash } from "crypto";
import resultSchema from "@/docs/version2/ai/schemas/final-combined-ai-result.schema.json";
import { ASSESSMENT_RUBRIC_KEYS, ASSESSMENT_RUBRIC_LABELS } from "@/lib/v2/assessment/assessmentRubric";
import {
  FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
  FINAL_COMBINED_AI_MATERIAL_VERSION,
  FINAL_COMBINED_AI_PROMPT,
  FINAL_COMBINED_AI_PROMPT_VERSION,
} from "@/lib/v2/assessment/finalCombinedAiPrompt";
import { buildPatientACaseReference } from "@/lib/v2/assessment/patientACaseReference";
import {
  buildCombinedAiImportIdentity,
  validateCombinedAiImportIdentity,
  validateCombinedAiImportParts,
  type CombinedAiImportIdentity,
} from "@/lib/v2/assessment/finalCombinedAiImportIdentity";
import {
  fieldReflectionsFromUnknown,
  reflectionIdOf,
  reflectionKeyOf,
  reflectionTextOf,
  type CombinedFieldReflections,
} from "@/lib/v2/assessment/finalCombinedFieldReflections";
import {
  buildCombinedCitationCatalog,
  catalogCitationIssue,
  reflectionKeyFromCitation,
} from "@/lib/v2/assessment/finalCombinedCitationCatalog";
import { DIMENSION_STATUSES, RELATED_DIAGRAM_AI_DIMENSION_KEYS } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiResultValidate";
import { RELATED_DIAGRAM_DIAGNOSTIC_KEYS } from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import { FORM3_PATTERN_KEYS } from "@/lib/form3/form3Types";
import {
  diagramInformationRefsFromUnknown,
  form3HasEvaluableStudentWriting,
  projectForm3EvaluationMaterials,
} from "@/lib/v2/assessment/form3EvaluationMaterials";
import { checkLectureReferences, lectureForm3Ids } from "@/lib/v2/assessment/form3LectureEvidence";
import { reviewCombinedAiCandidate } from "@/lib/v2/assessment/lectureReviewAdapter";

export { reviewCombinedAiCandidate };

export const CASE_PATIENT_LABEL = "患者A";
const FORM3_PATTERN_REF_KEYS = new Set<string>(FORM3_PATTERN_KEYS);

const IDENTITY_KEYS = new Set([
  "student",
  "studentName",
  "studentNumber",
  "student_name",
  "student_number",
  "displayName",
  "display_name",
  "loginId",
  "login_id",
  "patient_name",
  "studentRef",
  "submittedAt",
]);

const STRUCTURED_ID_KEYS = new Set([
  "id",
  "cardId",
  "cardIds",
  "sourceId",
  "sourceCardId",
  "targetCardId",
  "connectionId",
  "connectionIds",
  "evidenceInformationIds",
  "candidateEvidenceInformationIds",
  "form3Refs",
  "form3Ref",
  "informationCardId",
  "information_card_id",
  "anonymousEvalId",
  "exportId",
  "patientId",
  "caseId",
  "stableMigrationKey",
  "sourceRecordId",
  "nursingProblemCardId",
  "supportingCardId",
  "resultProblemCardId",
  "integrationId",
  "sourceProblemCardId",
  "knowledgeVersion",
  "relatedDiagramVersion",
  "patternKey",
  "patternKeys",
  "sourcePattern",
  "sourcePatterns",
]);

const FREE_TEXT_KEYS = new Set([
  "content",
  "overview_text",
  "overviewText",
  "reflection_text",
  "reflectionText",
  "reason",
  "diagnosis",
  "pastHistory",
  "chiefComplaint",
  "admissionType",
  "developmentalHistory",
  "familyBackground",
  "schoolHistory",
  "employmentHistory",
  "beforeOnset",
  "subsequentCourse",
  "currentAdmissionCourse",
  "currentCondition",
  "currentLife",
  "firstAdmission",
  "insight",
  "medicationRecognition",
  "dischargeThoughts",
  "policy",
  "goal",
  "medication",
  "program",
  "policyAndContent",
  "interpretation",
  "classification",
  "needMoreInformation",
  "informationSO",
  "interpretationAnalysisCareNeed",
  "sourceLabel",
  "sourceReference",
  "note",
  "notes",
  "comment",
  "text",
  "body",
  "message",
  "description",
  "title",
  "sourceExcerpt",
  "selectedText",
  "editedText",
]);

const HONORIFICS = ["さん", "様", "氏", "ちゃん", "くん", "殿"];

export type CombinedArtifactStatus = "saved" | "not_saved";

export type CombinedEvaluationSource = "submitted" | "unsubmitted_teacher_capture";

export type CombinedEvaluationMaterial = {
  anonymousEvalId: string;
  source: CombinedEvaluationSource;
  form2: unknown | null;
  form3: unknown | null;
  informationCards: unknown[];
  evidenceLinks: unknown[];
  fieldReflections?: CombinedFieldReflections | unknown[] | null;
  patientUnderstanding: unknown | null;
  relatedDiagram: unknown | null;
  redact: string[];
  patientName?: string | null;
};

export {
  FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
  FINAL_COMBINED_AI_MATERIAL_VERSION,
  FINAL_COMBINED_AI_PROMPT,
  FINAL_COMBINED_AI_PROMPT_VERSION,
};

export function anonymousEvalId(secret: string, targetKey: string): string {
  return `eval_${createHash("sha256").update(`${secret}|${targetKey}`).digest("hex").slice(0, 16)}`;
}


export function finalCombinedAiResultSchema(): Record<string, unknown> {
  return resultSchema as Record<string, unknown>;
}

function schoolPattern() {
  return /[^\s、。，,\n]{1,30}(?:高等学校|高校|中学校|小学校|短期大学|大学)/g;
}
function workplacePattern() {
  return /(?:株式会社|有限会社|合同会社)[^\s、。，,\n]{1,30}|(?:勤務先|職場|就業先)[：:\s]*[^\s、。，,\n]{1,30}/g;
}
function familyNamePattern() {
  return /(?:家族(?:の)?(?:氏名|名前)|父|母|兄|姉|弟|妹|祖父|祖母)[：:]\s*[^\s、。，,\n]{1,20}/g;
}

export function redactContextualIdentifiers(value: string): string {
  return value
    .replace(schoolPattern(), "[SCHOOL]")
    .replace(workplacePattern(), "[WORKPLACE]")
    .replace(familyNamePattern(), "[FAMILY_NAME]");
}

export function maskFreeTextPii(value: string): string {
  let next = value.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[EMAIL]");
  next = next.replace(/(?:\+?81[-‐−– ]?)?0\d{1,4}[-‐−–]\d{1,4}[-‐−–]\d{3,4}/g, "[PHONE]");
  next = next.replace(/(?:電話|TEL|Tel|tel)[：:\s]*0\d{1,4}[-‐−– ]?\d{1,4}[-‐−– ]?\d{3,4}/g, "[PHONE]");
  next = next.replace(/(?:学籍番号|学番|学生番号|個人ID|ログインID|login\s*id)[：:\s]*[A-Za-z0-9_\-]{2,32}/gi, "[STUDENT_ID]");
  next = next.replace(/(?:氏名|名前|学生名|フルネーム)[：:\s]*[^\s、。，,\n]{1,20}/g, "[NAME]");
  return redactContextualIdentifiers(next);
}

function patientNameVariants(name: string): string[] {
  const trimmed = name.trim();
  if (trimmed.length < 2 || trimmed === CASE_PATIENT_LABEL || trimmed === "患者Ａ" || trimmed === "A" || trimmed === "SP-001") {
    return [];
  }
  const variants = new Set<string>([trimmed, trimmed.replace(/\s+/g, ""), `患者${trimmed}`, `患者 ${trimmed}`]);
  for (const honorific of HONORIFICS) {
    variants.add(`${trimmed}${honorific}`);
    variants.add(`${trimmed} ${honorific}`);
  }
  return [...variants].sort((left, right) => right.length - left.length);
}

function shortPatientHonorificVariants(name: string): string[] {
  const trimmed = name.trim();
  if (trimmed.length !== 1 || trimmed === "A" || trimmed === "Ａ") return [];
  const variants = new Set<string>();
  for (const honorific of HONORIFICS) {
    variants.add(`${trimmed}${honorific}`);
    variants.add(`${trimmed} ${honorific}`);
    variants.add(`患者${trimmed}${honorific}`);
  }
  return [...variants];
}

export function cohortPatientNames(materials: CombinedEvaluationMaterial[]): string[] {
  const names = new Set<string>();
  for (const material of materials) {
    for (const variant of patientNameVariants(material.patientName ?? "")) {
      names.add(variant);
    }
    for (const variant of shortPatientHonorificVariants(material.patientName ?? "")) {
      names.add(variant);
    }
  }
  return [...names].sort((left, right) => right.length - left.length);
}

function normalizeCasePatientLabels(value: string): string {
  let next = value.replace(/患者\s*[AＡ]/g, CASE_PATIENT_LABEL);
  for (const honorific of HONORIFICS) {
    next = next.split(`Ａ${honorific}`).join(`${CASE_PATIENT_LABEL}${honorific}`);
    next = next.split(`Ａ ${honorific}`).join(`${CASE_PATIENT_LABEL}${honorific}`);
  }
  return next;
}

function redactFreeText(value: string, secrets: string[]): string {
  let next = normalizeCasePatientLabels(maskFreeTextPii(value));
  for (const secret of secrets) {
    const trimmed = secret.trim();
    if (trimmed.length < 2 || trimmed === CASE_PATIENT_LABEL) continue;
    next = next.split(trimmed).join("[REDACTED]");
  }
  return next;
}

function sanitize(value: unknown, secrets: string[], key = ""): unknown {
  if (STRUCTURED_ID_KEYS.has(key)) return value;
  if (typeof value === "string") {
    return FREE_TEXT_KEYS.has(key) ? redactFreeText(value, secrets) : value;
  }
  if (Array.isArray(value)) {
    if (FREE_TEXT_KEYS.has(key)) {
      return value.map((item) => (typeof item === "string" ? redactFreeText(item, secrets) : sanitize(item, secrets)));
    }
    return value.map((item) => sanitize(item, secrets));
  }
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [childKey, child] of Object.entries(value as Record<string, unknown>)) {
    if (IDENTITY_KEYS.has(childKey)) continue;
    if (childKey === "patientName") {
      out[childKey] = CASE_PATIENT_LABEL;
      continue;
    }
    out[childKey] = sanitize(child, secrets, childKey);
  }
  return out;
}

function artifact(value: unknown, secrets: string[]) {
  if (value == null) return { status: "not_saved" as const, body: null };
  if (Array.isArray(value) && value.length === 0) {
    return { status: "not_saved" as const, body: null };
  }
  return { status: "saved" as const, body: sanitize(value, secrets) };
}

function patientUnderstandingText(value: unknown): string {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "";
  const record = value as Record<string, unknown>;
  const text = record.overviewText ?? record.overview_text;
  return typeof text === "string" ? text : "";
}

function patientUnderstandingArtifact(value: unknown, secrets: string[]) {
  if (!patientUnderstandingText(value).trim()) {
    return { status: "not_saved" as const, body: null };
  }
  return { status: "saved" as const, body: sanitize(value, secrets) };
}

export function combinedExportRequiresNewRecord(previousFingerprint: string | null, nextFingerprint: string): boolean {
  return !previousFingerprint || previousFingerprint !== nextFingerprint;
}

function fieldReflectionArtifact(value: CombinedFieldReflections, secrets: string[]) {
  const classified = fieldReflectionsFromUnknown(value);
  if (classified.availability === "present") {
    return {
      availability: classified.availability,
      status: "saved" as const,
      body: sanitize(classified.body, secrets),
      reason: null,
    };
  }
  if (classified.availability === "empty") {
    return {
      availability: classified.availability,
      status: "not_saved" as const,
      body: [],
      reason: classified.reason,
    };
  }
  return {
    availability: classified.availability,
    status: "unavailable" as const,
    body: null,
    reason: classified.reason,
  };
}

export function combinedMaterialFingerprint(materials: CombinedEvaluationMaterial[]): string {
  const payload = materials.map((material) => ({
    anonymousEvalId: material.anonymousEvalId,
    source: material.source,
    form2: material.form2,
    form3: material.form3,
    informationCards: material.informationCards,
    evidenceLinks: material.evidenceLinks,
    fieldReflections: fieldReflectionsFromUnknown(material.fieldReflections),
    patientUnderstanding: material.patientUnderstanding,
    relatedDiagram: material.relatedDiagram,
  }));
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

export function buildFinalCombinedAiDocument(materials: CombinedEvaluationMaterial[], exportId = "") {
  const cohortNames = cohortPatientNames(materials);
  const materialFingerprint = combinedMaterialFingerprint(materials);
  const caseReference = buildPatientACaseReference();
  const identity = buildCombinedAiImportIdentity({
    exportId,
    materialFingerprint,
    caseReference,
  });
  return {
    kind: "final_combined_evaluation",
    externalSend: false,
    exportId,
    promptVersion: FINAL_COMBINED_AI_PROMPT_VERSION,
    materialVersion: FINAL_COMBINED_AI_MATERIAL_VERSION,
    caseReferenceVersion: FINAL_COMBINED_AI_CASE_REFERENCE_VERSION,
    materialFingerprint,
    evaluationInputFingerprint: identity.evaluationInputFingerprint,
    criteriaVersions: identity.criteriaVersions,
    prompt: FINAL_COMBINED_AI_PROMPT,
    caseReference,
    resultSchema: finalCombinedAiResultSchema(),
    students: materials.map((material) => {
      const secrets = [...material.redact, ...cohortNames];
      return {
        anonymousEvalId: material.anonymousEvalId,
        source: material.source,
        label: material.source === "unsubmitted_teacher_capture"
          ? "教員取得・未提出者評価資料"
          : "提出済み評価資料",
        form2: artifact(material.form2, secrets),
        form3: artifact(material.form3, secrets),
        form3EvaluationMaterials: material.form3 == null
          ? { status: "not_saved" as const, body: null }
          : { status: "saved" as const, body: sanitize(projectForm3EvaluationMaterials(material.form3, material.relatedDiagram), secrets) },
        informationCards: artifact(material.informationCards, secrets),
        evidence: artifact(material.evidenceLinks, secrets),
        fieldReflections: fieldReflectionArtifact(fieldReflectionsFromUnknown(material.fieldReflections), secrets),
        patientUnderstanding: patientUnderstandingArtifact(material.patientUnderstanding, secrets),
        relatedDiagram: artifact(material.relatedDiagram, secrets),
        citationCatalog: buildCombinedCitationCatalog({
          form2: material.form2,
          form3: material.form3,
          relatedDiagram: material.relatedDiagram,
          fieldReflections: material.fieldReflections,
          patientUnderstanding: material.patientUnderstanding,
        }),
      };
    }),
  };
}

export function scanAnonymizedText(text: string, secrets: string[]): {
  knownIdentity: number;
  email: number;
  phone: number;
  labeledStudentId: number;
  school: number;
  workplace: number;
  familyName: number;
} {
  const knownIdentity = secrets.filter((secret) => {
    const trimmed = secret.trim();
    return trimmed.length >= 2 && text.includes(trimmed);
  }).length;
  return {
    knownIdentity,
    email: text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)?.length ?? 0,
    phone: text.match(/0\d{1,4}[-‐]\d{1,4}[-‐]\d{3,4}/g)?.length ?? 0,
    labeledStudentId: text.match(/(?:学籍番号|学番|学生番号|ログインID)[：:\s]*[A-Za-z0-9_\-]{2,32}/gi)?.length ?? 0,
    school: text.match(schoolPattern())?.length ?? 0,
    workplace: text.match(workplacePattern())?.length ?? 0,
    familyName: text.match(familyNamePattern())?.length ?? 0,
  };
}

export function collectFreeText(value: unknown, key = "", out: string[] = []): string[] {
  if (STRUCTURED_ID_KEYS.has(key)) return out;
  if (typeof value === "string") {
    if (FREE_TEXT_KEYS.has(key) || key === "patientName") out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectFreeText(item, key, out);
    return out;
  }
  if (!value || typeof value !== "object") return out;
  for (const [childKey, child] of Object.entries(value as Record<string, unknown>)) {
    collectFreeText(child, childKey, out);
  }
  return out;
}

export function scanAnonymizedDocument(document: unknown, secrets: string[]): ReturnType<typeof scanAnonymizedText> & {
  shortPatientNameHits: number;
} {
  const text = collectFreeText(document).join("\n");
  const scan = scanAnonymizedText(text, secrets.filter((secret) => secret.trim().length >= 2));
  const shortPatientNameHits = secrets
    .filter((secret) => secret.trim().length === 1)
    .reduce((count, secret) => count + (text.split(secret.trim()).length - 1), 0);
  return { ...scan, shortPatientNameHits };
}

export function splitFinalCombinedAiDocument<T extends { students: unknown[] }>(
  document: T,
  size: number,
): T[] {
  if (size < 1) throw new Error("size");
  const parts: T[] = [];
  for (let index = 0; index < document.students.length; index += size) {
    parts.push({ ...document, students: document.students.slice(index, index + size) });
  }
  return parts;
}

export type CombinedAiIssue = { code: string; message: string };

const TEACHER_AXIS_KEYS = new Set<string>(RELATED_DIAGRAM_DIAGNOSTIC_KEYS);
const FORBIDDEN_RESULT_KEYS = ["totalScore", "weight", "diagnosticTotal", "combinedScore", "score"];

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function push(issues: CombinedAiIssue[], code: string, message: string) {
  issues.push({ code, message });
}

function readRubricItems(value: unknown, path: string, issues: CombinedAiIssue[]): boolean {
  if (!Array.isArray(value) || value.length !== ASSESSMENT_RUBRIC_KEYS.length) {
    push(issues, "rubric", `${path} は既存の7観点が揃っている必要があります。`);
    return false;
  }
  const seen = new Set<string>();
  for (const item of value) {
    if (!isRecord(item) || typeof item.rubricKey !== "string") {
      push(issues, "rubric", `${path} の観点を確認できません。`);
      continue;
    }
    if (!(ASSESSMENT_RUBRIC_KEYS as readonly string[]).includes(item.rubricKey) || seen.has(item.rubricKey)) {
      push(issues, "rubric", `${path} の観点が既存の7観点と一致しません。`);
      continue;
    }
    seen.add(item.rubricKey);
    const score = item.score;
    const scored = typeof score === "number";
    if (score !== null && (!scored || !Number.isInteger(score) || score < 1 || score > 5)) {
      push(issues, "score", `${ASSESSMENT_RUBRIC_LABELS[item.rubricKey as keyof typeof ASSESSMENT_RUBRIC_LABELS]} は1〜5、または根拠不足の null です。`);
    }
    if (typeof item.rationale !== "string" || item.rationale.trim().length === 0) {
      push(issues, "rationale", `${path} の判定理由がありません。`);
    }
    const citations = item.citations;
    if (!Array.isArray(citations) || citations.some((citation) => !isRecord(citation) || (typeof citation.fieldPath !== "string" && typeof citation.anonymousObjectId !== "string"))) {
      push(issues, "citation", `${path} の根拠の形式を確認できません。`);
    } else if (scored && citations.length === 0) {
      push(issues, "citation", `${path} の点数には根拠が必要です。根拠がなければ null と理由にしてください。`);
    }
  }
  return seen.size === ASSESSMENT_RUBRIC_KEYS.length;
}

function readArtifactSection(value: unknown, path: string, issues: CombinedAiIssue[]) {
  if (!isRecord(value) || (value.status !== "saved" && value.status !== "unevaluable")) {
    push(issues, "status", `${path} は saved または unevaluable です。`);
    return;
  }
  if (value.status === "unevaluable") {
    if (typeof value.unevaluableReason !== "string" || value.unevaluableReason.trim().length === 0) {
      push(issues, "unevaluable", `${path} を評価できない理由がありません。`);
    }
    if ("items" in value || "level" in value || "dimensionFindings" in value) {
      push(issues, "not_saved_score", `${path} は評価不能です。点数や推測は受け取れません。`);
    }
    return;
  }
  readRubricItems(value.items, path, issues);
}

function readDiagram(value: unknown, issues: CombinedAiIssue[]) {
  if (!isRecord(value) || (value.status !== "saved" && value.status !== "unevaluable")) {
    push(issues, "status", "関連図は saved または unevaluable です。");
    return;
  }
  if (value.status === "unevaluable") {
    readArtifactSection(value, "関連図", issues);
    return;
  }
  if (!Array.isArray(value.dimensionFindings) || value.dimensionFindings.length !== RELATED_DIAGRAM_AI_DIMENSION_KEYS.length) {
    push(issues, "dimension", "関連図の定性4軸が揃っていません。");
    return;
  }
  const seen = new Set<string>();
  for (const finding of value.dimensionFindings) {
    if (!isRecord(finding) || typeof finding.key !== "string") {
      push(issues, "dimension", "関連図の4軸を確認できません。");
      continue;
    }
    if (TEACHER_AXIS_KEYS.has(finding.key) || finding.key.startsWith("rd")) {
      push(issues, "axis_mismatch", "教員のRD軸とAIの4軸を番号で対応させないでください。");
      continue;
    }
    if (!(RELATED_DIAGRAM_AI_DIMENSION_KEYS as readonly string[]).includes(finding.key)) {
      push(issues, "dimension", "関連図の評価軸が既存の4軸と一致しません。");
      continue;
    }
    if ("score" in finding) {
      push(issues, "diagnostic_scores_forbidden", "関連図の4軸に点数は付けられません。");
    }
    const allowed = DIMENSION_STATUSES[finding.key as keyof typeof DIMENSION_STATUSES];
    if (typeof finding.status !== "string" || !allowed.includes(finding.status)) {
      push(issues, "dimension", "関連図の判定区分が既存の区分と一致しません。");
    }
    if (typeof finding.reason !== "string" || finding.reason.trim().length === 0) {
      push(issues, "rationale", "関連図の判定理由がありません。");
    }
    for (const key of ["cardIds", "connectionIds", "form3Refs"] as const) {
      if (!Array.isArray(finding[key]) || finding[key].some((id) => typeof id !== "string" || id.length === 0)) {
        push(issues, "citation", "関連図の根拠IDを確認できません。");
      }
    }
    seen.add(finding.key);
  }
  if (seen.size !== RELATED_DIAGRAM_AI_DIMENSION_KEYS.length) {
    push(issues, "dimension", "関連図の定性4軸が重複しているか、足りません。");
  }
  const level = value.level;
  if (level !== null && (typeof level !== "number" || !Number.isInteger(level) || level < 1 || level > 5)) {
    push(issues, "level", "関連図の総合到達は1〜5、または根拠不足の null です。");
  }
  if (typeof value.levelRationale !== "string" || value.levelRationale.trim().length === 0) {
    push(issues, "rationale", "関連図の総合到達の理由がありません。");
  }
  if (value.reviewStatus !== "AUTO_CLEAR" && value.reviewStatus !== "REVIEW" && value.reviewStatus !== "REQUIRED") {
    push(issues, "review_status", "関連図の reviewStatus を確認できません。");
  }
  if (level === null && value.reviewStatus !== "REQUIRED") {
    push(issues, "review_status", "総合到達を付けない関連図は、教員確認が必要です。");
  }
  if (!Array.isArray(value.teacherCheckItems)) {
    push(issues, "teacher_check", "関連図の教員確認事項がありません。");
  }
}

function readStudentResult(row: Record<string, unknown>, issues: CombinedAiIssue[]) {
  if (row.autoFinalize !== false || row.autoReturn !== false || row.unsubmittedPenalty !== false) {
    push(issues, "forbidden_decision", "自動確定、自動返却、未提出による減点は受け取れません。");
  }
  for (const key of FORBIDDEN_RESULT_KEYS) {
    if (key in row) push(issues, "weight", "合計点や重みは受け取りません。");
  }
  readArtifactSection(row.form2, "様式2", issues);
  readArtifactSection(row.form3, "様式3", issues);
  readDiagram(row.relatedDiagram, issues);
  if (!isRecord(row.continuity) || typeof row.continuity.rationale !== "string" || "score" in row.continuity) {
    push(issues, "continuity", "思考の連続性は理由だけを書きます。点数は付けません。");
  }
  if (!isRecord(row.summativeProposal) || "totalScore" in row.summativeProposal || "weight" in row.summativeProposal) {
    push(issues, "weight", "最終総括に合計点や重みは付けられません。");
  } else {
    readRubricItems(row.summativeProposal.items, "最終総括", issues);
  }
}

export function readFinalCombinedAiImport(input: unknown): ({ exportId: string; results: unknown } & CombinedAiImportIdentity) | { ok: false; issues: CombinedAiIssue[] } {
  if (!isRecord(input) || typeof input.exportId !== "string" || input.exportId.length === 0 || !Array.isArray(input.results)) {
    return { ok: false, issues: [{ code: "envelope", message: "結果は exportId と results を含む必要があります。" }] };
  }
  const identity = validateCombinedAiImportIdentity(input, {
    exportId: String(input.exportId),
    promptVersion: String(input.promptVersion ?? ""),
    materialVersion: String(input.materialVersion ?? ""),
    caseReferenceVersion: String(input.caseReferenceVersion ?? ""),
    materialFingerprint: String(input.materialFingerprint ?? ""),
    evaluationInputFingerprint: String(input.evaluationInputFingerprint ?? ""),
    criteriaVersions: (isRecord(input.criteriaVersions) ? input.criteriaVersions : {}) as CombinedAiImportIdentity["criteriaVersions"],
  });
  if (!identity.ok && identity.issues.some((issue) => issue.code === "version_missing")) {
    return { ok: false, issues: identity.issues };
  }
  if (!identity.ok) {
    return {
      exportId: input.exportId,
      results: input.results,
      promptVersion: String(input.promptVersion ?? ""),
      materialVersion: String(input.materialVersion ?? ""),
      caseReferenceVersion: String(input.caseReferenceVersion ?? ""),
      materialFingerprint: String(input.materialFingerprint ?? ""),
      evaluationInputFingerprint: String(input.evaluationInputFingerprint ?? ""),
      criteriaVersions: (isRecord(input.criteriaVersions) ? input.criteriaVersions : {}) as CombinedAiImportIdentity["criteriaVersions"],
    };
  }
  return { ...identity.identity, results: input.results };
}

export function expectedCombinedAiImportIdentity(input: {
  exportId: string;
  materials: CombinedEvaluationMaterial[];
}): CombinedAiImportIdentity {
  const document = buildFinalCombinedAiDocument(input.materials, input.exportId);
  return {
    exportId: input.exportId,
    promptVersion: document.promptVersion,
    materialVersion: document.materialVersion,
    caseReferenceVersion: document.caseReferenceVersion,
    materialFingerprint: document.materialFingerprint,
    evaluationInputFingerprint: document.evaluationInputFingerprint,
    criteriaVersions: document.criteriaVersions,
  };
}

export function validateFinalCombinedAiImportEnvelope(
  input: unknown,
  expected: CombinedAiImportIdentity,
): { ok: true; exportId: string; results: unknown; identity: CombinedAiImportIdentity } | { ok: false; issues: CombinedAiIssue[] } {
  const envelope = readFinalCombinedAiImport(input);
  if ("ok" in envelope) return envelope;
  const identity = validateCombinedAiImportIdentity(input, expected);
  if (!identity.ok) return identity;
  return { ok: true, exportId: envelope.exportId, results: envelope.results, identity: identity.identity };
}

export { validateCombinedAiImportParts };

function citationIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item)) return [];
    const path = typeof item.fieldPath === "string" ? item.fieldPath : "";
    if (/^(form2\.|fieldReflections|patientUnderstanding)/.test(path)) return [];
    const ids: string[] = [];
    if (typeof item.anonymousObjectId === "string" && item.anonymousObjectId && !item.anonymousObjectId.startsWith("reflection:")) {
      ids.push(item.anonymousObjectId);
    }
    return ids;
  });
}

function collectForm3CitationIds(section: unknown): string[] {
  if (!isRecord(section) || !Array.isArray(section.items)) return [];
  return section.items.flatMap((item) => (isRecord(item) ? citationIds(item.citations) : []));
}

function collectCitations(section: unknown): Array<Record<string, unknown>> {
  if (!isRecord(section) || !Array.isArray(section.items)) return [];
  return section.items.flatMap((item) => {
    if (!isRecord(item) || !Array.isArray(item.citations)) return [];
    return item.citations.filter(isRecord);
  });
}

function normalizeCitationText(value: string): string {
  return value.replace(/\s+/g, "").replace(/[「」『』"'“”]/g, "");
}

function flattenMaterialText(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") {
    out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) flattenMaterialText(item, out);
    return out;
  }
  if (!isRecord(value)) return out;
  for (const child of Object.values(value)) flattenMaterialText(child, out);
  return out;
}

function citationExcerptFound(excerpt: string, blob: string): boolean {
  if (!excerpt.trim()) return true;
  if (blob.includes(excerpt)) return true;
  const normalizedExcerpt = normalizeCitationText(excerpt);
  const normalizedBlob = normalizeCitationText(blob);
  return Boolean(normalizedExcerpt) && normalizedBlob.includes(normalizedExcerpt);
}

function reflectionCitationIssue(
  citation: Record<string, unknown>,
  reflections: CombinedFieldReflections,
): CombinedAiIssue | null {
  const path = typeof citation.fieldPath === "string" ? citation.fieldPath : "";
  const objectId = typeof citation.anonymousObjectId === "string" ? citation.anonymousObjectId : "";
  const mentionsReflection = /fieldReflections|field_reflections/.test(path) || objectId.startsWith("reflection:");
  if (!mentionsReflection) return null;
  if (reflections.availability !== "present" || !Array.isArray(reflections.body)) {
    return { code: "missing_ref", message: "取得できていない考察は評価根拠に使えません。" };
  }
  const keys = new Set(reflections.body.map(reflectionKeyOf).filter(Boolean));
  const ids = new Set(reflections.body.map(reflectionIdOf).filter(Boolean));
  const texts = reflections.body.map(reflectionTextOf);
  if (objectId) {
    const bare = objectId.replace(/^reflection:/, "");
    if (keys.has(objectId) && !ids.has(objectId)) {
      return { code: "foreign_ref", message: "考察の項目キーは anonymousObjectId に使えません。" };
    }
    if (!ids.has(bare) && !pathIncludesKnownKey(path, keys)) {
      return { code: "foreign_ref", message: "この提出の考察にない根拠IDがあります。" };
    }
  }
  const citedKey = reflectionKeyFromCitation(path, objectId);
  if (citedKey && !keys.has(citedKey) && !ids.has(citedKey)) {
    return { code: "foreign_ref", message: "この提出の考察にない項目キーがあります。" };
  }
  if (!citedKey && path && !["fieldReflections", "field_reflections"].includes(path) && !pathIncludesKnownKey(path, keys) && !(objectId && (ids.has(objectId.replace(/^reflection:/, "")) || keys.has(objectId.replace(/^reflection:/, ""))))) {
    return { code: "foreign_ref", message: "この提出の考察にない項目キーがあります。" };
  }
  const excerpt = typeof citation.excerpt === "string" ? citation.excerpt : "";
  if (excerpt && !texts.some((text) => citationExcerptFound(excerpt, text))) {
    return { code: "missing_ref", message: "考察の引用が本人の提出資料にありません。" };
  }
  return null;
}

function pathIncludesKnownKey(path: string, keys: Set<string>): boolean {
  for (const key of keys) {
    if (path.includes(key)) return true;
  }
  return false;
}

function diagramIds(diagram: unknown): { cards: Set<string>; connections: Set<string> } {
  const cards = new Set<string>();
  const connections = new Set<string>();
  if (!isRecord(diagram)) return { cards, connections };
  const graph = isRecord(diagram.graph) ? diagram.graph : diagram;
  if (Array.isArray(graph.cards)) {
    for (const card of graph.cards) {
      if (isRecord(card) && typeof card.id === "string") cards.add(card.id);
    }
  }
  if (Array.isArray(graph.connections)) {
    for (const connection of graph.connections) {
      if (isRecord(connection) && typeof connection.id === "string") connections.add(connection.id);
    }
  }
  return { cards, connections };
}

function collectDiagramRefs(result: Record<string, unknown>): { cardIds: string[]; connectionIds: string[]; form3Refs: string[] } {
  const cardIds: string[] = [];
  const connectionIds: string[] = [];
  const form3Refs: string[] = [];
  const related = isRecord(result.relatedDiagram) ? result.relatedDiagram : null;
  if (!related) return { cardIds, connectionIds, form3Refs };
  const groups = [related.dimensionFindings, related.teacherCheckItems];
  for (const group of groups) {
    if (!Array.isArray(group)) continue;
    for (const item of group) {
      if (!isRecord(item)) continue;
      if (Array.isArray(item.cardIds)) cardIds.push(...item.cardIds.filter((id): id is string => typeof id === "string"));
      if (Array.isArray(item.connectionIds)) connectionIds.push(...item.connectionIds.filter((id): id is string => typeof id === "string"));
      if (Array.isArray(item.form3Refs)) form3Refs.push(...item.form3Refs.filter((id): id is string => typeof id === "string"));
    }
  }
  return { cardIds, connectionIds, form3Refs };
}

export function validateFinalCombinedAiResults(input: {
  results: unknown;
  expectedIds: string[];
  coverage: "complete" | "partial";
  form3ByAnonymousId?: Record<string, unknown>;
  materialsByAnonymousId?: Record<string, {
    form2?: unknown;
    form3?: unknown;
    relatedDiagram?: unknown;
    fieldReflections?: CombinedFieldReflections | unknown;
    patientUnderstanding?: unknown;
    informationCards?: unknown;
  }>;
  otherStudentReflectionIds?: Record<string, string[]>;
}): { ok: true; results: Array<Record<string, unknown>> } | { ok: false; issues: CombinedAiIssue[] } {
  const issues: CombinedAiIssue[] = [];
  if (!Array.isArray(input.results)) {
    return { ok: false, issues: [{ code: "validation", message: "結果は配列である必要があります。" }] };
  }
  const seen = new Set<string>();
  const expected = new Set(input.expectedIds);
  const accepted: Array<Record<string, unknown>> = [];
  for (const item of input.results) {
    if (!isRecord(item)) {
      push(issues, "validation", "結果の形式を確認できません。");
      continue;
    }
    const id = typeof item.anonymousEvalId === "string" ? item.anonymousEvalId : "";
    if (!/^eval_[a-f0-9]{8,}$/.test(id) || !expected.has(id)) {
      push(issues, "unknown_id", "対象外の評価IDがあります。");
      continue;
    }
    if (seen.has(id)) {
      push(issues, "duplicate", "同じ評価IDが重複しています。");
      continue;
    }
    seen.add(id);
    readStudentResult(item, issues);
    const material = input.materialsByAnonymousId?.[id];
    const form3 = material?.form3 ?? input.form3ByAnonymousId?.[id];
    if (material) {
      const reflections = fieldReflectionsFromUnknown(material.fieldReflections);
      const catalog = buildCombinedCitationCatalog(material);
      const ownBlob = flattenMaterialText({
        form2: material.form2,
        form3: material.form3,
        fieldReflections: reflections.body,
        patientUnderstanding: material.patientUnderstanding,
        informationCards: material.informationCards,
        relatedDiagram: material.relatedDiagram,
      }).join("\n");
      const citations = [
        ...collectCitations(item.form2),
        ...collectCitations(item.form3),
        ...collectCitations(item.summativeProposal),
      ];
      const foreignIds = new Set(input.otherStudentReflectionIds?.[id] ?? []);
      for (const citation of citations) {
        const catalogIssue = catalogCitationIssue(catalog, citation);
        if (catalogIssue) {
          push(issues, catalogIssue.code, catalogIssue.message);
          break;
        }
        const reflectionIssue = reflectionCitationIssue(citation, reflections);
        if (reflectionIssue) {
          push(issues, reflectionIssue.code, reflectionIssue.message);
          break;
        }
        const objectId = typeof citation.anonymousObjectId === "string" ? citation.anonymousObjectId : "";
        const ownReflectionIds = new Set(
          Array.isArray(reflections.body) ? reflections.body.map(reflectionIdOf).filter(Boolean) : [],
        );
        const bareObjectId = objectId.replace(/^reflection:/, "");
        if (objectId && foreignIds.has(bareObjectId) && !ownReflectionIds.has(bareObjectId)) {
          push(issues, "foreign_ref", "別学生の考察IDは評価根拠に使えません。");
          break;
        }
        const excerpt = typeof citation.excerpt === "string" ? citation.excerpt : "";
        if (excerpt && !citationExcerptFound(excerpt, ownBlob)) {
          push(issues, "missing_ref", "引用が本人の提出資料にありません。");
          break;
        }
      }
    }
    if (
      form3HasEvaluableStudentWriting(form3) &&
      isRecord(item.form3) &&
      item.form3.status === "unevaluable"
    ) {
      push(issues, "form3_materials", "様式3に学生記述があるため、Final欄が空でも評価不能にはできません。");
    }
    if (form3 != null) {
      const projected = projectForm3EvaluationMaterials(form3, material?.relatedDiagram);
      if (projected.policyVersion !== "2026.6" || projected.sourceRevision !== "lecture-cards.1") {
        push(issues, "version_mismatch", "様式3の評価版が現行の 2026.6 / lecture-cards.1 と一致しません。");
      }
      const allowed = projected.lectureEvidence
        ? lectureForm3Ids(projected.lectureEvidence)
        : new Set<string>();
      const missing = new Set((projected.lectureEvidence?.missing ?? []).map((row) => row.sourceId));
      const diagramRefs = collectDiagramRefs(item);
      const citedForm3 = [
        ...collectForm3CitationIds(item.form3),
        ...diagramRefs.form3Refs.filter((ref) => !FORM3_PATTERN_REF_KEYS.has(ref)),
      ];
      for (const ref of citedForm3) {
        if (missing.has(ref)) {
          push(issues, "missing_ref", "欠損した様式3参照は評価根拠に使えません。");
          break;
        }
        if (projected.provenance !== "lecture_cards") continue;
        if (allowed.has(ref)) continue;
        push(issues, "foreign_ref", "この提出の様式3にない根拠IDがあります。");
        break;
      }
      if (projected.provenance === "lecture_cards" && projected.lectureEvidence) {
        try {
          checkLectureReferences(
            {
              mode: "lecture",
              informationCards: projected.lectureEvidence.informationCards,
              assessmentCards: projected.lectureEvidence.assessmentCards,
              archivedInformationCards: projected.lectureEvidence.archivedInformationCards,
              archivedAssessmentCards: projected.lectureEvidence.archivedAssessmentCards,
              diagramInformationRefs: diagramInformationRefsFromUnknown(material?.relatedDiagram),
            },
            citedForm3.filter((ref) => allowed.has(ref)),
            (projected.lectureEvidence.missing).map((row) => ({
              owner: row.owner,
              sourceId: row.sourceId,
              impact: "欠損参照は評価根拠に使わず、教員確認へ回す。",
            })),
          );
        } catch (error) {
          const code = error instanceof Error ? error.message : "evidence_not_in_snapshot";
          if (code === "evidence_not_in_snapshot") {
            push(issues, "foreign_ref", "この提出の様式3にない根拠IDがあります。");
          }
        }
      }
      if (material?.relatedDiagram != null && isRecord(item.relatedDiagram) && item.relatedDiagram.status === "saved") {
        const ids = diagramIds(material.relatedDiagram);
        if (diagramRefs.cardIds.some((cardId) => !ids.cards.has(cardId))) {
          push(issues, "foreign_ref", "この提出の関連図にないカードIDがあります。");
        }
        if (diagramRefs.connectionIds.some((connectionId) => !ids.connections.has(connectionId))) {
          push(issues, "foreign_ref", "この提出の関連図にない関連線IDがあります。");
        }
        const allowedSummative = new Set([...allowed, ...ids.cards, ...ids.connections]);
        for (const ref of collectForm3CitationIds(item.summativeProposal)) {
          if (missing.has(ref)) {
            push(issues, "missing_ref", "欠損した様式3参照は評価根拠に使えません。");
            break;
          }
          if (!allowedSummative.has(ref)) {
            push(issues, "foreign_ref", "この提出の資料にない根拠IDがあります。");
            break;
          }
        }
      }
    }
    accepted.push({ ...item, autoFinalize: false, autoReturn: false, unsubmittedPenalty: false });
  }
  if (input.coverage === "complete") {
    for (const id of input.expectedIds) {
      if (!seen.has(id)) {
        push(issues, "missing", "評価結果が足りません。");
        break;
      }
    }
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, results: accepted };
}

