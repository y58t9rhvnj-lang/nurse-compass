/**
 * Related-diagram AI adopt planning.
 * Import never writes the teacher review. Adopt writes only selected fields.
 * Empty-fill vs replace are distinct. Replace requires explicit confirmation.
 * teacher_observation is never copied to private_note.
 */

import {
  emptyRelatedDiagramRubricScores,
  parseRelatedDiagramRubricScores,
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  sanitizeRelatedDiagramComment,
  type RelatedDiagramDiagnosticKey,
  type RelatedDiagramRubricScores,
} from "../relatedDiagramRubric";
import { isRelatedDiagramReviewCurrentlyReturned } from "../relatedDiagramReviewDecision";
import type { RelatedDiagramAiNormalizedResult } from "./relatedDiagramAiResultValidate";

export const RELATED_DIAGRAM_AI_ADOPT_KEYS = [
  ...RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  "overall_level",
  "overall_comment",
  "strengths_comment",
  "next_steps_comment",
  "missing_information_comment",
] as const;

export type RelatedDiagramAiAdoptKey =
  (typeof RELATED_DIAGRAM_AI_ADOPT_KEYS)[number];

export type RelatedDiagramAiAdoptMode = "fill_empty" | "replace";

export type RelatedDiagramAiAdoptChange = {
  key: RelatedDiagramAiAdoptKey;
  mode: RelatedDiagramAiAdoptMode;
  before: string | number | null;
  after: string | number | null;
};

export type RelatedDiagramAiDraftView = {
  status: "draft" | "completed";
  updatedAt: string;
  returnedAt: string | null;
  returnRevokedAt: string | null;
  rubricScores: RelatedDiagramRubricScores;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
};

export type RelatedDiagramAiPendingReplacement = {
  key: RelatedDiagramAiAdoptKey;
  current: string | number | null;
  proposed: string | number | null;
};

function isAdoptKey(value: string): value is RelatedDiagramAiAdoptKey {
  return (RELATED_DIAGRAM_AI_ADOPT_KEYS as readonly string[]).includes(value);
}

function isEmptyScore(value: number | null | undefined): boolean {
  return value == null;
}

function isEmptyComment(value: string | null | undefined): boolean {
  return !String(value ?? "").trim();
}

export function proposedValueForAdoptKey(
  key: RelatedDiagramAiAdoptKey,
  result: Pick<
    RelatedDiagramAiNormalizedResult,
    "scores" | "overallLevel" | "studentFeedbackDraft" | "teacherSummary"
  >,
): string | number | null {
  if (key === "overall_level") return result.overallLevel;
  if (key === "overall_comment") {
    const drafted = result.studentFeedbackDraft.overallComment.trim();
    return drafted ? result.studentFeedbackDraft.overallComment : result.teacherSummary;
  }
  if (key === "strengths_comment") return result.studentFeedbackDraft.strengths;
  if (key === "next_steps_comment") return result.studentFeedbackDraft.nextSteps;
  if (key === "missing_information_comment") {
    return result.studentFeedbackDraft.missingInformation;
  }
  return result.scores[key] ?? null;
}

export function currentValueForAdoptKey(
  key: RelatedDiagramAiAdoptKey,
  draft: RelatedDiagramAiDraftView,
): string | number | null {
  if (key === "overall_level") return draft.rubricScores.overall_level ?? null;
  if (key === "overall_comment") return draft.overallComment;
  if (key === "strengths_comment") return draft.strengthsComment;
  if (key === "next_steps_comment") return draft.nextStepsComment;
  if (key === "missing_information_comment") {
    return draft.missingInformationComment;
  }
  return draft.rubricScores[key] ?? null;
}

function valuesEqual(
  a: string | number | null,
  b: string | number | null,
): boolean {
  if (typeof a === "string" || typeof b === "string") {
    return String(a ?? "").trim() === String(b ?? "").trim();
  }
  return a === b;
}

export function classifyRelatedDiagramAiAdopt(input: {
  key: RelatedDiagramAiAdoptKey;
  current: string | number | null;
  proposed: string | number | null;
}): RelatedDiagramAiAdoptMode | "same" | "empty_proposal" {
  if (input.proposed == null || (typeof input.proposed === "string" && !input.proposed.trim())) {
    return "empty_proposal";
  }
  const empty =
    typeof input.current === "number"
      ? isEmptyScore(input.current)
      : isEmptyComment(String(input.current ?? ""));
  if (empty) return "fill_empty";
  if (valuesEqual(input.current, input.proposed)) return "same";
  return "replace";
}

export function planRelatedDiagramAiAdoption(input: {
  draft: RelatedDiagramAiDraftView | null;
  baseUpdatedAt: string | null;
  selectedKeys: string[];
  confirmReplacements: string[];
  result: RelatedDiagramAiNormalizedResult;
}):
  | {
      ok: true;
      nextScores: RelatedDiagramRubricScores;
      nextComments: {
        overallComment: string;
        strengthsComment: string;
        nextStepsComment: string;
        missingInformationComment: string;
        privateNote: string;
      };
      changes: RelatedDiagramAiAdoptChange[];
    }
  | {
      ok: false;
      kind: string;
      message: string;
      pendingReplacements?: RelatedDiagramAiPendingReplacement[];
    } {
  const selected = [...new Set(input.selectedKeys)].filter(isAdoptKey);
  if (selected.length === 0) {
    return {
      ok: false,
      kind: "empty_adoption",
      message: "採用する項目を選択してください。",
    };
  }

  if (input.draft) {
    if (input.draft.status === "completed") {
      return {
        ok: false,
        kind: "review_completed",
        message: "確定済みの評価には採用できません。",
      };
    }
    if (isRelatedDiagramReviewCurrentlyReturned(input.draft)) {
      return {
        ok: false,
        kind: "review_returned",
        message: "公開中の評価には採用できません。",
      };
    }
    if (
      input.draft.updatedAt &&
      input.draft.updatedAt !== (input.baseUpdatedAt ?? "")
    ) {
      return {
        ok: false,
        kind: "conflict",
        message:
          "別の画面でこの評価が更新されています。再読み込みして内容を確認してください。",
      };
    }
  }

  const confirmed = new Set(
    input.confirmReplacements.filter(isAdoptKey),
  );
  const draft: RelatedDiagramAiDraftView = input.draft ?? {
    status: "draft",
    updatedAt: input.baseUpdatedAt ?? "",
    returnedAt: null,
    returnRevokedAt: null,
    rubricScores: emptyRelatedDiagramRubricScores(),
    overallComment: "",
    strengthsComment: "",
    nextStepsComment: "",
    missingInformationComment: "",
    privateNote: "",
  };

  const nextScores = parseRelatedDiagramRubricScores(draft.rubricScores);
  const nextComments = {
    overallComment: draft.overallComment,
    strengthsComment: draft.strengthsComment,
    nextStepsComment: draft.nextStepsComment,
    missingInformationComment: draft.missingInformationComment,
    privateNote: draft.privateNote,
  };
  const changes: RelatedDiagramAiAdoptChange[] = [];
  const pendingReplacements: RelatedDiagramAiPendingReplacement[] = [];

  for (const key of selected) {
    const current = currentValueForAdoptKey(key, draft);
    const proposedRaw = proposedValueForAdoptKey(key, input.result);
    const proposed =
      typeof proposedRaw === "string"
        ? sanitizeRelatedDiagramComment(proposedRaw)
        : proposedRaw;
    const mode = classifyRelatedDiagramAiAdopt({ key, current, proposed });
    if (mode === "empty_proposal") {
      return {
        ok: false,
        kind: "empty_proposal",
        message: `「${key}」のAI案が空です。`,
      };
    }
    if (mode === "same") continue;
    if (mode === "replace" && !confirmed.has(key)) {
      pendingReplacements.push({ key, current, proposed });
      continue;
    }
    if (
      key === "overall_level" ||
      (RELATED_DIAGRAM_DIAGNOSTIC_KEYS as readonly string[]).includes(key)
    ) {
      if (typeof proposed !== "number") {
        return {
          ok: false,
          kind: "invalid_score",
          message: `「${key}」の点数は1〜5の整数である必要があります。`,
        };
      }
      nextScores[key as RelatedDiagramDiagnosticKey | "overall_level"] = proposed;
    } else if (key === "overall_comment") {
      nextComments.overallComment = String(proposed ?? "");
    } else if (key === "strengths_comment") {
      nextComments.strengthsComment = String(proposed ?? "");
    } else if (key === "next_steps_comment") {
      nextComments.nextStepsComment = String(proposed ?? "");
    } else if (key === "missing_information_comment") {
      nextComments.missingInformationComment = String(proposed ?? "");
    }
    changes.push({ key, mode, before: current, after: proposed });
  }

  if (pendingReplacements.length > 0) {
    return {
      ok: false,
      kind: "replace_confirmation_required",
      message:
        "既存の評価を置き換える項目があります。現在値とAI案を確認してから採用してください。",
      pendingReplacements,
    };
  }

  if (changes.length === 0) {
    return {
      ok: false,
      kind: "empty_adoption",
      message: "選択した項目は現在の下書きと同じです。",
    };
  }

  const mergedForGate = parseRelatedDiagramRubricScores(nextScores);
  if (
    typeof mergedForGate.overall_level === "number" &&
    mergedForGate.overall_level >= 4 &&
    (typeof mergedForGate.rd3_cross_pattern_integration !== "number" ||
      mergedForGate.rd3_cross_pattern_integration < 3 ||
      typeof mergedForGate.rd4_nursing_problem_focus !== "number" ||
      mergedForGate.rd4_nursing_problem_focus < 3)
  ) {
    return {
      ok: false,
      kind: "overall_level_gate",
      message:
        "総合到達レベル4以上にするには、RD-3とRD-4がともに3以上である必要があります。",
    };
  }

  return { ok: true, nextScores, nextComments, changes };
}

export function emptyRelatedDiagramAiDraftView(): RelatedDiagramAiDraftView {
  return {
    status: "draft",
    updatedAt: "",
    returnedAt: null,
    returnRevokedAt: null,
    rubricScores: emptyRelatedDiagramRubricScores(),
    overallComment: "",
    strengthsComment: "",
    nextStepsComment: "",
    missingInformationComment: "",
    privateNote: "",
  };
}
