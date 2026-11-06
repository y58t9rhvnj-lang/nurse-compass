"use server";

import { isSupabaseConfigured } from "@/lib/v2/env";
import { getCurrentProfile } from "@/lib/v2/auth/currentUser";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import {
  getTeacherMilestoneMeta,
  getTeacherStudentProfile,
  type TeacherReviewMilestoneSummary,
  type TeacherStudentProfile,
  type TeacherStudentSubmissionRow,
  type TeacherSubmissionHistoryItem,
} from "@/lib/v2/assessment/teacherReviewRepository";
import {
  getRelatedDiagramReviewBySubmissionId,
  type RelatedDiagramReviewRow,
} from "@/lib/v2/relatedDiagram/relatedDiagramReviewRepository";
import { getRelatedDiagramEvaluationCandidate } from "@/lib/v2/relatedDiagram/relatedDiagramSubmissionRepository";
import {
  listTeacherRelatedDiagramHistory,
  listTeacherRelatedDiagramStudentRows,
} from "@/lib/v2/relatedDiagram/relatedDiagramTeacherReview";

export async function listTeacherRelatedDiagramStudentRowsAction(
  milestoneId: string,
): Promise<
  | {
      ok: true;
      milestone: TeacherReviewMilestoneSummary;
      rows: TeacherStudentSubmissionRow[];
    }
  | { ok: false; kind: string; message: string }
> {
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
  const summary = await getTeacherMilestoneMeta(
    supabase,
    profile.organizationId,
    milestoneId,
  );
  if (summary.error) {
    return { ok: false, kind: "db_error", message: "課題情報を読み込めませんでした。" };
  }
  if (!summary.row || summary.row.milestoneType !== "related_diagram") {
    return { ok: false, kind: "not_found", message: "関連図課題が見つかりません。" };
  }
  const listed = await listTeacherRelatedDiagramStudentRows(
    supabase,
    profile.organizationId,
    milestoneId,
  );
  if (listed.error) {
    return { ok: false, kind: "db_error", message: "学生一覧を読み込めませんでした。" };
  }
  return { ok: true, milestone: summary.row, rows: listed.rows };
}

export async function getTeacherRelatedDiagramStudentDetailAction(input: {
  milestoneId: string;
  studentId: string;
  viewingSubmissionId?: string | null;
}): Promise<
  | {
      ok: true;
      milestone: TeacherReviewMilestoneSummary;
      student: TeacherStudentProfile;
      history: TeacherSubmissionHistoryItem[];
      candidateSubmissionId: string | null;
      viewingSubmissionId: string | null;
      isViewingCandidate: boolean;
      review: RelatedDiagramReviewRow | null;
      viewingSnapshot: {
        diagram: unknown;
        form3: unknown;
        knowledge: unknown;
      } | null;
    }
  | { ok: false; kind: string; message: string }
> {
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
  const [meta, student] = await Promise.all([
    getTeacherMilestoneMeta(supabase, profile.organizationId, input.milestoneId),
    getTeacherStudentProfile(supabase, profile.organizationId, input.studentId),
  ]);
  if (meta.error || student.error) {
    return { ok: false, kind: "db_error", message: "提出情報を読み込めませんでした。" };
  }
  if (!meta.row || meta.row.milestoneType !== "related_diagram" || !student.row) {
    return { ok: false, kind: "not_found", message: "関連図課題が見つかりません。" };
  }

  const candidate = await getRelatedDiagramEvaluationCandidate(
    supabase,
    profile.organizationId,
    input.milestoneId,
    input.studentId,
  );
  if (candidate.error) {
    return { ok: false, kind: "db_error", message: "評価対象を確認できませんでした。" };
  }

  const history = await listTeacherRelatedDiagramHistory(
    supabase,
    profile.organizationId,
    input.milestoneId,
    input.studentId,
    candidate.submissionId,
  );
  if (history.error) {
    return { ok: false, kind: "db_error", message: "提出履歴を読み込めませんでした。" };
  }

  const viewingId =
    input.viewingSubmissionId &&
    history.rows.some((r) => r.id === input.viewingSubmissionId)
      ? input.viewingSubmissionId
      : (candidate.submissionId ?? history.rows[0]?.id ?? null);
  const viewing = history.rows.find((r) => r.id === viewingId) ?? null;
  const snap = viewing?.snapshot as
    | { diagram?: unknown; form3?: unknown; knowledge?: unknown }
    | undefined;
  const reviewRes = viewingId
    ? await getRelatedDiagramReviewBySubmissionId(
        supabase,
        profile.organizationId,
        viewingId,
      )
    : { row: null, error: null };
  if (reviewRes.error) {
    return { ok: false, kind: "db_error", message: "評価を読み込めませんでした。" };
  }

  return {
    ok: true,
    milestone: meta.row,
    student: student.row,
    history: history.rows,
    candidateSubmissionId: candidate.submissionId,
    viewingSubmissionId: viewingId,
    isViewingCandidate: Boolean(viewingId && viewingId === candidate.submissionId),
    review: reviewRes.row,
    viewingSnapshot: viewing
      ? {
          diagram: snap?.diagram ?? null,
          form3: snap?.form3 ?? null,
          knowledge: snap?.knowledge ?? null,
        }
      : null,
  };
}
