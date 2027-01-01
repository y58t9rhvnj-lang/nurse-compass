import { notFound } from "next/navigation";
import { Suspense } from "react";
import { requireRole } from "@/lib/v2/auth/currentUser";
import { getTeacherStudentSubmissionDetailAction } from "@/app/v2/actions/assessmentReviews";
import { getTeacherRelatedDiagramStudentDetailAction } from "@/app/v2/actions/relatedDiagramTeacherReview";
import TeacherReviewStudentDetailClient from "@/components/v2/assessment/TeacherReviewStudentDetailClient";
import RelatedDiagramTeacherStudentDetailClient from "@/components/v2/relatedDiagram/RelatedDiagramTeacherStudentDetailClient";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import { getTeacherMilestoneMeta } from "@/lib/v2/assessment/teacherReviewRepository";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ milestoneId: string; studentId: string }>;
  searchParams?: Promise<{ submission?: string }>;
};

export default async function TeacherReviewStudentPage({
  params,
  searchParams,
}: Props) {
  const { milestoneId, studentId } = await params;
  const query = searchParams ? await searchParams : {};
  const profile = await requireRole("teacher", "admin");
  const supabase = await createServerSupabaseClient();
  const meta = await getTeacherMilestoneMeta(
    supabase,
    profile.organizationId,
    milestoneId,
  );
  if (meta.row?.milestoneType === "related_diagram") {
    const detail = await getTeacherRelatedDiagramStudentDetailAction({
      milestoneId,
      studentId,
      viewingSubmissionId: query.submission ?? null,
    });
    if (!detail.ok) {
      if (detail.kind === "not_found") notFound();
      return (
        <main className="mx-auto max-w-3xl px-6 py-10">
          <p className="text-sm text-rose-800">提出情報を読み込めませんでした。</p>
        </main>
      );
    }
    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-8 pb-16 sm:px-6">
        <Suspense
          fallback={
            <p className="text-sm text-slate-500">読み込み中…</p>
          }
        >
          <RelatedDiagramTeacherStudentDetailClient
            milestoneId={milestoneId}
            studentId={studentId}
            milestone={detail.milestone}
            student={detail.student}
            history={detail.history}
            candidateSubmissionId={detail.candidateSubmissionId}
            viewingSubmissionId={detail.viewingSubmissionId}
            isViewingCandidate={detail.isViewingCandidate}
            review={detail.review}
            viewingSnapshot={detail.viewingSnapshot}
          />
        </Suspense>
      </main>
    );
  }

  const detail = await getTeacherStudentSubmissionDetailAction({
    milestoneId,
    studentId,
  });

  if (!detail.ok) {
    if (detail.kind === "not_found") notFound();
    return (
      <main className="mx-auto max-w-3xl px-6 py-10">
        <p className="text-sm text-rose-800">提出情報を読み込めませんでした。</p>
      </main>
    );
  }

  const isFinal = detail.milestone.milestoneType === "final";

  return (
    <main
      className={
        isFinal
          ? "flex h-dvh min-h-0 flex-col overflow-hidden bg-slate-50"
          : "mx-auto w-full max-w-7xl px-4 py-8 sm:px-6"
      }
    >
      <Suspense
        fallback={
          <p className="text-sm text-slate-500">読み込み中…</p>
        }
      >
        <TeacherReviewStudentDetailClient
          milestoneId={milestoneId}
          studentId={studentId}
          initial={{
            milestone: detail.milestone,
            student: detail.student,
            history: detail.history,
            candidateSubmissionId: detail.candidateSubmissionId,
            viewingSubmissionId: detail.viewingSubmissionId,
            isViewingCandidate: detail.isViewingCandidate,
            readModel: detail.readModel,
          }}
        />
      </Suspense>
    </main>
  );
}
