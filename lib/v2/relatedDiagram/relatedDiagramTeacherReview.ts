import type { SupabaseClient } from "@supabase/supabase-js";
import {
  listActiveStudentsInOrg,
  type TeacherReviewDisplayStatus,
  type TeacherStudentProfile,
  type TeacherStudentReviewSummary,
  type TeacherStudentSubmissionRow,
  type TeacherSubmissionHistoryItem,
} from "@/lib/v2/assessment/teacherReviewRepository";
import { countRelatedDiagramRubricScores } from "./relatedDiagramRubric";
import { listRelatedDiagramReviewsForMilestone } from "./relatedDiagramReviewRepository";
import { listRelatedDiagramSubmissionsForMilestone } from "./relatedDiagramSubmissionRepository";

const RUBRIC_TOTAL = 5;

function reviewDisplayStatus(row: {
  status: "draft" | "completed";
  returnedAt: string | null;
  returnRevokedAt: string | null;
}): Exclude<TeacherReviewDisplayStatus, "no_candidate"> {
  if (row.status === "draft") return "draft";
  if (row.returnedAt && !row.returnRevokedAt) return "returned";
  if (row.returnedAt && row.returnRevokedAt) return "return_revoked";
  return "completed";
}

export async function listTeacherRelatedDiagramStudentRows(
  supabase: SupabaseClient,
  organizationId: string,
  milestoneId: string,
): Promise<{ rows: TeacherStudentSubmissionRow[]; error: { message?: string; code?: string } | null }> {
  const students = await listActiveStudentsInOrg(supabase, organizationId);
  if (students.error) return { rows: [], error: students.error };

  const [subs, reviews, cands] = await Promise.all([
    listRelatedDiagramSubmissionsForMilestone(supabase, organizationId, milestoneId),
    listRelatedDiagramReviewsForMilestone(supabase, organizationId, milestoneId),
    supabase
      .from("related_diagram_evaluation_candidates")
      .select("submission_id, student_user_id")
      .eq("organization_id", organizationId)
      .eq("assessment_milestone_id", milestoneId),
  ]);
  if (subs.error) return { rows: [], error: subs.error };
  if (reviews.error) return { rows: [], error: reviews.error };
  if (cands.error) return { rows: [], error: cands.error };

  const candByStudent = new Map<string, string>();
  for (const c of (cands.data ?? []) as Array<{
    submission_id: string;
    student_user_id: string;
  }>) {
    candByStudent.set(c.student_user_id, c.submission_id);
  }

  const reviewBySubmission = new Map<string, (typeof reviews.rows)[number]>();
  for (const r of reviews.rows) {
    if (!reviewBySubmission.has(r.relatedDiagramSubmissionId)) {
      reviewBySubmission.set(r.relatedDiagramSubmissionId, r);
    }
  }

  const actorIds = new Set<string>();
  for (const r of reviews.rows) {
    actorIds.add(r.updatedBy);
    if (r.completedBy) actorIds.add(r.completedBy);
  }
  const nameById = new Map<string, string>();
  if (actorIds.size > 0) {
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, display_name")
      .eq("organization_id", organizationId)
      .in("id", [...actorIds]);
    for (const p of (profiles ?? []) as Array<{
      id: string;
      display_name: string | null;
    }>) {
      nameById.set(p.id, String(p.display_name ?? "").trim() || p.id);
    }
  }

  const byStudent = new Map<string, typeof subs.rows>();
  for (const row of subs.rows) {
    const list = byStudent.get(row.studentUserId) ?? [];
    list.push(row);
    byStudent.set(row.studentUserId, list);
  }

  const seen = new Set<string>();
  const unique: TeacherStudentProfile[] = [];
  for (const student of students.rows) {
    if (seen.has(student.id)) continue;
    seen.add(student.id);
    unique.push(student);
  }

  const rows: TeacherStudentSubmissionRow[] = unique.map((student) => {
    const list = byStudent.get(student.id) ?? [];
    const latest = list[0] ?? null;
    const candidateId = candByStudent.get(student.id) ?? null;
    const hasCandidate = Boolean(candidateId);
    const isUnsubmitted = list.length === 0;
    const pendingLateSubmissionIds = list
      .filter(
        (s) => s.timingStatus === "late" && s.lateReviewStatus === "pending",
      )
      .map((s) => s.id)
      .reverse();

    let reviewSummary: TeacherStudentReviewSummary;
    if (!hasCandidate || !candidateId) {
      reviewSummary = {
        status: isUnsubmitted ? "no_candidate" : "no_candidate",
        reviewId: null,
        updatedAt: null,
        updatedByName: null,
        completedAt: null,
        completedByName: null,
        returnedAt: null,
        scoredCount: 0,
        rubricTotal: RUBRIC_TOTAL,
        hasOverallComment: false,
        canBulkComplete: false,
      };
    } else {
      const review = reviewBySubmission.get(candidateId) ?? null;
      if (!review) {
        reviewSummary = {
          status: "none",
          reviewId: null,
          updatedAt: null,
          updatedByName: null,
          completedAt: null,
          completedByName: null,
          returnedAt: null,
          scoredCount: 0,
          rubricTotal: RUBRIC_TOTAL,
          hasOverallComment: false,
          canBulkComplete: false,
        };
      } else {
        reviewSummary = {
          status: reviewDisplayStatus(review),
          reviewId: review.id,
          updatedAt: review.updatedAt,
          updatedByName: nameById.get(review.updatedBy) ?? null,
          completedAt: review.completedAt,
          completedByName: review.completedBy
            ? (nameById.get(review.completedBy) ?? null)
            : null,
          returnedAt: review.returnedAt,
          scoredCount: countRelatedDiagramRubricScores(review.rubricScores),
          rubricTotal: RUBRIC_TOTAL,
          hasOverallComment: review.overallComment.trim().length >= 1,
          canBulkComplete: false,
        };
      }
    }

    return {
      student,
      submissionCount: list.length,
      latestSubmittedAt: latest?.submittedAt ?? null,
      latestTimingStatus: latest?.timingStatus ?? null,
      latestLateReviewStatus: latest?.lateReviewStatus ?? null,
      latestDeadlineAtAtSubmit: null,
      hasCandidate,
      candidateSubmissionId: candidateId,
      hasActiveAiEvaluation: false,
      evaluationState: isUnsubmitted
        ? "not_submitted"
        : hasCandidate
          ? "unevaluated"
          : "no_candidate",
      reviewSummary,
      isUnsubmitted,
      isLate: latest?.timingStatus === "late",
      isPendingLateReview: pendingLateSubmissionIds.length > 0,
      pendingLateSubmissionIds,
    };
  });

  return { rows, error: null };
}

export async function listTeacherRelatedDiagramHistory(
  supabase: SupabaseClient,
  organizationId: string,
  milestoneId: string,
  studentId: string,
  candidateSubmissionId: string | null,
): Promise<{
  rows: TeacherSubmissionHistoryItem[];
  error: { message?: string; code?: string } | null;
}> {
  const [subs, reviews] = await Promise.all([
    listRelatedDiagramSubmissionsForMilestone(supabase, organizationId, milestoneId),
    listRelatedDiagramReviewsForMilestone(supabase, organizationId, milestoneId),
  ]);
  if (subs.error) return { rows: [], error: subs.error };
  if (reviews.error) return { rows: [], error: reviews.error };
  const reviewBySub = new Map(
    reviews.rows.map((r) => [r.relatedDiagramSubmissionId, r]),
  );
  const rows = subs.rows
    .filter((s) => s.studentUserId === studentId)
    .map((s): TeacherSubmissionHistoryItem => {
      const review = reviewBySub.get(s.id) ?? null;
      return {
        id: s.id,
        submissionNumber: s.submissionNumber,
        submittedAt: s.submittedAt,
        timingStatus: s.timingStatus === "late" ? "late" : "on_time",
        lateReviewStatus: s.lateReviewStatus,
        isEvaluationCandidate: candidateSubmissionId === s.id,
        reviewDisplayStatus: review ? reviewDisplayStatus(review) : "none",
        sourceVersions: s.sourceVersions,
        deadlineAtAtSubmit: null,
        snapshot: {
          diagram: s.diagramSnapshot,
          form3: s.form3Snapshot,
          knowledge: s.knowledgeSnapshot,
        },
      };
    });
  return { rows, error: null };
}
