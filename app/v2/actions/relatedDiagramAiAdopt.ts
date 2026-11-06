"use server";

import { isSupabaseConfigured } from "@/lib/v2/env";
import { getCurrentProfile } from "@/lib/v2/auth/currentUser";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import { getRelatedDiagramReviewBySubmissionId } from "@/lib/v2/relatedDiagram/relatedDiagramReviewRepository";
import { getRelatedDiagramSubmission } from "@/lib/v2/relatedDiagram/relatedDiagramSubmissionRepository";
import { rpcAdoptRelatedDiagramAiCandidate } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiAdoptionRepository";
import {
  isRelatedDiagramAiChannel,
  type RelatedDiagramAiChannel,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVerification";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function adoptRelatedDiagramAiCandidateAction(input: {
  stagingId: string;
  milestoneId: string;
  studentId: string;
  submissionId: string;
  reviewId: string | null;
  baseUpdatedAt: string | null;
  selectedKeys: string[];
  confirmReplacements: string[];
  channel: RelatedDiagramAiChannel;
  clientOperationId: string;
}) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, kind: "not_configured", message: "backend not configured" };
  }
  const profile = await getCurrentProfile();
  if (!profile || !profile.isActive || profile.role !== "teacher") {
    return {
      ok: false as const,
      kind: "teacher_only",
      message: "採用は教員のみ実行できます。",
    };
  }
  if (!isRelatedDiagramAiChannel(input.channel)) {
    return { ok: false as const, kind: "validation", message: "経路が不正です。" };
  }
  if (!UUID_RE.test(input.clientOperationId ?? "")) {
    return {
      ok: false as const,
      kind: "validation",
      message: "採用操作IDが不正です。",
    };
  }

  const supabase = await createServerSupabaseClient();
  const sub = await getRelatedDiagramSubmission(
    supabase,
    profile.organizationId,
    input.submissionId,
  );
  if (sub.error || !sub.row) {
    return { ok: false as const, kind: "not_found", message: "提出が見つかりません。" };
  }
  if (
    sub.row.studentUserId !== input.studentId ||
    sub.row.assessmentMilestoneId !== input.milestoneId
  ) {
    return { ok: false as const, kind: "submission_mismatch", message: "提出と課題が一致しません。" };
  }

  const review = (
    await getRelatedDiagramReviewBySubmissionId(
      supabase,
      profile.organizationId,
      input.submissionId,
    )
  ).row;

  if (review) {
    if (!input.reviewId || !input.baseUpdatedAt) {
      return {
        ok: false as const,
        kind: "base_updated_at_required",
        message: "画面で取得した更新時刻が必要です。再読み込みしてください。",
      };
    }
    if (review.id !== input.reviewId) {
      return {
        ok: false as const,
        kind: "review_mismatch",
        message: "評価行が対象提出と一致しません。",
      };
    }
  } else if (input.reviewId || input.baseUpdatedAt) {
    return {
      ok: false as const,
      kind: "conflict",
      message:
        "別の画面でこの評価が更新されています。再読み込みして内容を確認してください。",
    };
  }

  const adopted = await rpcAdoptRelatedDiagramAiCandidate(supabase, {
    stagingId: input.stagingId,
    submissionId: input.submissionId,
    reviewId: review ? input.reviewId : null,
    baseUpdatedAt: review ? input.baseUpdatedAt : null,
    selectedKeys: input.selectedKeys,
    confirmReplacements: input.confirmReplacements,
    channel: input.channel,
    clientOperationId: input.clientOperationId,
  });
  if (!adopted.ok) return adopted;

  const latest = await getRelatedDiagramReviewBySubmissionId(
    supabase,
    profile.organizationId,
    input.submissionId,
  );
  if (latest.error || !latest.row) {
    return {
      ok: false as const,
      kind: "db_error",
      message: "採用後の評価を読み込めませんでした。",
    };
  }

  return {
    ok: true as const,
    replayed: adopted.replayed,
    adoptionId: adopted.adoptionId,
    adoptionSequence: adopted.adoptionSequence,
    reviewId: adopted.reviewId,
    reviewUpdatedAt: adopted.reviewUpdatedAt,
    review: latest.row,
  };
}
