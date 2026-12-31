/**
 * Combined final evaluation package for submitted students and one
 * teacher-captured unsubmitted student. Scores stay in their existing
 * rubrics. Missing work is not a zero, and being unsubmitted is not a penalty.
 */

import { createHash } from "crypto";
import resultSchema from "@/docs/version2/ai/schemas/final-combined-ai-result.schema.json";
import { ASSESSMENT_RUBRIC_KEYS, ASSESSMENT_RUBRIC_LABELS } from "@/lib/v2/assessment/assessmentRubric";
import { AI_EVAL_FORM2_COMPASS_POLICY_VERSION, AI_EVAL_FORM3_COMPASS_POLICY_VERSION, AI_EVAL_RUBRIC_VERSION } from "@/lib/v2/assessment/aiEvaluationVersions";
import { DIMENSION_STATUSES, RELATED_DIAGRAM_AI_DIMENSION_KEYS } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiResultValidate";
import { RELATED_DIAGRAM_AI_POLICY_VERSION, RELATED_DIAGRAM_AI_RUBRIC_VERSION } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVersions";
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
  patientUnderstanding: unknown | null;
  relatedDiagram: unknown | null;
  redact: string[];
  patientName?: string | null;
};

export function anonymousEvalId(secret: string, targetKey: string): string {
  return `eval_${createHash("sha256").update(`${secret}|${targetKey}`).digest("hex").slice(0, 16)}`;
}

export const FINAL_COMBINED_AI_PROMPT = [
  "最終提出の学習内容を、既存の基準のまま別々に見てください。",
  `様式2は compass policy ${AI_EVAL_FORM2_COMPASS_POLICY_VERSION}、rubric ${AI_EVAL_RUBRIC_VERSION}。`,
  `様式3は compass policy ${AI_EVAL_FORM3_COMPASS_POLICY_VERSION}、rubric ${AI_EVAL_RUBRIC_VERSION}。`,
  `関連図は policy ${RELATED_DIAGRAM_AI_POLICY_VERSION}、rubric ${RELATED_DIAGRAM_AI_RUBRIC_VERSION}。`,
  `様式2と様式3は、既存の7観点 ${ASSESSMENT_RUBRIC_KEYS.join(", ")} ごとに score（1〜5）と rationale と citations を書く。`,
  "根拠が足りない観点は score を null にし、rationale にその理由を書く。0は使わない。",
  "様式3の主評価資料は informationCards と assessmentCards です。evidenceInformationIds で選ばれた根拠と interpretation を読み、情報カードから根拠、解釈、分析、予測、必要な看護への思考過程を確認してください。",
  "finalForm、classification、needMoreInformation は現行講義版の必須資料ではありません。これらの空欄だけで減点したり、様式3を unevaluable にしたりしないでください。",
  "旧形式でカードが無く finalForm に学生記述がある場合は、互換として Final を読んでください。カードがある場合は Final が空でもカードを読んでください。",
  "情報量、文字数、カード枚数、専門用語の多さでは評価しないでください。全11パターンに同じ深度を要求しないでください。医学知識の豊富さだけで評価しないでください。",
  "患者固有の情報に基づく解釈を重視してください。根拠を選択しているだけで高評価にしないでください。根拠と解釈の意味的な整合性を確認してください。",
  "専門用語が少なくても思考が成立していれば評価してください。学生が記述していない内容を補完しないでください。評価資料から確認できないことと能力不足を区別してください。",
  "不足情報への気づきは、専用欄の有無ではなく、実際の記述から確認できる範囲で評価してください。",
  "思考の連続性は、様式2の患者理解、様式3の情報整理・根拠・解釈、関連図のパターンを越えた統合、患者理解の深化・更新、看護問題の焦点化と優先順位の順で確認してください。連続性に点数は付けません。",
  "関連図の4軸は form3_visualization, cross_pattern_integration, understanding_update, nursing_focus の状態だけを書く。",
  "この4軸に点数を付けない。教員のRD-1〜4とは別の軸なので、番号で対応させない。",
  "関連図の level は総合到達の1〜5であり、4軸の点数化ではない。根拠が足りなければ level を null、reviewStatus を REQUIRED にする。",
  "関連図には判定理由、cardIds、connectionIds、form3Refs、reviewStatus、teacherCheckItems を残す。",
  "様式3の情報カード参照が欠損していても、欠損自体では減点しないでください。使えない参照は評価根拠にせず、影響を teacherCheckItems に残してください。",
  "関連図の様式3参照は、sourceType が form3_information_card なら情報カードID、form3_assessment ならアセスメントカードIDとして、その提出 snapshot 内だけを照合してください。",
  "アーカイブ済みカードは現行の主評価資料へ戻さないでください。提出 snapshot に残っている場合だけ、過去の思考過程を確認する参考資料として区別してください。",
  "様式3の資料選択版は lecture-cards.1 です。形式は提出時の保存形式で決め、空欄や schemaVersion だけで決めないでください。不明な場合は教員確認へ回してください。",
  "図全体で看護問題を特定できない場合、問題の記載がないことを確認できれば nursing_focus は not_applicable です。記載があり焦点化の根拠が弱い場合は weak 等を用います。構造欠損で判別できなければ教員確認です。",
  "Level 5を提案する場合、Level 4の根拠に加えて、以前の理解、更新した理解、変化を示す証拠を記してください。既出の情報をつないだだけで更新を説明できない場合は、Level 5と断定しないでください。",
  "評価対象の記述が存在し到達していないことを具体的に示せる場合に限り1を提案してください。単に資料から確認できない場合は該当観点を null とし理由を示してください。",
  "最終総括も同じ7観点を使う。根拠がある観点だけ score を置く。足りない観点は null と理由にする。",
  "観点を合計しない。重みを新しく作らない。総合点を出さない。",
  "保存されていない資料は status を unevaluable にし、点数も推測も書かない。",
  "未提出であること自体では減点しない。提出の有無と到達度は分けて書く。",
  "結果ファイルは exportId と results を持つ。教員評価、正解、模範解答は入力にない。補わない。",
  "autoFinalize、autoReturn、unsubmittedPenalty は false。",
  "この結果は教員が確認する候補であり、確定や返却はしない。",
].join("\n");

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

export function buildFinalCombinedAiDocument(materials: CombinedEvaluationMaterial[]) {
  const cohortNames = cohortPatientNames(materials);
  return {
    kind: "final_combined_evaluation",
    externalSend: false,
    prompt: FINAL_COMBINED_AI_PROMPT,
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
        patientUnderstanding: artifact(material.patientUnderstanding, secrets),
        relatedDiagram: artifact(material.relatedDiagram, secrets),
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

export function readFinalCombinedAiImport(input: unknown): { exportId: string; results: unknown } | { ok: false; issues: CombinedAiIssue[] } {
  if (!isRecord(input) || typeof input.exportId !== "string" || input.exportId.length === 0 || !Array.isArray(input.results)) {
    return { ok: false, issues: [{ code: "envelope", message: "結果は exportId と results を含む必要があります。" }] };
  }
  return { exportId: input.exportId, results: input.results };
}

function citationIds(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item)) return [];
    const ids: string[] = [];
    if (typeof item.anonymousObjectId === "string" && item.anonymousObjectId) ids.push(item.anonymousObjectId);
    return ids;
  });
}

function collectForm3CitationIds(section: unknown): string[] {
  if (!isRecord(section) || !Array.isArray(section.items)) return [];
  return section.items.flatMap((item) => (isRecord(item) ? citationIds(item.citations) : []));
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
  materialsByAnonymousId?: Record<string, { form3?: unknown; relatedDiagram?: unknown }>;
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

