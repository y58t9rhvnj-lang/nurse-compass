/**
 * Combined final evaluation package for submitted students and one
 * teacher-captured unsubmitted student. Scores stay in their existing
 * rubrics. Missing work is not a zero, and being unsubmitted is not a penalty.
 */

import { createHash } from "crypto";
import { ASSESSMENT_RUBRIC_KEYS } from "@/lib/v2/assessment/assessmentRubric";
import { AI_EVAL_FORM2_COMPASS_POLICY_VERSION, AI_EVAL_FORM3_COMPASS_POLICY_VERSION, AI_EVAL_RUBRIC_VERSION } from "@/lib/v2/assessment/aiEvaluationVersions";
import { RELATED_DIAGRAM_AI_DIMENSION_KEYS } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiResultValidate";
import { RELATED_DIAGRAM_AI_POLICY_VERSION, RELATED_DIAGRAM_AI_RUBRIC_VERSION } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVersions";
import { maskObviousPiiInText } from "@/lib/v2/assessment/aiExportAnonymize";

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
  "patientName",
  "patient_name",
  "studentRef",
  "submittedAt",
]);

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
};

export function anonymousEvalId(secret: string, targetKey: string): string {
  return `eval_${createHash("sha256").update(`${secret}|${targetKey}`).digest("hex").slice(0, 16)}`;
}

export const FINAL_COMBINED_AI_PROMPT = [
  "最終提出の学習内容を、既存の基準のまま別々に見てください。",
  `様式2は compass policy ${AI_EVAL_FORM2_COMPASS_POLICY_VERSION}、rubric ${AI_EVAL_RUBRIC_VERSION}。`,
  `様式3は compass policy ${AI_EVAL_FORM3_COMPASS_POLICY_VERSION}、rubric ${AI_EVAL_RUBRIC_VERSION}。`,
  `関連図は policy ${RELATED_DIAGRAM_AI_POLICY_VERSION}、rubric ${RELATED_DIAGRAM_AI_RUBRIC_VERSION}。`,
  "関連図は4軸の状態（established / partial / weak など）で書き、1〜5点へ変換しない。",
  `最終総括の候補は既存の観点だけを使う: ${ASSESSMENT_RUBRIC_KEYS.join(", ")}。`,
  "観点を合計しない。重みを新しく作らない。総合点を出さない。",
  "未保存の資料は not_saved とし、0点にしない。",
  "未提出であること自体では減点しない。提出の有無と到達度は分けて書く。",
  "教員評価、正解、模範解答は入力にない。補わない。",
  "autoFinalize、autoReturn、unsubmittedPenalty は false。",
  "この結果は教員が確認する候補であり、確定や返却はしない。",
].join("\n");

export function finalCombinedAiResultSchema(): Record<string, unknown> {
  return {
    anonymousEvalId: "eval_…",
    autoFinalize: false,
    autoReturn: false,
    unsubmittedPenalty: false,
    form2: { status: "saved | not_saved", rationale: "string", scores: null },
    form3: { status: "saved | not_saved", rationale: "string", scores: null },
    relatedDiagram: {
      status: "saved | not_saved",
      dimensionFindings: RELATED_DIAGRAM_AI_DIMENSION_KEYS.map((key) => ({
        key,
        status: "string",
        reason: "string",
      })),
    },
    continuity: { rationale: "様式2・様式3・関連図の思考の連続性。点数は付けない。" },
    summativeProposal: {
      rationale: "既存観点の候補。合計点は付けない。",
      rubric: Object.fromEntries(ASSESSMENT_RUBRIC_KEYS.map((key) => [key, null])),
    },
  };
}

function redactText(value: string, secrets: string[]): string {
  let next = maskObviousPiiInText(value);
  for (const secret of secrets) {
    const trimmed = secret.trim();
    if (trimmed.length < 2) continue;
    next = next.split(trimmed).join("[REDACTED]");
  }
  return next;
}

function sanitize(value: unknown, secrets: string[]): unknown {
  if (typeof value === "string") return redactText(value, secrets);
  if (Array.isArray(value)) return value.map((item) => sanitize(item, secrets));
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    if (IDENTITY_KEYS.has(key)) continue;
    out[key] = sanitize(child, secrets);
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
  return {
    kind: "final_combined_evaluation",
    externalSend: false,
    prompt: FINAL_COMBINED_AI_PROMPT,
    resultSchema: finalCombinedAiResultSchema(),
    students: materials.map((material) => ({
      anonymousEvalId: material.anonymousEvalId,
      source: material.source,
      label: material.source === "unsubmitted_teacher_capture"
        ? "教員取得・未提出者評価資料"
        : "提出済み評価資料",
      form2: artifact(material.form2, material.redact),
      form3: artifact(material.form3, material.redact),
      informationCards: artifact(material.informationCards, material.redact),
      evidence: artifact(material.evidenceLinks, material.redact),
      patientUnderstanding: artifact(material.patientUnderstanding, material.redact),
      relatedDiagram: artifact(material.relatedDiagram, material.redact),
    })),
  };
}

export function scanAnonymizedText(text: string, secrets: string[]): {
  knownIdentity: number;
  email: number;
  phone: number;
  labeledStudentId: number;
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
  };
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

function sectionHasScores(section: unknown): boolean {
  if (!section || typeof section !== "object") return false;
  const scores = (section as { scores?: unknown }).scores;
  return scores != null && JSON.stringify(scores) !== "{}" && JSON.stringify(scores) !== "[]";
}

export function validateFinalCombinedAiResults(input: {
  results: unknown;
  expectedIds: string[];
  coverage: "complete" | "partial";
}): { ok: true; results: Array<Record<string, unknown>> } | { ok: false; issues: CombinedAiIssue[] } {
  const issues: CombinedAiIssue[] = [];
  if (!Array.isArray(input.results)) {
    return { ok: false, issues: [{ code: "validation", message: "結果は配列である必要があります。" }] };
  }
  const seen = new Set<string>();
  const expected = new Set(input.expectedIds);
  const accepted: Array<Record<string, unknown>> = [];
  for (const item of input.results) {
    if (!item || typeof item !== "object") {
      issues.push({ code: "validation", message: "結果の形式を確認できません。" });
      continue;
    }
    const row = item as Record<string, unknown>;
    const id = typeof row.anonymousEvalId === "string" ? row.anonymousEvalId : "";
    if (!id || !expected.has(id)) {
      issues.push({ code: "unknown_id", message: "対象外の評価IDがあります。" });
      continue;
    }
    if (seen.has(id)) {
      issues.push({ code: "duplicate", message: "同じ評価IDが重複しています。" });
      continue;
    }
    seen.add(id);
    if (row.autoFinalize === true || row.autoReturn === true || row.unsubmittedPenalty === true) {
      issues.push({ code: "forbidden_decision", message: "自動確定、自動返却、未提出による減点は受け取れません。" });
    }
    if (row.totalScore != null || row.weight != null) {
      issues.push({ code: "weight", message: "合計点や重みは受け取りません。" });
    }
    for (const key of ["form3", "relatedDiagram"] as const) {
      const section = row[key] as { status?: string } | undefined;
      if (section?.status === "not_saved" && sectionHasScores(section)) {
        issues.push({ code: "not_saved_score", message: "未保存の資料に点数は付けられません。" });
      }
    }
    accepted.push({ ...row, autoFinalize: false, autoReturn: false, unsubmittedPenalty: false });
  }
  if (input.coverage === "complete") {
    for (const id of input.expectedIds) {
      if (!seen.has(id)) {
        issues.push({ code: "missing", message: "評価結果が足りません。" });
        break;
      }
    }
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, results: accepted };
}
