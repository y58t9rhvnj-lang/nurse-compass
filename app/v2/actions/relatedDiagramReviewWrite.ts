"use server";

import { isSupabaseConfigured } from "@/lib/v2/env";
import { getCurrentProfile, type AppProfile } from "@/lib/v2/auth/currentUser";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import { getTeacherStudentProfile } from "@/lib/v2/assessment/teacherReviewRepository";
import {
  canCompleteRelatedDiagramReview,
  canReturnRelatedDiagramReview,
  canRevokeRelatedDiagramReview,
  canSaveRelatedDiagramReviewDraft,
} from "@/lib/v2/relatedDiagram/relatedDiagramReviewDecision";
import {
  sanitizeRelatedDiagramComment,
  validateRelatedDiagramRubricInput,
  type RelatedDiagramRubricScores,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import {
  completeRelatedDiagramReviewRow,
  getRelatedDiagramReviewBySubmissionId,
  insertRelatedDiagramReviewDraft,
  returnRelatedDiagramReviewRow,
  revokeReturnedRelatedDiagramReviewRow,
  updateRelatedDiagramReviewDraft,
  type RelatedDiagramReviewRow,
} from "@/lib/v2/relatedDiagram/relatedDiagramReviewRepository";
import {
  getRelatedDiagramEvaluationCandidate,
  getRelatedDiagramSubmission,
} from "@/lib/v2/relatedDiagram/relatedDiagramSubmissionRepository";
import type { SupabaseClient } from "@supabase/supabase-js";

type StaffContext =
  | { ok: true; supabase: SupabaseClient; profile: AppProfile }
  | { ok: false; kind: string; message: string };

async function requireStaffContext(): Promise<StaffContext> {
  if (!isSupabaseConfigured()) {
    return { ok: false, kind: "not_configured", message: "backend not configured" };
  }
  const profile = await getCurrentProfile();
  if (
    !profile ||
    !profile.isActive ||
    (profile.role !== "teacher" && profile.role !== "admin")
  ) {
    return { ok: false, kind: "unauthorized", message: "staff login required" };
  }
  const supabase = await createServerSupabaseClient();
  return { ok: true, supabase, profile };
}

type CommentFields = {
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
};

function sanitizeComments(input: {
  overallComment?: unknown;
  strengthsComment?: unknown;
  nextStepsComment?: unknown;
  missingInformationComment?: unknown;
  privateNote?: unknown;
}): CommentFields {
  return {
    overallComment: sanitizeRelatedDiagramComment(input.overallComment),
    strengthsComment: sanitizeRelatedDiagramComment(input.strengthsComment),
    nextStepsComment: sanitizeRelatedDiagramComment(input.nextStepsComment),
    missingInformationComment: sanitizeRelatedDiagramComment(
      input.missingInformationComment,
    ),
    privateNote: sanitizeRelatedDiagramComment(input.privateNote),
  };
}

async function assertStudentInOrg(
  supabase: SupabaseClient,
  organizationId: string,
  studentId: string,
): Promise<{ ok: true } | { ok: false; kind: string; message: string }> {
  const got = await getTeacherStudentProfile(
    supabase,
    organizationId,
    studentId,
  );
  if (got.error) {
    return { ok: false, kind: "db_error", message: "学生情報を確認できませんでした。" };
  }
  if (!got.row) {
    return { ok: false, kind: "unauthorized", message: "学生を確認できません。" };
  }
  return { ok: true };
}

async function loadWritableTarget(
  supabase: SupabaseClient,
  organizationId: string,
  input: { milestoneId: string; studentId: string; submissionId: string },
): Promise<
  | {
      ok: true;
      cycleId: string;
    }
  | { ok: false; kind: string; message: string }
> {
  const inOrg = await assertStudentInOrg(
    supabase,
    organizationId,
    input.studentId,
  );
  if (!inOrg.ok) return inOrg;

  const submission = await getRelatedDiagramSubmission(
    supabase,
    organizationId,
    input.submissionId,
  );
  if (submission.error) {
    return { ok: false, kind: "db_error", message: "提出を確認できませんでした。" };
  }
  if (
    !submission.row ||
    submission.row.studentUserId !== input.studentId ||
    submission.row.assessmentMilestoneId !== input.milestoneId
  ) {
    return { ok: false, kind: "unauthorized", message: "提出を確認できません。" };
  }
  if (!submission.row.assessmentCycleId) {
    return { ok: false, kind: "validation", message: "提出課題が紐付いていません。" };
  }
  return {
    ok: true,
    cycleId: submission.row.assessmentCycleId,
  };
}

export async function saveRelatedDiagramReviewDraftAction(input: {
  milestoneId: string;
  studentId: string;
  submissionId: string;
  reviewId?: string | null;
  baseUpdatedAt?: string | null;
  rubricScores?: unknown;
  overallComment?: unknown;
  strengthsComment?: unknown;
  nextStepsComment?: unknown;
  missingInformationComment?: unknown;
  privateNote?: unknown;
}): Promise<
  | { ok: true; review: RelatedDiagramReviewRow }
  | { ok: false; kind: string; message: string }
> {
  const ctx = await requireStaffContext();
  if (!ctx.ok) return ctx;
  const scores = validateRelatedDiagramRubricInput(input.rubricScores);
  if (!scores.ok) return { ok: false, kind: "validation", message: scores.message };
  const comments = sanitizeComments(input);

  const target = await loadWritableTarget(
    ctx.supabase,
    ctx.profile.organizationId,
    {
      milestoneId: input.milestoneId,
      studentId: input.studentId,
      submissionId: input.submissionId,
    },
  );
  if (!target.ok) return target;

  const existing = await getRelatedDiagramReviewBySubmissionId(
    ctx.supabase,
    ctx.profile.organizationId,
    input.submissionId,
  );
  if (existing.error) {
    return { ok: false, kind: "db_error", message: "評価を確認できませんでした。" };
  }
  const gate = canSaveRelatedDiagramReviewDraft({
    existing: existing.row,
    baseUpdatedAt: input.baseUpdatedAt,
  });
  if (!gate.ok) return { ok: false, kind: gate.code, message: gate.message };

  if (!existing.row) {
    const inserted = await insertRelatedDiagramReviewDraft(ctx.supabase, {
      organizationId: ctx.profile.organizationId,
      assessmentCycleId: target.cycleId,
      assessmentMilestoneId: input.milestoneId,
      studentUserId: input.studentId,
      relatedDiagramSubmissionId: input.submissionId,
      actorUserId: ctx.profile.id,
      rubricScores: scores.scores,
      ...comments,
    });
    if (inserted.error || !inserted.row) {
      const raw = `${inserted.error?.message ?? ""} ${inserted.error?.code ?? ""}`;
      if (raw.includes("related_diagram_review_identity_mismatch")) {
        return {
          ok: false,
          kind: "validation",
          message: "評価と提出の対応が一致しません。",
        };
      }
      if (raw.includes("23505") || raw.includes("related_diagram_reviews_submission_unique")) {
        const again = await getRelatedDiagramReviewBySubmissionId(
          ctx.supabase,
          ctx.profile.organizationId,
          input.submissionId,
        );
        if (again.error || !again.row) {
          return { ok: false, kind: "conflict", message: "評価が更新されています。" };
        }
        if (again.row.status !== "draft") {
          return {
            ok: false,
            kind: "validation",
            message: "確定済みの評価は下書き保存できません。",
          };
        }
        const updatedAfterConflict = await updateRelatedDiagramReviewDraft(
          ctx.supabase,
          {
            organizationId: ctx.profile.organizationId,
            reviewId: again.row.id,
            baseUpdatedAt: again.row.updatedAt,
            actorUserId: ctx.profile.id,
            rubricScores: scores.scores,
            ...comments,
          },
        );
        if (!updatedAfterConflict.ok) return updatedAfterConflict;
        return { ok: true, review: updatedAfterConflict.row };
      }
      return { ok: false, kind: "db_error", message: "評価を保存できませんでした。" };
    }
    return { ok: true, review: inserted.row };
  }

  if (input.reviewId && existing.row.id !== input.reviewId) {
    return { ok: false, kind: "conflict", message: "評価が更新されています。" };
  }
  const updated = await updateRelatedDiagramReviewDraft(ctx.supabase, {
    organizationId: ctx.profile.organizationId,
    reviewId: existing.row.id,
    baseUpdatedAt: input.baseUpdatedAt ?? existing.row.updatedAt,
    actorUserId: ctx.profile.id,
    rubricScores: scores.scores,
    ...comments,
  });
  if (!updated.ok) return updated;
  return { ok: true, review: updated.row };
}

export async function completeRelatedDiagramReviewAction(input: {
  milestoneId: string;
  studentId: string;
  submissionId: string;
  reviewId: string;
  baseUpdatedAt: string;
  rubricScores?: unknown;
  overallComment?: unknown;
  strengthsComment?: unknown;
  nextStepsComment?: unknown;
  missingInformationComment?: unknown;
  privateNote?: unknown;
}): Promise<
  | { ok: true; review: RelatedDiagramReviewRow }
  | { ok: false; kind: string; message: string }
> {
  const ctx = await requireStaffContext();
  if (!ctx.ok) return ctx;
  const scores = validateRelatedDiagramRubricInput(input.rubricScores);
  if (!scores.ok) return { ok: false, kind: "validation", message: scores.message };
  const comments = sanitizeComments(input);

  const target = await loadWritableTarget(
    ctx.supabase,
    ctx.profile.organizationId,
    {
      milestoneId: input.milestoneId,
      studentId: input.studentId,
      submissionId: input.submissionId,
    },
  );
  if (!target.ok) return target;

  const candidate = await getRelatedDiagramEvaluationCandidate(
    ctx.supabase,
    ctx.profile.organizationId,
    input.milestoneId,
    input.studentId,
  );
  if (candidate.error) {
    return { ok: false, kind: "db_error", message: "評価対象を確認できませんでした。" };
  }

  const existing = await getRelatedDiagramReviewBySubmissionId(
    ctx.supabase,
    ctx.profile.organizationId,
    input.submissionId,
  );
  if (existing.error || !existing.row || existing.row.id !== input.reviewId) {
    return { ok: false, kind: "conflict", message: "評価が更新されています。" };
  }

  const gate = canCompleteRelatedDiagramReview({
    existing: existing.row,
    baseUpdatedAt: input.baseUpdatedAt,
    scores: scores.scores,
    isEvaluationCandidate: candidate.submissionId === input.submissionId,
  });
  if (!gate.ok) return { ok: false, kind: gate.code, message: gate.message };

  const completed = await completeRelatedDiagramReviewRow(ctx.supabase, {
    organizationId: ctx.profile.organizationId,
    reviewId: input.reviewId,
    baseUpdatedAt: input.baseUpdatedAt,
    actorUserId: ctx.profile.id,
    rubricScores: scores.scores,
    ...comments,
  });
  if (!completed.ok) return completed;
  return { ok: true, review: completed.row };
}

export async function returnRelatedDiagramReviewAction(input: {
  reviewId: string;
  submissionId: string;
  baseUpdatedAt: string;
}): Promise<
  | { ok: true; review: RelatedDiagramReviewRow }
  | { ok: false; kind: string; message: string }
> {
  const ctx = await requireStaffContext();
  if (!ctx.ok) return ctx;
  const existing = await getRelatedDiagramReviewBySubmissionId(
    ctx.supabase,
    ctx.profile.organizationId,
    input.submissionId,
  );
  if (existing.error || !existing.row || existing.row.id !== input.reviewId) {
    return { ok: false, kind: "conflict", message: "評価が更新されています。" };
  }
  const gate = canReturnRelatedDiagramReview({
    existing: existing.row,
    baseUpdatedAt: input.baseUpdatedAt,
  });
  if (!gate.ok) return { ok: false, kind: gate.code, message: gate.message };
  const returned = await returnRelatedDiagramReviewRow(ctx.supabase, {
    organizationId: ctx.profile.organizationId,
    reviewId: input.reviewId,
    baseUpdatedAt: input.baseUpdatedAt,
    actorUserId: ctx.profile.id,
  });
  if (!returned.ok) return returned;
  return { ok: true, review: returned.row };
}

export async function revokeReturnedRelatedDiagramReviewAction(input: {
  reviewId: string;
  submissionId: string;
  baseUpdatedAt: string;
  reason: string;
}): Promise<
  | { ok: true; review: RelatedDiagramReviewRow }
  | { ok: false; kind: string; message: string }
> {
  const ctx = await requireStaffContext();
  if (!ctx.ok) return ctx;
  const existing = await getRelatedDiagramReviewBySubmissionId(
    ctx.supabase,
    ctx.profile.organizationId,
    input.submissionId,
  );
  if (existing.error || !existing.row || existing.row.id !== input.reviewId) {
    return { ok: false, kind: "conflict", message: "評価が更新されています。" };
  }
  const gate = canRevokeRelatedDiagramReview({
    existing: existing.row,
    baseUpdatedAt: input.baseUpdatedAt,
    reason: input.reason,
  });
  if (!gate.ok) return { ok: false, kind: gate.code, message: gate.message };
  const revoked = await revokeReturnedRelatedDiagramReviewRow(ctx.supabase, {
    organizationId: ctx.profile.organizationId,
    reviewId: input.reviewId,
    baseUpdatedAt: input.baseUpdatedAt,
    actorUserId: ctx.profile.id,
    reason: input.reason.trim(),
  });
  if (!revoked.ok) return revoked;
  return { ok: true, review: revoked.row };
}
