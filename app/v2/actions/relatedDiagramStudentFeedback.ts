"use server";

import { isSupabaseConfigured } from "@/lib/v2/env";
import { getCurrentProfile } from "@/lib/v2/auth/currentUser";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import {
  parseRelatedDiagramRubricScores,
  studentVisibleRelatedDiagramReview,
  type RelatedDiagramRubricScores,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import type { AssessmentEvaluationType } from "@/lib/v2/assessment/types";

export type StudentReturnedRelatedDiagramReviewListItem = {
  reviewId: string;
  cycleTitle: string;
  milestoneTitle: string;
  evaluationType: AssessmentEvaluationType;
  submissionNumber: number;
  latestSubmissionNumber: number | null;
  isLatestSubmission: boolean;
  returnedAt: string;
};

export type StudentReturnedRelatedDiagramReviewDetail =
  StudentReturnedRelatedDiagramReviewListItem & {
    rubricScores: RelatedDiagramRubricScores;
    diagnosticTotal: number | null;
    overallLevel: number | null;
    overallComment: string;
    strengthsComment: string;
    nextStepsComment: string;
    missingInformationComment: string;
  };

function asEvaluationType(v: unknown): AssessmentEvaluationType {
  return v === "summative" ? "summative" : "formative";
}

async function requireStudent() {
  if (!isSupabaseConfigured()) {
    return {
      ok: false as const,
      kind: "not_configured",
      message: "backend not configured",
    };
  }
  const profile = await getCurrentProfile();
  if (!profile || !profile.isActive || profile.role !== "student") {
    return {
      ok: false as const,
      kind: "unauthorized",
      message: "student login required",
    };
  }
  const supabase = await createServerSupabaseClient();
  return { ok: true as const, supabase, profile };
}

export async function listStudentReturnedRelatedDiagramReviewsAction(): Promise<
  | { ok: true; items: StudentReturnedRelatedDiagramReviewListItem[]; count: number }
  | { ok: false; kind: string; message: string }
> {
  const ctx = await requireStudent();
  if (!ctx.ok) return ctx;
  const { data, error } = await ctx.supabase.rpc(
    "list_my_returned_related_diagram_reviews",
  );
  if (error) {
    return { ok: false, kind: "db_error", message: "フィードバックを読み込めませんでした。" };
  }
  const root = data as Record<string, unknown> | null;
  if (!root || root.ok !== true) {
    return {
      ok: false,
      kind: String(root?.error ?? "db_error"),
      message: "フィードバックを読み込めませんでした。",
    };
  }
  const rawItems = Array.isArray(root.items) ? root.items : [];
  const items: StudentReturnedRelatedDiagramReviewListItem[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== "object") continue;
    const o = raw as Record<string, unknown>;
    if (typeof o.reviewId !== "string") continue;
    items.push({
      reviewId: o.reviewId,
      cycleTitle: String(o.cycleTitle ?? ""),
      milestoneTitle: String(o.milestoneTitle ?? ""),
      evaluationType: asEvaluationType(o.evaluationType),
      submissionNumber: Number(o.submissionNumber ?? 0),
      latestSubmissionNumber:
        typeof o.latestSubmissionNumber === "number"
          ? o.latestSubmissionNumber
          : null,
      isLatestSubmission: o.isLatestSubmission === true,
      returnedAt: String(o.returnedAt ?? ""),
    });
  }
  return { ok: true, items, count: items.length };
}

export async function getStudentReturnedRelatedDiagramReviewDetailAction(
  reviewId: string,
): Promise<
  | { ok: true; review: StudentReturnedRelatedDiagramReviewDetail }
  | { ok: false; kind: string; message: string }
> {
  const ctx = await requireStudent();
  if (!ctx.ok) return ctx;
  if (!reviewId) {
    return { ok: false, kind: "validation", message: "評価が指定されていません。" };
  }
  const { data, error } = await ctx.supabase.rpc(
    "get_my_returned_related_diagram_review",
    { p_review_id: reviewId },
  );
  if (error) {
    return { ok: false, kind: "db_error", message: "フィードバックを読み込めませんでした。" };
  }
  const root = data as Record<string, unknown> | null;
  if (!root || root.ok !== true || !root.review || typeof root.review !== "object") {
    const err = String(root?.error ?? "not_found");
    return {
      ok: false,
      kind: err,
      message:
        err === "not_found"
          ? "フィードバックが見つかりません。"
          : "フィードバックを読み込めませんでした。",
    };
  }
  const o = root.review as Record<string, unknown>;
  if ("privateNote" in o || "private_note" in o) {
    return { ok: false, kind: "db_error", message: "フィードバックを読み込めませんでした。" };
  }
  const visible = studentVisibleRelatedDiagramReview({
    scores: parseRelatedDiagramRubricScores({
      ...(typeof o.rubricScores === "object" && o.rubricScores
        ? o.rubricScores
        : {}),
      overall_level: o.overallLevel,
    }),
    overallComment: String(o.overallComment ?? ""),
    strengthsComment: String(o.strengthsComment ?? ""),
    nextStepsComment: String(o.nextStepsComment ?? ""),
    missingInformationComment: String(o.missingInformationComment ?? ""),
  });
  return {
    ok: true,
    review: {
      reviewId: String(o.reviewId ?? ""),
      cycleTitle: String(o.cycleTitle ?? ""),
      milestoneTitle: String(o.milestoneTitle ?? ""),
      evaluationType: asEvaluationType(o.evaluationType),
      submissionNumber: Number(o.submissionNumber ?? 0),
      latestSubmissionNumber:
        typeof o.latestSubmissionNumber === "number"
          ? o.latestSubmissionNumber
          : null,
      isLatestSubmission: o.isLatestSubmission === true,
      returnedAt: String(o.returnedAt ?? ""),
      rubricScores: visible.rubricScores,
      diagnosticTotal:
        typeof o.diagnosticTotal === "number"
          ? o.diagnosticTotal
          : visible.diagnosticTotal,
      overallLevel:
        typeof o.overallLevel === "number" ? o.overallLevel : visible.overallLevel,
      overallComment: visible.overallComment,
      strengthsComment: visible.strengthsComment,
      nextStepsComment: visible.nextStepsComment,
      missingInformationComment: visible.missingInformationComment,
    },
  };
}
