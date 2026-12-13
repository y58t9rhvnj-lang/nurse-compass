"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { formatAssessmentDateTimeJa } from "@/lib/v2/assessment/formatAssessmentDate";
import {
  buildTeacherTimingDisplayLines,
  formatTeacherTimingDisplayText,
} from "@/lib/v2/assessment/teacherReviewTimingDisplay";
import type { AssessmentTimingStatus } from "@/lib/v2/assessment/types";
import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_OVERALL_LEVEL_LABEL,
  RELATED_DIAGRAM_REVIEW_COMMENT_MAX_CHARS,
  RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS,
  RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS,
  RELATED_DIAGRAM_RUBRIC_CRITERIA,
  RELATED_DIAGRAM_RUBRIC_LABELS,
  RELATED_DIAGRAM_SCORE_LEVELS,
  emptyRelatedDiagramRubricScores,
  relatedDiagramDiagnosticTotal,
  validateRelatedDiagramReviewComplete,
  type RelatedDiagramDiagnosticKey,
  type RelatedDiagramRubricScores,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import { isRelatedDiagramReviewCurrentlyReturned } from "@/lib/v2/relatedDiagram/relatedDiagramReviewDecision";
import type { RelatedDiagramReviewRow } from "@/lib/v2/relatedDiagram/relatedDiagramReviewRepository";
import type { RelatedDiagramAiChannel } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVerification";
import RelatedDiagramTeacherAiCandidatePanel from "./RelatedDiagramTeacherAiCandidatePanel";

const DIAGNOSTIC_SHORT: Record<RelatedDiagramDiagnosticKey, string> = {
  rd1_form3_continuity: "RD-1",
  rd2_relation_validity: "RD-2",
  rd3_cross_pattern_integration: "RD-3",
  rd4_nursing_problem_focus: "RD-4",
};

const SPLIT_REVIEW_MQ =
  "(min-width: 900px) and (orientation: landscape), (min-width: 1100px)";

export function useRelatedDiagramSplitReviewLayout(): boolean | null {
  const [matches, setMatches] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(SPLIT_REVIEW_MQ);
    const apply = () => setMatches(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    window.addEventListener("orientationchange", apply);
    window.addEventListener("resize", apply);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", apply);
    return () => {
      mq.removeEventListener("change", apply);
      window.removeEventListener("orientationchange", apply);
      window.removeEventListener("resize", apply);
      vv?.removeEventListener("resize", apply);
    };
  }, []);
  return matches;
}

function useBodyScrollLock(locked: boolean) {
  const scrollYRef = useRef(0);
  useEffect(() => {
    if (!locked) return;
    scrollYRef.current = window.scrollY;
    const { body, documentElement } = document;
    const previous = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
    };
    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollYRef.current}px`;
    body.style.width = "100%";
    documentElement.style.overscrollBehavior = "none";
    return () => {
      body.style.overflow = previous.overflow;
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.width = previous.width;
      documentElement.style.overscrollBehavior = "";
      window.scrollTo(0, scrollYRef.current);
    };
  }, [locked]);
}

function statusBadge(
  status: "draft" | "completed" | "returned" | "return_revoked" | null,
) {
  if (status === "returned") {
    return (
      <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-900">
        返却済み
      </span>
    );
  }
  if (status === "return_revoked") {
    return (
      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
        返却取消済み
      </span>
    );
  }
  if (status === "completed") {
    return (
      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-900">
        評価確定
      </span>
    );
  }
  if (status === "draft") {
    return (
      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
        下書き
      </span>
    );
  }
  return (
    <span className="rounded-full bg-slate-50 px-2.5 py-0.5 text-xs text-slate-500">
      未作成
    </span>
  );
}

function scoreChipClass(selected: boolean): string {
  if (selected) {
    return "border-2 border-slate-900 bg-slate-900 font-semibold text-white disabled:opacity-100";
  }
  return "border border-slate-300 bg-white font-semibold text-slate-900 disabled:opacity-100";
}

export type RelatedDiagramReviewTarget = {
  submissionId: string;
  submissionNumber: number;
  submittedAt: string;
  timingStatus: AssessmentTimingStatus;
  deadlineAtAtSubmit: string | null;
};

type PendingNav =
  | { kind: "close" }
  | { kind: "student"; studentId: string }
  | { kind: "list" };

export default function RelatedDiagramTeacherReviewPanel({
  review,
  reviewTarget,
  isEvaluationCandidate,
  milestoneTitle,
  milestoneDeadlineAt,
  studentDisplayName,
  studentIdsOrdered,
  currentStudentId,
  open,
  onOpenChange,
  onNavigateStudent,
  onNavigateList,
  onDirtyChange,
  listNavRequestId,
  busy,
  error,
  saveNotice,
  onSaveDraft,
  onComplete,
  onPublish,
  onRevoke,
  milestoneId,
  channel,
  onReviewAdopted,
  onEmphasize,
  hideAiTools = false,
}: {
  review: RelatedDiagramReviewRow | null;
  reviewTarget: RelatedDiagramReviewTarget | null;
  isEvaluationCandidate: boolean;
  milestoneTitle: string;
  milestoneDeadlineAt: string;
  studentDisplayName: string;
  studentIdsOrdered: string[];
  currentStudentId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigateStudent: (studentId: string) => void;
  onNavigateList: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  listNavRequestId?: number;
  busy: boolean;
  error?: string | null;
  saveNotice?: string | null;
  onSaveDraft: (input: {
    reviewId?: string | null;
    baseUpdatedAt?: string | null;
    rubricScores: RelatedDiagramRubricScores;
    overallComment: string;
    strengthsComment: string;
    nextStepsComment: string;
    missingInformationComment: string;
    privateNote: string;
  }) => Promise<boolean>;
  onComplete: (input: {
    reviewId: string;
    baseUpdatedAt: string;
    rubricScores: RelatedDiagramRubricScores;
    overallComment: string;
    strengthsComment: string;
    nextStepsComment: string;
    missingInformationComment: string;
    privateNote: string;
  }) => Promise<boolean>;
  onPublish: (input: { reviewId: string; baseUpdatedAt: string }) => Promise<boolean>;
  onRevoke: (input: {
    reviewId: string;
    baseUpdatedAt: string;
    reason: string;
  }) => Promise<boolean>;
  milestoneId: string;
  channel: RelatedDiagramAiChannel;
  onReviewAdopted?: (review: RelatedDiagramReviewRow) => void;
  onEmphasize?: (cardIds: string[], connectionIds: string[]) => void;
  hideAiTools?: boolean;
}) {
  const isSplitReview = useRelatedDiagramSplitReviewLayout();
  useBodyScrollLock(open && isSplitReview === false);

  const [scores, setScores] = useState<RelatedDiagramRubricScores>(
    review?.rubricScores ?? emptyRelatedDiagramRubricScores(),
  );
  const [overallComment, setOverallComment] = useState(review?.overallComment ?? "");
  const [strengthsComment, setStrengthsComment] = useState(
    review?.strengthsComment ?? "",
  );
  const [nextStepsComment, setNextStepsComment] = useState(
    review?.nextStepsComment ?? "",
  );
  const [missingInformationComment, setMissingInformationComment] = useState(
    review?.missingInformationComment ?? "",
  );
  const [privateNote, setPrivateNote] = useState(review?.privateNote ?? "");
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);
  const [pendingNav, setPendingNav] = useState<PendingNav | null>(null);

  useEffect(() => {
    setScores(review?.rubricScores ?? emptyRelatedDiagramRubricScores());
    setOverallComment(review?.overallComment ?? "");
    setStrengthsComment(review?.strengthsComment ?? "");
    setNextStepsComment(review?.nextStepsComment ?? "");
    setMissingInformationComment(review?.missingInformationComment ?? "");
    setPrivateNote(review?.privateNote ?? "");
    setRevokeReason("");
    setPendingNav(null);
  }, [review]);

  const diagnosticTotal = relatedDiagramDiagnosticTotal(scores);
  const completeGate = validateRelatedDiagramReviewComplete(scores);
  const returned = review
    ? isRelatedDiagramReviewCurrentlyReturned(review)
    : false;
  const returnRevoked = Boolean(
    review?.status === "completed" && review.returnRevokedAt,
  );
  const completed = review?.status === "completed";
  const draft = !review || review.status === "draft";
  const readOnly = completed;

  const dirty = useMemo(() => {
    const base = review?.rubricScores ?? emptyRelatedDiagramRubricScores();
    for (const key of RELATED_DIAGRAM_DIAGNOSTIC_KEYS) {
      if ((scores[key] ?? null) !== (base[key] ?? null)) return true;
    }
    if ((scores.overall_level ?? null) !== (base.overall_level ?? null)) {
      return true;
    }
    return (
      overallComment !== (review?.overallComment ?? "") ||
      strengthsComment !== (review?.strengthsComment ?? "") ||
      nextStepsComment !== (review?.nextStepsComment ?? "") ||
      missingInformationComment !== (review?.missingInformationComment ?? "") ||
      privateNote !== (review?.privateNote ?? "")
    );
  }, [
    missingInformationComment,
    nextStepsComment,
    overallComment,
    privateNote,
    review,
    scores,
    strengthsComment,
  ]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const reviewDisplayStatus:
    | "draft"
    | "completed"
    | "returned"
    | "return_revoked"
    | null = !review
    ? null
    : returned
      ? "returned"
      : returnRevoked
        ? "return_revoked"
        : review.status === "completed"
          ? "completed"
          : "draft";

  const navIndex = studentIdsOrdered.indexOf(currentStudentId);
  const prevStudentId =
    navIndex > 0 ? studentIdsOrdered[navIndex - 1] : undefined;
  const nextStudentId =
    navIndex >= 0 && navIndex < studentIdsOrdered.length - 1
      ? studentIdsOrdered[navIndex + 1]
      : undefined;
  const navBlocked = busy || pendingNav != null || revokeDialogOpen;

  const executePendingNav = (nav: PendingNav) => {
    setPendingNav(null);
    if (nav.kind === "close") onOpenChange(false);
    else if (nav.kind === "list") onNavigateList();
    else onNavigateStudent(nav.studentId);
  };

  const requestNav = (nav: PendingNav) => {
    if (dirty && draft) {
      setPendingNav(nav);
      return;
    }
    executePendingNav(nav);
  };

  const requestClose = () => requestNav({ kind: "close" });

  useEffect(() => {
    if (!listNavRequestId || listNavRequestId <= 0) return;
    if (pendingNav != null || revokeDialogOpen) return;
    requestNav({ kind: "list" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signal only
  }, [listNavRequestId]);

  const commentPayload = {
    rubricScores: scores,
    overallComment,
    strengthsComment,
    nextStepsComment,
    missingInformationComment,
    privateNote,
  };

  const timingText = reviewTarget
    ? formatTeacherTimingDisplayText(
        buildTeacherTimingDisplayLines({
          timingStatus: reviewTarget.timingStatus,
          submittedAt: reviewTarget.submittedAt,
          currentDeadlineAt: milestoneDeadlineAt,
          deadlineAtAtSubmit: reviewTarget.deadlineAtAtSubmit,
        }),
      )
    : null;

  const completedBanner =
    readOnly && review ? (
      <div
        className={`rounded-lg border px-3 py-2 text-xs ${
          returned
            ? "border-sky-200 bg-sky-50 text-sky-950"
            : returnRevoked
              ? "border-amber-200 bg-amber-50 text-amber-950"
              : "border-emerald-200 bg-emerald-50 text-emerald-950"
        }`}
      >
        <p className="font-semibold">
          {returned
            ? "学生へ返却済み"
            : returnRevoked
              ? "返却取消済み（評価確定）"
              : "評価確定済み"}
        </p>
        <p className="mt-1">
          確定日時：
          {review.completedAt
            ? formatAssessmentDateTimeJa(review.completedAt)
            : "—"}
        </p>
        {returned && review.returnedAt ? (
          <p className="mt-1">
            返却日時：{formatAssessmentDateTimeJa(review.returnedAt)}
          </p>
        ) : null}
        <p className="mt-1 opacity-90">
          {returned
            ? "編集するには、先に返却を取り消してください。"
            : "確定済みの点数と公開コメントは変更できません。"}
        </p>
      </div>
    ) : null;

  const formBody: ReactNode = !reviewTarget ? (
    <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-4 text-sm text-slate-600">
      現在、評価対象となる提出はありません。
    </p>
  ) : (
    <>
      <button
        type="button"
        className="min-h-11 text-left text-sm font-medium text-sky-700"
        onClick={() => setCriteriaOpen((v) => !v)}
      >
        {criteriaOpen ? "評価基準を閉じる" : "評価基準を確認する"}
      </button>
      {criteriaOpen ? (
        <ul className="mb-3 space-y-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
          {RELATED_DIAGRAM_DIAGNOSTIC_KEYS.map((key) => (
            <li key={key}>
              <span className="font-semibold">
                {DIAGNOSTIC_SHORT[key]} {RELATED_DIAGRAM_RUBRIC_LABELS[key]}
              </span>
              ：{RELATED_DIAGRAM_RUBRIC_CRITERIA[key]}
              <ul className="mt-1 space-y-0.5 pl-3">
                {RELATED_DIAGRAM_SCORE_LEVELS.map((level) => (
                  <li key={level.value}>
                    {level.value}：
                    {RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS[key][level.value]}
                  </li>
                ))}
              </ul>
            </li>
          ))}
          <li>
            <span className="font-semibold">{RELATED_DIAGRAM_OVERALL_LEVEL_LABEL}</span>
            ：{RELATED_DIAGRAM_RUBRIC_CRITERIA.overall_level}
            <ul className="mt-1 space-y-0.5 pl-3">
              {RELATED_DIAGRAM_SCORE_LEVELS.map((level) => (
                <li key={level.value}>
                  Level {level.value}：
                  {RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS[level.value]}
                </li>
              ))}
            </ul>
          </li>
        </ul>
      ) : null}

      {!isEvaluationCandidate ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          現在閲覧中の提出は最新の評価候補ではありません。
          <br />
          資料と評価はこの提出番号に対応しています。新たに確定できるのは評価候補の1件だけです。すでに確定した評価は、この提出に紐づいたまま学生へ返却できます。
        </p>
      ) : null}

      <div className="space-y-4">
        {RELATED_DIAGRAM_DIAGNOSTIC_KEYS.map((key) => (
          <ScoreRow
            key={key}
            label={`${DIAGNOSTIC_SHORT[key]} ${RELATED_DIAGRAM_RUBRIC_LABELS[key]}`}
            value={scores[key] ?? null}
            disabled={!draft || busy}
            onChange={(value) =>
              setScores((prev) => ({ ...prev, [key]: value }))
            }
          />
        ))}
        <p className="text-sm text-slate-700">
          診断合計：
          {diagnosticTotal == null ? "—（4項目入力後）" : `${diagnosticTotal} / 20`}
          <span className="ml-2 text-xs text-slate-500">
            参考値です。総合到達レベルには自動入力しません。
          </span>
        </p>
        <ScoreRow
          label={RELATED_DIAGRAM_OVERALL_LEVEL_LABEL}
          value={scores.overall_level ?? null}
          disabled={!draft || busy}
          onChange={(value) =>
            setScores((prev) => ({ ...prev, overall_level: value }))
          }
        />
        {!completeGate.ok && completeGate.code === "level_gate" ? (
          <p className="text-xs text-rose-700">{completeGate.message}</p>
        ) : null}
      </div>

      <div className="mt-6 space-y-3">
        <CommentField
          label="全体コメント"
          value={overallComment}
          disabled={!draft || busy}
          onChange={setOverallComment}
        />
        <CommentField
          label="よい点"
          value={strengthsComment}
          disabled={!draft || busy}
          onChange={setStrengthsComment}
        />
        <CommentField
          label="次に考えること"
          value={nextStepsComment}
          disabled={!draft || busy}
          onChange={setNextStepsComment}
        />
        <CommentField
          label="不足情報・不確実性"
          value={missingInformationComment}
          disabled={!draft || busy}
          onChange={setMissingInformationComment}
        />
        <div>
          <label className="text-sm font-medium text-slate-900">
            内部メモ
            <span className="ml-1 text-xs font-normal text-slate-500">
              （学生非公開）
            </span>
          </label>
          <textarea
            className="mt-1 min-h-24 w-full rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
            value={privateNote}
            disabled={!draft || busy}
            maxLength={RELATED_DIAGRAM_REVIEW_COMMENT_MAX_CHARS}
            onChange={(e) => setPrivateNote(e.target.value)}
          />
        </div>
      </div>
      {hideAiTools ? null : <RelatedDiagramTeacherAiCandidatePanel
        milestoneId={milestoneId}
        studentId={currentStudentId}
        submissionId={reviewTarget.submissionId}
        reviewId={review?.id ?? null}
        reviewUpdatedAt={review?.updatedAt ?? null}
        channel={channel}
        currentDraft={{
          rubricScores: scores,
          overallComment,
          strengthsComment,
          nextStepsComment,
          missingInformationComment,
        }}
        readOnly={!draft}
        onEmphasize={onEmphasize}
        onAdopted={(result) => {
          setScores(result.review.rubricScores);
          setOverallComment(result.review.overallComment);
          setStrengthsComment(result.review.strengthsComment);
          setNextStepsComment(result.review.nextStepsComment);
          setMissingInformationComment(result.review.missingInformationComment);
          setPrivateNote(result.review.privateNote);
          onReviewAdopted?.(result.review);
        }}
      />}
    </>
  );

  const footerActions: ReactNode = (
    <div className="sticky bottom-0 shrink-0 space-y-2 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {busy ? <p className="text-xs text-slate-500">保存中…</p> : null}
      {!busy && saveNotice ? (
        <p className="text-xs text-emerald-800">{saveNotice}</p>
      ) : null}
      {review && !busy && !saveNotice && review.status === "draft" ? (
        <p className="text-xs text-slate-500">
          最終保存：{formatAssessmentDateTimeJa(review.updatedAt)}
        </p>
      ) : null}
      {!busy && error ? <p className="text-xs text-rose-800">{error}</p> : null}

      {reviewTarget && draft ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            disabled={busy}
            className="flex min-h-11 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 disabled:opacity-50"
            onClick={() =>
              onSaveDraft({
                reviewId: review?.id ?? null,
                baseUpdatedAt: review?.updatedAt ?? null,
                ...commentPayload,
              })
            }
          >
            下書き保存
          </button>
          <button
            type="button"
            disabled={
              busy || !review || !completeGate.ok || !isEvaluationCandidate
            }
            className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-emerald-700 text-sm font-medium text-white disabled:opacity-50"
            onClick={() => {
              if (!review) return;
              onComplete({
                reviewId: review.id,
                baseUpdatedAt: review.updatedAt,
                ...commentPayload,
              });
            }}
          >
            評価を確定
          </button>
        </div>
      ) : null}
      {reviewTarget && completed && !returned ? (
        <button
          type="button"
          disabled={busy || !review}
          className="flex min-h-11 w-full items-center justify-center rounded-lg bg-sky-700 text-sm font-medium text-white disabled:opacity-50"
          onClick={() => {
            if (!review) return;
            onPublish({
              reviewId: review.id,
              baseUpdatedAt: review.updatedAt,
            });
          }}
        >
          学生へ返却
        </button>
      ) : null}
      {reviewTarget && returned && review ? (
        <button
          type="button"
          disabled={busy}
          className="flex min-h-11 w-full items-center justify-center rounded-lg border border-amber-400 bg-amber-50 text-sm font-medium text-amber-950 disabled:opacity-50"
          onClick={() => {
            setRevokeReason("");
            setRevokeDialogOpen(true);
          }}
        >
          返却を取り消す
        </button>
      ) : null}
    </div>
  );

  const revokeDialog = revokeDialogOpen ? (
    <div className="absolute inset-0 z-30 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center">
      <div
        role="alertdialog"
        aria-labelledby="rd-revoke-return-title"
        className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl"
      >
        <p
          id="rd-revoke-return-title"
          className="text-sm font-semibold text-slate-900"
        >
          学生への返却を取り消します。
          <br />
          学生画面ではこの評価が表示されなくなります。
        </p>
        <label className="mt-3 block text-xs font-medium text-slate-700">
          取消理由（必須）
          <textarea
            className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            maxLength={1000}
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            placeholder="取消理由を入力"
          />
        </label>
        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            disabled={busy || revokeReason.trim().length < 1 || !review}
            className="flex min-h-11 items-center justify-center rounded-lg bg-amber-700 text-sm font-medium text-white disabled:opacity-50"
            onClick={() => {
              if (!review) return;
              onRevoke({
                reviewId: review.id,
                baseUpdatedAt: review.updatedAt,
                reason: revokeReason,
              });
              setRevokeDialogOpen(false);
            }}
          >
            返却を取り消す
          </button>
          <button
            type="button"
            className="flex min-h-11 items-center justify-center rounded-lg text-sm text-slate-600"
            onClick={() => {
              setRevokeDialogOpen(false);
              setRevokeReason("");
            }}
          >
            キャンセル
          </button>
        </div>
      </div>
    </div>
  ) : null;

  const dirtyDialog =
    pendingNav != null ? (
      <div className="absolute inset-0 z-20 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center">
        <div
          role="alertdialog"
          className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl"
        >
          <p className="text-sm font-semibold text-slate-900">
            保存していない評価内容があります。
            <br />
            このまま移動すると入力内容は失われます。
          </p>
          <div className="mt-4 flex flex-col gap-2">
            {reviewTarget && draft ? (
              <button
                type="button"
                disabled={busy}
                className="flex min-h-11 items-center justify-center rounded-lg bg-slate-900 text-sm font-medium text-white disabled:opacity-50"
                onClick={() => {
                  void (async () => {
                    const ok = await onSaveDraft({
                      reviewId: review?.id ?? null,
                      baseUpdatedAt: review?.updatedAt ?? null,
                      ...commentPayload,
                    });
                    if (ok) executePendingNav(pendingNav);
                  })();
                }}
              >
                下書き保存して移動
              </button>
            ) : null}
            <button
              type="button"
              className="flex min-h-11 items-center justify-center rounded-lg border border-slate-300 text-sm font-medium"
              onClick={() => executePendingNav(pendingNav)}
            >
              保存せず移動
            </button>
            <button
              type="button"
              className="flex min-h-11 items-center justify-center rounded-lg text-sm text-slate-600"
              onClick={() => setPendingNav(null)}
            >
              キャンセル
            </button>
          </div>
        </div>
      </div>
    ) : null;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {open ? (
          <button
            type="button"
            className="flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800"
            onClick={requestClose}
          >
            評価を閉じる
          </button>
        ) : (
          <button
            type="button"
            className="flex min-h-11 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white"
            onClick={() => onOpenChange(true)}
          >
            評価を開く
          </button>
        )}
        {!reviewTarget ? (
          <span className="rounded-full bg-slate-50 px-2.5 py-0.5 text-xs text-slate-500">
            評価対象なし
          </span>
        ) : (
          statusBadge(reviewDisplayStatus)
        )}
      </div>
      {!open && !reviewTarget ? (
        <p className="mt-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
          現在、評価対象となる提出はありません。
        </p>
      ) : null}

      <div
        className={
          !open
            ? "pointer-events-none fixed inset-0 z-50 hidden"
            : isSplitReview === false
              ? "fixed inset-0 z-50 flex flex-col"
              : "pointer-events-none fixed inset-0 z-50 flex flex-row"
        }
        aria-hidden={!open}
      >
        {isSplitReview === false ? (
          <button
            type="button"
            aria-label="評価パネルを閉じる"
            className="absolute inset-0 bg-slate-900/40"
            onClick={requestClose}
          />
        ) : null}

        <aside
          role={isSplitReview === false ? "dialog" : "complementary"}
          aria-modal={isSplitReview === false ? true : undefined}
          aria-label="関連図評価"
          className={
            isSplitReview === false
              ? "pointer-events-auto relative z-10 ml-auto mt-auto flex h-[min(92dvh,100%)] w-full flex-col rounded-t-2xl border-slate-200 bg-white shadow-xl"
              : "pointer-events-auto relative z-10 ml-auto flex h-dvh w-[clamp(26.25rem,42vw,35rem)] min-w-[26.25rem] max-w-[35rem] flex-col border-l border-slate-200 bg-white shadow-xl"
          }
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sticky top-0 z-10 shrink-0 space-y-2 border-b border-slate-100 bg-white px-3 py-2.5 sm:px-4">
            <div className="flex flex-nowrap items-center gap-1.5">
              <button
                type="button"
                className="flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-800 disabled:opacity-40"
                disabled={navBlocked}
                onClick={requestClose}
              >
                閉じる
              </button>
              <button
                type="button"
                aria-label="学生提出一覧へ戻る"
                className="flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-800 disabled:opacity-40"
                disabled={navBlocked}
                onClick={() => requestNav({ kind: "list" })}
              >
                一覧
              </button>
              <button
                type="button"
                aria-label="前の学生"
                disabled={!prevStudentId || navBlocked}
                className="flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 px-2 text-sm font-semibold text-slate-800 disabled:opacity-40"
                onClick={() => {
                  if (!prevStudentId) return;
                  requestNav({ kind: "student", studentId: prevStudentId });
                }}
              >
                <span aria-hidden>←</span>
                <span className="hidden sm:inline">前</span>
              </button>
              <div className="min-w-0 flex-1 px-1 text-center">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {studentDisplayName}
                </p>
                <p className="text-[11px] tabular-nums text-slate-500">
                  {navIndex >= 0
                    ? `${navIndex + 1} / ${studentIdsOrdered.length}`
                    : `— / ${studentIdsOrdered.length}`}
                </p>
              </div>
              <button
                type="button"
                aria-label="次の学生"
                disabled={!nextStudentId || navBlocked}
                className="flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 px-2 text-sm font-semibold text-slate-800 disabled:opacity-40"
                onClick={() => {
                  if (!nextStudentId) return;
                  requestNav({ kind: "student", studentId: nextStudentId });
                }}
              >
                <span className="hidden sm:inline">次</span>
                <span aria-hidden>→</span>
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              {!reviewTarget ? (
                <span className="rounded-full bg-slate-50 px-2 py-0.5 text-slate-500">
                  評価対象なし
                </span>
              ) : (
                statusBadge(reviewDisplayStatus)
              )}
              <span className="truncate">{milestoneTitle}</span>
              {reviewTarget ? (
                <span className="shrink-0 text-slate-500">
                  第{reviewTarget.submissionNumber}回
                </span>
              ) : null}
            </div>
            {reviewTarget ? (
              <details className="text-xs text-slate-600">
                <summary className="cursor-pointer select-none text-slate-500">
                  評価対象の詳細
                </summary>
                <dl className="mt-1.5 space-y-1 rounded-lg bg-slate-50 px-2.5 py-2">
                  <div>
                    <dt className="inline text-slate-500">提出日時：</dt>
                    <dd className="inline">
                      {formatAssessmentDateTimeJa(reviewTarget.submittedAt)}
                    </dd>
                  </div>
                  {timingText ? (
                    <dd className="whitespace-pre-line leading-snug text-slate-700">
                      {timingText}
                    </dd>
                  ) : null}
                </dl>
              </details>
            ) : null}
            {readOnly ? completedBanner : null}
          </div>

          <div
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 [-webkit-overflow-scrolling:touch]"
            style={{ touchAction: "pan-y" }}
          >
            {formBody}
          </div>
          {footerActions}
          {dirtyDialog}
          {revokeDialog}
        </aside>
      </div>
    </div>
  );
}

function ScoreRow({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: number | null;
  disabled: boolean;
  onChange: (value: number | null) => void;
}) {
  return (
    <div>
      <p className="text-sm font-medium text-slate-900">{label}</p>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={disabled}
          aria-pressed={value == null}
          className={`flex h-11 min-w-11 items-center justify-center rounded-lg text-sm ${scoreChipClass(
            value == null,
          )}`}
          onClick={() => onChange(null)}
        >
          —
        </button>
        {RELATED_DIAGRAM_SCORE_LEVELS.map((level) => {
          const selected = value === level.value;
          return (
            <button
              key={level.value}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              title={level.label}
              className={`flex h-11 min-w-11 items-center justify-center rounded-lg text-sm ${scoreChipClass(
                selected,
              )}`}
              onClick={() => onChange(level.value)}
            >
              {level.value}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function CommentField({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block text-sm text-slate-800">
      <span className="font-medium">{label}</span>
      <textarea
        value={value}
        disabled={disabled}
        maxLength={RELATED_DIAGRAM_REVIEW_COMMENT_MAX_CHARS}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
      />
    </label>
  );
}
