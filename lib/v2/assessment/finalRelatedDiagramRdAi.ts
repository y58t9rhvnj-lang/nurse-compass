/**
 * Additional RD-1..4 AI candidates for final related diagrams.
 * Reuses relatedDiagramRubric.ts. Does not convert qualitative 4-axis findings
 * and does not derive item scores from overall Level.
 */

import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS,
  RELATED_DIAGRAM_RUBRIC_LABELS,
  type RelatedDiagramDiagnosticKey,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import { studentFacingReason } from "./studentCommentDraft";

export const FINAL_RD_ITEM_AI_KIND = "final_related_diagram_rd_items" as const;
export const FINAL_RD_ITEM_AI_SCHEMA_VERSION = 1 as const;

export type FinalRdItemAiIssue = { code: string; message: string; path?: string };

export type FinalRdItemAiCitation = {
  cardIds: string[];
  connectionIds: string[];
  form3Refs: string[];
};

export type FinalRdItemAiEvaluation = {
  rubricKey: RelatedDiagramDiagnosticKey;
  score: number | null;
  rationale: string;
  evidence: string;
  cardIds: string[];
  connectionIds: string[];
  form3Refs: string[];
  teacherCheckItems: string[];
  studentReason: string;
};

export type FinalRdItemAiNormalized = {
  kind: typeof FINAL_RD_ITEM_AI_KIND;
  schemaVersion: typeof FINAL_RD_ITEM_AI_SCHEMA_VERSION;
  anonymousEvalId: string;
  status: "saved" | "unevaluable";
  unevaluableReason: string | null;
  items: FinalRdItemAiEvaluation[];
  existingLevel: number | null;
  teacherCheckItems: string[];
};

export type FinalRdItemAiValidation = {
  ok: boolean;
  errors: FinalRdItemAiIssue[];
  normalized: FinalRdItemAiNormalized | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function issue(code: string, message: string, path?: string): FinalRdItemAiIssue {
  return path ? { code, message, path } : { code, message };
}

function readScore(raw: unknown): number | null | undefined {
  if (raw === null) return null;
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 1 && raw <= 5) return raw;
  return undefined;
}

function readStringList(raw: unknown, path: string, errors: FinalRdItemAiIssue[]): string[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    errors.push(issue("invalid_list", "配列である必要があります。", path));
    return [];
  }
  const out: string[] = [];
  raw.forEach((value, index) => {
    if (typeof value !== "string" || !value.trim()) {
      errors.push(issue("invalid_list", "文字列IDが不正です。", `${path}[${index}]`));
      return;
    }
    out.push(value.trim());
  });
  return out;
}

function clip(raw: unknown, max = 2000): string {
  return typeof raw === "string" ? raw.trim().slice(0, max) : "";
}

export function emptyRdItemRationales(): Record<RelatedDiagramDiagnosticKey, string> {
  return {
    rd1_form3_continuity: "",
    rd2_relation_validity: "",
    rd3_cross_pattern_integration: "",
    rd4_nursing_problem_focus: "",
  };
}

export function parseRdItemRationales(raw: unknown): Record<RelatedDiagramDiagnosticKey, string> {
  const out = emptyRdItemRationales();
  if (!isRecord(raw)) return out;
  for (const key of RELATED_DIAGRAM_DIAGNOSTIC_KEYS) {
    out[key] = typeof raw[key] === "string" ? raw[key] : "";
  }
  return out;
}

export function relatedDiagramLevelConsistencyNotes(input: {
  existingLevel: number | null;
  scores: Partial<Record<RelatedDiagramDiagnosticKey, number | null>>;
}): string[] {
  const notes: string[] = [];
  const rd3 = input.scores.rd3_cross_pattern_integration ?? null;
  const rd4 = input.scores.rd4_nursing_problem_focus ?? null;
  if (typeof input.existingLevel === "number" && input.existingLevel >= 4) {
    if (typeof rd3 === "number" && rd3 < 3) {
      notes.push("既存の総合到達Levelが4以上ですが、追加評価のRD-3が3未満です。Levelは自動修正しません。");
    }
    if (typeof rd4 === "number" && rd4 < 3) {
      notes.push("既存の総合到達Levelが4以上ですが、追加評価のRD-4が3未満です。Levelは自動修正しません。");
    }
  }
  if (typeof input.existingLevel === "number" && input.existingLevel <= 2) {
    if (typeof rd3 === "number" && rd3 >= 4 && typeof rd4 === "number" && rd4 >= 4) {
      notes.push("既存の総合到達Levelが2以下ですが、追加評価のRD-3とRD-4がともに4以上です。Levelは自動修正しません。");
    }
  }
  return notes;
}

export function studentFacingRdReason(rationale: string): string {
  return studentFacingReason(rationale, "related_diagram");
}

export function validateFinalRelatedDiagramRdAiResult(input: {
  source: unknown;
  expectedAnonymousEvalId?: string | null;
  existingLevel?: number | null;
  diagramSaved: boolean;
}): FinalRdItemAiValidation {
  const errors: FinalRdItemAiIssue[] = [];
  const raw = input.source;
  if (!isRecord(raw)) {
    return { ok: false, errors: [issue("invalid_json", "結果はオブジェクトである必要があります。")], normalized: null };
  }
  if (raw.kind !== FINAL_RD_ITEM_AI_KIND) {
    errors.push(issue("kind", "kind は final_related_diagram_rd_items です。", "kind"));
  }
  if (raw.schemaVersion !== FINAL_RD_ITEM_AI_SCHEMA_VERSION) {
    errors.push(issue("schema", "schemaVersion が一致しません。", "schemaVersion"));
  }
  const anonymousEvalId = typeof raw.anonymousEvalId === "string" ? raw.anonymousEvalId.trim() : "";
  if (!anonymousEvalId) {
    errors.push(issue("anonymous", "anonymousEvalId がありません。", "anonymousEvalId"));
  }
  if (input.expectedAnonymousEvalId && anonymousEvalId && anonymousEvalId !== input.expectedAnonymousEvalId) {
    errors.push(issue("identity", "anonymousEvalId が対象者と一致しません。", "anonymousEvalId"));
  }
  if ("dimensionFindings" in raw || "level" in raw) {
    errors.push(issue("original_fields", "既存の定性4軸や総合到達Levelをこの追加結果へ混ぜられません。"));
  }

  if (!input.diagramSaved) {
    if (raw.status !== "unevaluable") {
      errors.push(issue("unevaluable", "関連図未保存は評価不能にしてください。", "status"));
    }
    const reason = clip(raw.unevaluableReason);
    if (!reason) errors.push(issue("unevaluable", "評価不能の理由がありません。", "unevaluableReason"));
    if (Array.isArray(raw.items) && raw.items.length > 0) {
      errors.push(issue("unevaluable", "評価不能の結果にRD点数を含められません。", "items"));
    }
    const normalized: FinalRdItemAiNormalized | null = errors.length
      ? null
      : {
          kind: FINAL_RD_ITEM_AI_KIND,
          schemaVersion: FINAL_RD_ITEM_AI_SCHEMA_VERSION,
          anonymousEvalId,
          status: "unevaluable",
          unevaluableReason: reason,
          items: [],
          existingLevel: input.existingLevel ?? null,
          teacherCheckItems: [],
        };
    return { ok: errors.length === 0, errors, normalized };
  }

  if (raw.status !== "saved") {
    errors.push(issue("status", "保存済み関連図は saved です。", "status"));
  }
  if (!Array.isArray(raw.items) || raw.items.length !== RELATED_DIAGRAM_DIAGNOSTIC_KEYS.length) {
    errors.push(issue("items", "RD-1〜4の4項目が必要です。", "items"));
  }

  const seen = new Set<string>();
  const items: FinalRdItemAiEvaluation[] = [];
  for (const [index, row] of (Array.isArray(raw.items) ? raw.items : []).entries()) {
    const path = `items[${index}]`;
    if (!isRecord(row)) {
      errors.push(issue("item", "項目の形式が不正です。", path));
      continue;
    }
    const key = row.rubricKey;
    if (typeof key !== "string" || !(RELATED_DIAGRAM_DIAGNOSTIC_KEYS as readonly string[]).includes(key)) {
      errors.push(issue("rubric", "既存のRD-1〜4以外の項目は使えません。", `${path}.rubricKey`));
      continue;
    }
    if (seen.has(key)) {
      errors.push(issue("duplicate", "RD項目が重複しています。", `${path}.rubricKey`));
      continue;
    }
    seen.add(key);
    const score = readScore(row.score);
    if (score === undefined) {
      errors.push(issue("score", "点数は1〜5、または資料から確認できない場合の null です。", `${path}.score`));
    }
    const rationale = clip(row.rationale);
    if (!rationale) errors.push(issue("rationale", "判定理由がありません。", `${path}.rationale`));
    const evidence = clip(row.evidence);
    if (score != null && !evidence) {
      errors.push(issue("evidence", "点数がある項目には具体的な根拠が必要です。", `${path}.evidence`));
    }
    const cardIds = readStringList(row.cardIds, `${path}.cardIds`, errors);
    const connectionIds = readStringList(row.connectionIds, `${path}.connectionIds`, errors);
    const form3Refs = readStringList(row.form3Refs, `${path}.form3Refs`, errors);
    const teacherCheckItems = readStringList(row.teacherCheckItems, `${path}.teacherCheckItems`, errors);
    const studentReason = clip(row.studentReason) || studentFacingRdReason(rationale);
    items.push({
      rubricKey: key as RelatedDiagramDiagnosticKey,
      score: score ?? null,
      rationale,
      evidence,
      cardIds,
      connectionIds,
      form3Refs,
      teacherCheckItems,
      studentReason,
    });
  }
  for (const key of RELATED_DIAGRAM_DIAGNOSTIC_KEYS) {
    if (!seen.has(key)) errors.push(issue("missing_item", `${RELATED_DIAGRAM_RUBRIC_LABELS[key]} がありません。`, "items"));
  }

  const scores = Object.fromEntries(items.map((item) => [item.rubricKey, item.score])) as Partial<
    Record<RelatedDiagramDiagnosticKey, number | null>
  >;
  const teacherCheckItems = [
    ...readStringList(raw.teacherCheckItems, "teacherCheckItems", errors),
    ...relatedDiagramLevelConsistencyNotes({
      existingLevel: input.existingLevel ?? readScore(raw.existingLevel) ?? null,
      scores,
    }),
  ];

  const normalized: FinalRdItemAiNormalized | null = errors.length
    ? null
    : {
        kind: FINAL_RD_ITEM_AI_KIND,
        schemaVersion: FINAL_RD_ITEM_AI_SCHEMA_VERSION,
        anonymousEvalId,
        status: "saved",
        unevaluableReason: null,
        items,
        existingLevel: input.existingLevel ?? readScore(raw.existingLevel) ?? null,
        teacherCheckItems,
      };
  return { ok: errors.length === 0, errors, normalized };
}

export function matchFinalRdItemAiTarget(input: {
  anonymousEvalId: string;
  stagingAnonymousEvalId: string | null;
  diagramSaved: boolean;
}): { ok: true } | { ok: false; message: string } {
  if (!input.stagingAnonymousEvalId) {
    return { ok: false, message: "既存AI原本の匿名IDと照合できません。" };
  }
  if (input.anonymousEvalId !== input.stagingAnonymousEvalId) {
    return { ok: false, message: "匿名IDが既存AI原本と一致しません。" };
  }
  return { ok: true };
}

export function validateFinalRdItemAiImportPack(input: {
  source: unknown;
  targets: Array<{
    anonymousEvalId: string;
    diagramSaved: boolean;
    existingLevel: number | null;
  }>;
}): {
  ok: boolean;
  errors: FinalRdItemAiIssue[];
  normalized: FinalRdItemAiNormalized[];
} {
  const errors: FinalRdItemAiIssue[] = [];
  const raw = input.source;
  const rows = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw.results)
      ? raw.results
      : null;
  if (!rows) {
    return { ok: false, errors: [issue("invalid_json", "結果は配列、または results 配列である必要があります。")], normalized: [] };
  }
  const byId = new Map(input.targets.map((row) => [row.anonymousEvalId, row]));
  const seen = new Set<string>();
  const normalized: FinalRdItemAiNormalized[] = [];
  rows.forEach((row, index) => {
    const anonymousEvalId = isRecord(row) && typeof row.anonymousEvalId === "string" ? row.anonymousEvalId.trim() : "";
    const target = anonymousEvalId ? byId.get(anonymousEvalId) : undefined;
    if (!target) {
      errors.push(issue("identity", "既存AI原本と照合できない匿名IDです。", `results[${index}].anonymousEvalId`));
      return;
    }
    if (seen.has(anonymousEvalId)) {
      errors.push(issue("duplicate", "匿名IDが重複しています。", `results[${index}].anonymousEvalId`));
      return;
    }
    seen.add(anonymousEvalId);
    const matched = matchFinalRdItemAiTarget({
      anonymousEvalId,
      stagingAnonymousEvalId: target.anonymousEvalId,
      diagramSaved: target.diagramSaved,
    });
    if (!matched.ok) {
      errors.push(issue("identity", matched.message, `results[${index}].anonymousEvalId`));
      return;
    }
    const parsed = validateFinalRelatedDiagramRdAiResult({
      source: row,
      expectedAnonymousEvalId: target.anonymousEvalId,
      existingLevel: target.existingLevel,
      diagramSaved: target.diagramSaved,
    });
    if (!parsed.ok || !parsed.normalized) {
      parsed.errors.forEach((error) => errors.push({ ...error, path: error.path ? `results[${index}].${error.path}` : `results[${index}]` }));
      return;
    }
    normalized.push(parsed.normalized);
  });
  for (const target of input.targets) {
    if (!seen.has(target.anonymousEvalId)) {
      errors.push(issue("missing_target", "対象者の追加評価結果がありません。", target.anonymousEvalId));
    }
  }
  return { ok: errors.length === 0, errors, normalized };
}

export const FINAL_RD_ITEM_AI_CRITERIA = RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS;
