import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  parseRelatedDiagramRubricScores,
  type RelatedDiagramReviewStatus,
  type RelatedDiagramRubricScores,
} from "./relatedDiagramRubric";

type PgErr = { message?: string; code?: string } | null;

export type RelatedDiagramReviewRow = {
  id: string;
  organizationId: string;
  assessmentCycleId: string;
  assessmentMilestoneId: string;
  studentUserId: string;
  relatedDiagramSubmissionId: string;
  status: RelatedDiagramReviewStatus;
  rubricScores: RelatedDiagramRubricScores;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  completedAt: string | null;
  completedBy: string | null;
  reopenedAt: string | null;
  reopenedBy: string | null;
  returnedAt: string | null;
  returnedBy: string | null;
  returnRevokedAt: string | null;
  returnRevokedBy: string | null;
  returnRevokeReason: string | null;
};

const SELECT_COLS =
  "id, organization_id, assessment_cycle_id, assessment_milestone_id, student_user_id, related_diagram_submission_id, status, rubric_scores, overall_comment, strengths_comment, next_steps_comment, missing_information_comment, private_note, created_at, created_by, updated_at, updated_by, completed_at, completed_by, reopened_at, reopened_by, returned_at, returned_by, return_revoked_at, return_revoked_by, return_revoke_reason";

function mapRow(r: Record<string, unknown>): RelatedDiagramReviewRow {
  return {
    id: String(r.id),
    organizationId: String(r.organization_id),
    assessmentCycleId: String(r.assessment_cycle_id),
    assessmentMilestoneId: String(r.assessment_milestone_id),
    studentUserId: String(r.student_user_id),
    relatedDiagramSubmissionId: String(r.related_diagram_submission_id),
    status: r.status === "completed" ? "completed" : "draft",
    rubricScores: parseRelatedDiagramRubricScores(r.rubric_scores),
    overallComment: String(r.overall_comment ?? ""),
    strengthsComment: String(r.strengths_comment ?? ""),
    nextStepsComment: String(r.next_steps_comment ?? ""),
    missingInformationComment: String(r.missing_information_comment ?? ""),
    privateNote: String(r.private_note ?? ""),
    createdAt: String(r.created_at),
    createdBy: String(r.created_by),
    updatedAt: String(r.updated_at),
    updatedBy: String(r.updated_by),
    completedAt: typeof r.completed_at === "string" ? r.completed_at : null,
    completedBy: typeof r.completed_by === "string" ? r.completed_by : null,
    reopenedAt: typeof r.reopened_at === "string" ? r.reopened_at : null,
    reopenedBy: typeof r.reopened_by === "string" ? r.reopened_by : null,
    returnedAt: typeof r.returned_at === "string" ? r.returned_at : null,
    returnedBy: typeof r.returned_by === "string" ? r.returned_by : null,
    returnRevokedAt:
      typeof r.return_revoked_at === "string" ? r.return_revoked_at : null,
    returnRevokedBy:
      typeof r.return_revoked_by === "string" ? r.return_revoked_by : null,
    returnRevokeReason:
      typeof r.return_revoke_reason === "string"
        ? r.return_revoke_reason
        : null,
  };
}

export async function listRelatedDiagramReviewsForMilestone(
  supabase: SupabaseClient,
  organizationId: string,
  milestoneId: string,
): Promise<{ rows: RelatedDiagramReviewRow[]; error: PgErr }> {
  const { data, error } = await supabase
    .from("related_diagram_reviews")
    .select(SELECT_COLS)
    .eq("organization_id", organizationId)
    .eq("assessment_milestone_id", milestoneId);
  if (error) return { rows: [], error };
  return {
    rows: ((data ?? []) as Record<string, unknown>[]).map(mapRow),
    error: null,
  };
}

export async function getRelatedDiagramReviewBySubmissionId(
  supabase: SupabaseClient,
  organizationId: string,
  submissionId: string,
): Promise<{ row: RelatedDiagramReviewRow | null; error: PgErr }> {
  const { data, error } = await supabase
    .from("related_diagram_reviews")
    .select(SELECT_COLS)
    .eq("organization_id", organizationId)
    .eq("related_diagram_submission_id", submissionId)
    .maybeSingle();
  if (error) return { row: null, error };
  return {
    row: data ? mapRow(data as Record<string, unknown>) : null,
    error: null,
  };
}

export async function insertRelatedDiagramReviewDraft(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    assessmentCycleId: string;
    assessmentMilestoneId: string;
    studentUserId: string;
    relatedDiagramSubmissionId: string;
    actorUserId: string;
    rubricScores: RelatedDiagramRubricScores;
    overallComment: string;
    strengthsComment: string;
    nextStepsComment: string;
    missingInformationComment: string;
    privateNote: string;
  },
): Promise<{ row: RelatedDiagramReviewRow | null; error: PgErr }> {
  const { data, error } = await supabase
    .from("related_diagram_reviews")
    .insert({
      organization_id: input.organizationId,
      assessment_cycle_id: input.assessmentCycleId,
      assessment_milestone_id: input.assessmentMilestoneId,
      student_user_id: input.studentUserId,
      related_diagram_submission_id: input.relatedDiagramSubmissionId,
      status: "draft",
      rubric_scores: input.rubricScores,
      overall_comment: input.overallComment,
      strengths_comment: input.strengthsComment,
      next_steps_comment: input.nextStepsComment,
      missing_information_comment: input.missingInformationComment,
      private_note: input.privateNote,
      created_by: input.actorUserId,
      updated_by: input.actorUserId,
    })
    .select(SELECT_COLS)
    .maybeSingle();
  if (error) return { row: null, error };
  return {
    row: data ? mapRow(data as Record<string, unknown>) : null,
    error: null,
  };
}

type ReviewWriteResult =
  | { ok: true; row: RelatedDiagramReviewRow }
  | { ok: false; kind: "conflict" | "db_error" | "validation"; message: string };

function mapWrite(
  data: unknown,
  error: PgErr,
  failMessage: string,
): ReviewWriteResult {
  const raw = `${error?.message ?? ""} ${error?.code ?? ""}`;
  if (raw.includes("related_diagram_review_identity_mismatch")) {
    return {
      ok: false,
      kind: "validation",
      message: "評価と提出の対応が一致しません。",
    };
  }
  if (raw.includes("related_diagram_review_identity_immutable")) {
    return {
      ok: false,
      kind: "validation",
      message: "評価の対象提出は変更できません。",
    };
  }
  if (raw.includes("related_diagram_review_completed_immutable")) {
    return {
      ok: false,
      kind: "validation",
      message: "確定済みの評価内容は変更できません。",
    };
  }
  if (raw.includes("related_diagram_review_publish_invalid")) {
    return {
      ok: false,
      kind: "validation",
      message: "確定済みの評価のみ公開できます。",
    };
  }
  if (raw.includes("related_diagram_review_revoke_invalid")) {
    return {
      ok: false,
      kind: "validation",
      message: "公開中の評価のみ取り消せます。取消理由を入力してください。",
    };
  }
  if (raw.includes("related_diagram_review_not_candidate")) {
    return {
      ok: false,
      kind: "validation",
      message: "評価対象が変更されています。",
    };
  }
  if (raw.includes("related_diagram_review_level_gate")) {
    return {
      ok: false,
      kind: "validation",
      message:
        "総合到達レベル4以上にするには、RD-3とRD-4がともに3以上である必要があります。",
    };
  }
  if (raw.includes("related_diagram_review_incomplete")) {
    return {
      ok: false,
      kind: "validation",
      message: "確定するには RD-1〜4 と総合到達レベルをすべて入力してください。",
    };
  }
  if (error) return { ok: false, kind: "db_error", message: failMessage };
  if (!data) {
    return {
      ok: false,
      kind: "conflict",
      message:
        "別の画面でこの評価が更新されています。再読み込みして内容を確認してください。",
    };
  }
  return { ok: true, row: mapRow(data as Record<string, unknown>) };
}

export async function updateRelatedDiagramReviewDraft(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    reviewId: string;
    baseUpdatedAt: string;
    actorUserId: string;
    rubricScores: RelatedDiagramRubricScores;
    overallComment: string;
    strengthsComment: string;
    nextStepsComment: string;
    missingInformationComment: string;
    privateNote: string;
  },
): Promise<ReviewWriteResult> {
  const { data, error } = await supabase
    .from("related_diagram_reviews")
    .update({
      rubric_scores: input.rubricScores,
      overall_comment: input.overallComment,
      strengths_comment: input.strengthsComment,
      next_steps_comment: input.nextStepsComment,
      missing_information_comment: input.missingInformationComment,
      private_note: input.privateNote,
      updated_by: input.actorUserId,
    })
    .eq("id", input.reviewId)
    .eq("organization_id", input.organizationId)
    .eq("updated_at", input.baseUpdatedAt)
    .eq("status", "draft")
    .or("returned_at.is.null,return_revoked_at.not.is.null")
    .select(SELECT_COLS)
    .maybeSingle();
  return mapWrite(data, error, "評価を保存できませんでした。");
}

export async function completeRelatedDiagramReviewRow(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    reviewId: string;
    baseUpdatedAt: string;
    actorUserId: string;
    rubricScores: RelatedDiagramRubricScores;
    overallComment: string;
    strengthsComment: string;
    nextStepsComment: string;
    missingInformationComment: string;
    privateNote: string;
  },
): Promise<ReviewWriteResult> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("related_diagram_reviews")
    .update({
      status: "completed",
      rubric_scores: input.rubricScores,
      overall_comment: input.overallComment,
      strengths_comment: input.strengthsComment,
      next_steps_comment: input.nextStepsComment,
      missing_information_comment: input.missingInformationComment,
      private_note: input.privateNote,
      updated_by: input.actorUserId,
      completed_at: now,
      completed_by: input.actorUserId,
    })
    .eq("id", input.reviewId)
    .eq("organization_id", input.organizationId)
    .eq("updated_at", input.baseUpdatedAt)
    .eq("status", "draft")
    .select(SELECT_COLS)
    .maybeSingle();
  return mapWrite(data, error, "評価を確定できませんでした。");
}

export async function returnRelatedDiagramReviewRow(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    reviewId: string;
    baseUpdatedAt: string;
    actorUserId: string;
  },
): Promise<ReviewWriteResult> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("related_diagram_reviews")
    .update({
      returned_at: now,
      returned_by: input.actorUserId,
      return_revoked_at: null,
      return_revoked_by: null,
      return_revoke_reason: null,
      updated_by: input.actorUserId,
    })
    .eq("id", input.reviewId)
    .eq("organization_id", input.organizationId)
    .eq("updated_at", input.baseUpdatedAt)
    .eq("status", "completed")
    .or("returned_at.is.null,return_revoked_at.not.is.null")
    .select(SELECT_COLS)
    .maybeSingle();
  return mapWrite(data, error, "評価を公開できませんでした。");
}

export async function revokeReturnedRelatedDiagramReviewRow(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    reviewId: string;
    baseUpdatedAt: string;
    actorUserId: string;
    reason: string;
  },
): Promise<ReviewWriteResult> {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from("related_diagram_reviews")
    .update({
      return_revoked_at: now,
      return_revoked_by: input.actorUserId,
      return_revoke_reason: input.reason,
      updated_by: input.actorUserId,
    })
    .eq("id", input.reviewId)
    .eq("organization_id", input.organizationId)
    .eq("updated_at", input.baseUpdatedAt)
    .eq("status", "completed")
    .not("returned_at", "is", null)
    .is("return_revoked_at", null)
    .select(SELECT_COLS)
    .maybeSingle();
  return mapWrite(data, error, "公開を取り消せませんでした。");
}
