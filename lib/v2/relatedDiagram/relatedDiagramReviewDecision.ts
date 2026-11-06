/**
 * Teacher review state transitions for related_diagram_reviews.
 */

import {
  validateRelatedDiagramReviewComplete,
  type RelatedDiagramReviewStatus,
  type RelatedDiagramRubricScores,
} from "./relatedDiagramRubric";

export type RelatedDiagramReviewRowLike = {
  id: string;
  organizationId: string;
  studentUserId: string;
  relatedDiagramSubmissionId: string;
  status: RelatedDiagramReviewStatus;
  updatedAt: string;
  returnedAt: string | null;
  returnRevokedAt: string | null;
};

export type RelatedDiagramReviewView = RelatedDiagramReviewRowLike & {
  rubricScores: RelatedDiagramRubricScores;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
};

export function isRelatedDiagramReviewVisibleToStudent(row: {
  returnedAt: string | null;
  returnRevokedAt: string | null;
  status: RelatedDiagramReviewStatus;
}): boolean {
  return (
    row.status === "completed" &&
    Boolean(row.returnedAt) &&
    !row.returnRevokedAt
  );
}

export function isRelatedDiagramReviewCurrentlyReturned(row: {
  returnedAt: string | null;
  returnRevokedAt: string | null;
}): boolean {
  return Boolean(row.returnedAt) && !row.returnRevokedAt;
}

export function canSaveRelatedDiagramReviewDraft(input: {
  existing: RelatedDiagramReviewRowLike | null;
  baseUpdatedAt?: string | null;
}): { ok: true } | { ok: false; code: string; message: string } {
  if (!input.existing) return { ok: true };
  if (input.existing.status !== "draft") {
    return {
      ok: false,
      code: "validation",
      message: "確定済みの評価は下書き保存できません。",
    };
  }
  if (isRelatedDiagramReviewCurrentlyReturned(input.existing)) {
    return {
      ok: false,
      code: "validation",
      message: "公開中の評価は下書き保存できません。先に公開を取り消してください。",
    };
  }
  if (
    input.baseUpdatedAt &&
    input.existing.updatedAt !== input.baseUpdatedAt
  ) {
    return {
      ok: false,
      code: "conflict",
      message:
        "別の画面でこの評価が更新されています。再読み込みして内容を確認してください。",
    };
  }
  return { ok: true };
}

export function canCompleteRelatedDiagramReview(input: {
  existing: RelatedDiagramReviewRowLike;
  baseUpdatedAt: string;
  scores: RelatedDiagramRubricScores;
  isEvaluationCandidate: boolean;
}): { ok: true } | { ok: false; code: string; message: string } {
  if (!input.isEvaluationCandidate) {
    return {
      ok: false,
      code: "not_candidate",
      message: "評価対象が変更されています。",
    };
  }
  if (input.existing.status !== "draft") {
    return {
      ok: false,
      code: "validation",
      message: "下書き状態の評価のみ確定できます。",
    };
  }
  if (input.existing.updatedAt !== input.baseUpdatedAt) {
    return {
      ok: false,
      code: "conflict",
      message:
        "別の画面でこの評価が更新されています。再読み込みして内容を確認してください。",
    };
  }
  const complete = validateRelatedDiagramReviewComplete(input.scores);
  if (!complete.ok) {
    return { ok: false, code: complete.code, message: complete.message };
  }
  return { ok: true };
}

export function canReturnRelatedDiagramReview(input: {
  existing: RelatedDiagramReviewRowLike;
  baseUpdatedAt: string;
}): { ok: true } | { ok: false; code: string; message: string } {
  if (input.existing.status !== "completed") {
    return {
      ok: false,
      code: "validation",
      message: "確定済みの評価のみ公開できます。",
    };
  }
  if (isRelatedDiagramReviewCurrentlyReturned(input.existing)) {
    return {
      ok: false,
      code: "validation",
      message: "この評価はすでに公開されています。",
    };
  }
  if (input.existing.updatedAt !== input.baseUpdatedAt) {
    return {
      ok: false,
      code: "conflict",
      message:
        "別の画面でこの評価が更新されています。再読み込みして内容を確認してください。",
    };
  }
  return { ok: true };
}

export function canRevokeRelatedDiagramReview(input: {
  existing: RelatedDiagramReviewRowLike;
  baseUpdatedAt: string;
  reason: string;
}): { ok: true } | { ok: false; code: string; message: string } {
  if (!isRelatedDiagramReviewCurrentlyReturned(input.existing)) {
    return {
      ok: false,
      code: "validation",
      message: "公開中の評価のみ取り消せます。",
    };
  }
  if (!input.reason.trim()) {
    return { ok: false, code: "validation", message: "取消理由を入力してください。" };
  }
  if (input.existing.updatedAt !== input.baseUpdatedAt) {
    return {
      ok: false,
      code: "conflict",
      message:
        "別の画面でこの評価が更新されています。再読み込みして内容を確認してください。",
    };
  }
  return { ok: true };
}

export function canReviewLateRelatedDiagramSubmission(input: {
  timingStatus: "on_time" | "late";
  lateReviewStatus: "pending" | "approved" | "rejected" | null;
  organizationId: string;
  actorOrganizationId: string;
}): { ok: true } | { ok: false; code: string; message: string } {
  if (input.organizationId !== input.actorOrganizationId) {
    return { ok: false, code: "unauthorized", message: "unauthorized" };
  }
  if (input.timingStatus !== "late") {
    return { ok: false, code: "validation", message: "期限後提出のみ審査できます。" };
  }
  if (input.lateReviewStatus !== "pending") {
    return { ok: false, code: "conflict", message: "already_reviewed" };
  }
  return { ok: true };
}

export function isRelatedDiagramEvaluationCandidate(input: {
  timingStatus: "on_time" | "late";
  lateReviewStatus: "pending" | "approved" | "rejected" | null;
}): boolean {
  if (input.timingStatus === "on_time") return true;
  return input.timingStatus === "late" && input.lateReviewStatus === "approved";
}

/** Eligibility only. Not the current VIEW candidate. */
function relatedDiagramCandidateRank(input: {
  timingStatus: "on_time" | "late";
  lateReviewStatus: "pending" | "approved" | "rejected" | null;
}): number {
  if (input.timingStatus === "late" && input.lateReviewStatus === "approved") {
    return 0;
  }
  if (input.timingStatus === "on_time") return 1;
  return 2;
}

/**
 * Mirrors related_diagram_evaluation_candidates VIEW: one id per list.
 * Approved-late latest, else on-time latest. pending/rejected excluded.
 */
export function pickRelatedDiagramEvaluationCandidateId(
  rows: Array<{
    id: string;
    timingStatus: "on_time" | "late";
    lateReviewStatus: "pending" | "approved" | "rejected" | null;
    submissionNumber: number;
    submittedAt: string;
  }>,
): string | null {
  const eligible = rows.filter((row) => isRelatedDiagramEvaluationCandidate(row));
  if (eligible.length === 0) return null;
  const sorted = [...eligible].sort((a, b) => {
    const rank = relatedDiagramCandidateRank(a) - relatedDiagramCandidateRank(b);
    if (rank !== 0) return rank;
    if (a.submissionNumber !== b.submissionNumber) {
      return b.submissionNumber - a.submissionNumber;
    }
    if (a.submittedAt !== b.submittedAt) {
      return a.submittedAt < b.submittedAt ? 1 : -1;
    }
    return a.id < b.id ? 1 : -1;
  });
  return sorted[0]?.id ?? null;
}
