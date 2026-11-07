"use client";

import { useTransition } from "react";
import { reviewLateRelatedDiagramSubmissionAction } from "@/app/v2/actions/relatedDiagramSubmission";
import { lateReviewStatusLabel } from "@/lib/v2/assessment/teacherReviewLabels";
import type { AssessmentLateReviewStatus } from "@/lib/v2/assessment/types";

export default function RelatedDiagramLateReviewActions({
  submissionId,
  lateReviewStatus,
  timingIsLate,
  onDone,
  reviewLate,
}: {
  submissionId: string;
  lateReviewStatus: AssessmentLateReviewStatus | null;
  timingIsLate: boolean;
  onDone: () => void;
  reviewLate?: typeof reviewLateRelatedDiagramSubmissionAction;
}) {
  const [pending, startTransition] = useTransition();

  if (!timingIsLate || !lateReviewStatus) {
    return <span className="text-xs text-slate-500">—</span>;
  }
  if (lateReviewStatus !== "pending") {
    return (
      <span className="text-xs font-medium text-slate-700">
        {lateReviewStatusLabel(lateReviewStatus)}
      </span>
    );
  }

  const run = (decision: "approved" | "rejected") => {
    const confirmMsg =
      decision === "approved"
        ? "この期限後提出を評価対象として承認します。\n現在の評価対象が変更される場合があります。"
        : "この期限後提出を評価対象外とします。";
    if (!window.confirm(confirmMsg)) return;
    startTransition(async () => {
      const res = await (reviewLate ?? reviewLateRelatedDiagramSubmissionAction)({
        submissionId,
        decision,
      });
      if (res.ok) onDone();
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-amber-900">教員確認待ち</span>
      <button
        type="button"
        disabled={pending}
        className="min-h-11 rounded-lg border border-emerald-200 px-3 text-xs text-emerald-800 disabled:opacity-50"
        onClick={() => run("approved")}
      >
        承認
      </button>
      <button
        type="button"
        disabled={pending}
        className="min-h-11 rounded-lg border border-rose-200 px-3 text-xs text-rose-800 disabled:opacity-50"
        onClick={() => run("rejected")}
      >
        却下
      </button>
    </div>
  );
}
