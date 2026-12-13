"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type MouseEvent,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  completeRelatedDiagramReviewAction,
  returnRelatedDiagramReviewAction,
  revokeReturnedRelatedDiagramReviewAction,
  saveRelatedDiagramReviewDraftAction,
} from "@/app/v2/actions/relatedDiagramReviewWrite";
import {
  getTeacherRelatedDiagramStudentDetailAction,
  listTeacherRelatedDiagramStudentRowsAction,
} from "@/app/v2/actions/relatedDiagramTeacherReview";
import RelatedDiagramLateReviewActions from "./RelatedDiagramLateReviewActions";
import RelatedDiagramAiExchangePanel from "./RelatedDiagramAiExchangePanel";
import RelatedDiagramSubmissionViewer from "./RelatedDiagramSubmissionViewer";
import RelatedDiagramTeacherReviewPanel, {
  useRelatedDiagramSplitReviewLayout,
} from "./RelatedDiagramTeacherReviewPanel";
import RelatedDiagramTeacherAiExportDialog from "./RelatedDiagramTeacherAiExportDialog";
import RelatedDiagramTeacherAiImportDialog from "./RelatedDiagramTeacherAiImportDialog";
import { RELATED_DIAGRAM_AI_EVALUATION_PROMPT } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiJudgment";
import { relatedDiagramAiChannelForStudent } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVerification";
import { SnapshotForm3Readonly } from "@/components/v2/assessment/SnapshotReadonlyPanels";
import { TeacherTimingDisplayBlock } from "@/components/v2/assessment/TeacherTimingDisplayBlock";
import { formatAssessmentDateTimeJa } from "@/lib/v2/assessment/formatAssessmentDate";
import {
  evaluationTypeLabel,
  formatSubmissionScopeJa,
} from "@/lib/v2/assessment/submissionScope";
import {
  reviewDisplayStatusLabel,
  studentIdLabel,
} from "@/lib/v2/assessment/teacherReviewLabels";
import {
  loadTeacherReviewOrder,
  loadTeacherReviewOrderPayload,
} from "@/lib/v2/assessment/teacherReviewOrderStorage";
import {
  buildTeacherTimingDisplayLines,
  formatTeacherTimingDisplayText,
} from "@/lib/v2/assessment/teacherReviewTimingDisplay";
import type {
  TeacherReviewMilestoneSummary,
  TeacherStudentProfile,
  TeacherSubmissionHistoryItem,
} from "@/lib/v2/assessment/teacherReviewRepository";
import type { RelatedDiagramReviewRow } from "@/lib/v2/relatedDiagram/relatedDiagramReviewRepository";
import { form3DataFromRelatedDiagramSnapshot } from "@/lib/v2/relatedDiagram/relatedDiagramSnapshotRead";
import type { RelatedDiagramRubricScores } from "@/lib/v2/relatedDiagram/relatedDiagramRubric";

type TabKey = "overview" | "related_diagram" | "form3" | "history";

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: "overview", label: "概要" },
  { key: "related_diagram", label: "関連図" },
  { key: "form3", label: "様式3" },
  { key: "history", label: "提出履歴" },
];

function sourceVersionsLabel(raw: unknown): string {
  if (!raw || typeof raw !== "object") return "—";
  const o = raw as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof o.relatedDiagram === "number") parts.push(`関連図 v${o.relatedDiagram}`);
  if (typeof o.form3 === "number") parts.push(`様式3 v${o.form3}`);
  return parts.length > 0 ? parts.join("・") : "—";
}

function commentsOf(input: {
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
  rubricScores: RelatedDiagramRubricScores;
}) {
  return input;
}

export default function RelatedDiagramTeacherStudentDetailClient({
  milestoneId,
  studentId: initialStudentId,
  milestone: initialMilestone,
  student: initialStudent,
  history: initialHistory,
  candidateSubmissionId: initialCandidateId,
  viewingSubmissionId: initialViewingId,
  isViewingCandidate: initialIsCandidate,
  review: initialReview,
  viewingSnapshot: initialSnapshot,
  adapters,
  hideAiTools = false,
  localAiExchange = false,
  disableRouteSync = false,
  onNavigateList,
}: {
  milestoneId: string;
  studentId: string;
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
  adapters?: {
    getDetail: typeof getTeacherRelatedDiagramStudentDetailAction;
    listRows: typeof listTeacherRelatedDiagramStudentRowsAction;
    saveDraft: typeof saveRelatedDiagramReviewDraftAction;
    complete: typeof completeRelatedDiagramReviewAction;
    returnReview: typeof returnRelatedDiagramReviewAction;
    revoke: typeof revokeReturnedRelatedDiagramReviewAction;
    reviewLate?: typeof import("@/app/v2/actions/relatedDiagramSubmission").reviewLateRelatedDiagramSubmissionAction;
  };
  hideAiTools?: boolean;
  /** Demo-only export/import. Does not call Supabase. */
  localAiExchange?: boolean;
  disableRouteSync?: boolean;
  onNavigateList?: () => void;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const isSplitReview = useRelatedDiagramSplitReviewLayout();
  const getDetail =
    adapters?.getDetail ?? getTeacherRelatedDiagramStudentDetailAction;
  const listRows =
    adapters?.listRows ?? listTeacherRelatedDiagramStudentRowsAction;
  const saveDraft =
    adapters?.saveDraft ?? saveRelatedDiagramReviewDraftAction;
  const completeReview =
    adapters?.complete ?? completeRelatedDiagramReviewAction;
  const publishReview =
    adapters?.returnReview ?? returnRelatedDiagramReviewAction;
  const revokeReview =
    adapters?.revoke ?? revokeReturnedRelatedDiagramReviewAction;

  const listHref = useMemo(() => {
    const params = new URLSearchParams();
    const filterFromUrl = searchParams.get("filter");
    const sortFromUrl = searchParams.get("sort");
    const stored =
      typeof window !== "undefined"
        ? loadTeacherReviewOrderPayload(milestoneId)
        : null;
    const filter = filterFromUrl ?? stored?.filter ?? null;
    const sort = sortFromUrl ?? stored?.sort ?? null;
    if (filter && filter !== "all") params.set("filter", filter);
    if (sort && sort !== "name") params.set("sort", sort);
    const q = params.toString();
    return q
      ? `/v2/teacher/reviews/${milestoneId}?${q}`
      : `/v2/teacher/reviews/${milestoneId}`;
  }, [milestoneId, searchParams]);

  const [studentId, setStudentId] = useState(initialStudentId);
  const [tab, setTab] = useState<TabKey>("overview");
  const [milestone, setMilestone] = useState(initialMilestone);
  const [student, setStudent] = useState(initialStudent);
  const [history, setHistory] = useState(initialHistory);
  const [candidateSubmissionId, setCandidateSubmissionId] = useState(
    initialCandidateId,
  );
  const [viewingSubmissionId, setViewingSubmissionId] = useState(
    initialViewingId,
  );
  const [isViewingCandidate, setIsViewingCandidate] =
    useState(initialIsCandidate);
  const [review, setReview] = useState(initialReview);
  const [viewingSnapshot, setViewingSnapshot] = useState(initialSnapshot);
  const [aiRequestId, setAiRequestId] = useState(() => crypto.randomUUID());
  const [aiEmphasis, setAiEmphasis] = useState({
    cards: [] as string[],
    connections: [] as string[],
  });
  const [error, setError] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(
    () => searchParams.get("review") === "open",
  );
  const [studentIdsOrdered, setStudentIdsOrdered] = useState<string[]>([
    initialStudentId,
  ]);
  const [reviewDirty, setReviewDirty] = useState(false);
  const [listNavRequestId, setListNavRequestId] = useState(0);
  const [pending, setPending] = useState(false);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);

  useEffect(() => {
    setAiRequestId(crypto.randomUUID());
    setAiEmphasis({ cards: [], connections: [] });
  }, [viewingSubmissionId]);

  const viewing = history.find((h) => h.id === viewingSubmissionId) ?? null;
  const candidate = history.find((h) => h.id === candidateSubmissionId) ?? null;
  const form3 = form3DataFromRelatedDiagramSnapshot(
    viewingSnapshot?.form3 ?? null,
  );

  const reviewTarget = viewing
    ? {
        submissionId: viewing.id,
        submissionNumber: viewing.submissionNumber,
        submittedAt: viewing.submittedAt,
        timingStatus: viewing.timingStatus,
        deadlineAtAtSubmit: viewing.deadlineAtAtSubmit,
      }
    : null;

  useEffect(() => {
    const fromStorage = loadTeacherReviewOrder(milestoneId, studentId);
    if (fromStorage) {
      setStudentIdsOrdered(fromStorage);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await listRows(milestoneId);
      if (cancelled || !res.ok) {
        setStudentIdsOrdered((prev) =>
          prev.includes(studentId) ? prev : [studentId],
        );
        return;
      }
      const ids = [...res.rows]
        .sort((a, b) =>
          a.student.displayName.localeCompare(b.student.displayName, "ja"),
        )
        .map((r) => r.student.id);
      setStudentIdsOrdered(ids.includes(studentId) ? ids : [studentId, ...ids]);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listRows, milestoneId]);

  useEffect(() => {
    setStudentIdsOrdered((prev) =>
      prev.includes(studentId) ? prev : [studentId, ...prev],
    );
  }, [studentId]);

  useEffect(() => {
    setReviewOpen(searchParams.get("review") === "open");
  }, [searchParams]);

  useEffect(() => {
    setStudentId(initialStudentId);
    setMilestone(initialMilestone);
    setStudent(initialStudent);
    setHistory(initialHistory);
    setCandidateSubmissionId(initialCandidateId);
    setViewingSubmissionId(initialViewingId);
    setIsViewingCandidate(initialIsCandidate);
    setReview(initialReview);
    setViewingSnapshot(initialSnapshot);
    setTab("overview");
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- route studentId only
  }, [initialStudentId]);

  const syncQuery = useCallback(
    (input: {
      studentId: string;
      open: boolean;
      submissionId?: string | null;
      mode: "push" | "replace";
    }) => {
      const path = `/v2/teacher/reviews/${milestoneId}/${input.studentId}`;
      const params = new URLSearchParams();
      const filter = searchParams.get("filter");
      const sort = searchParams.get("sort");
      if (filter) params.set("filter", filter);
      if (sort) params.set("sort", sort);
      if (input.open) params.set("review", "open");
      if (input.submissionId) params.set("submission", input.submissionId);
      const q = params.toString();
      const url = q ? `${path}?${q}` : path;
      if (disableRouteSync) return;
      if (input.mode === "push") router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    },
    [disableRouteSync, milestoneId, router, searchParams],
  );

  const applyDetail = useCallback(
    (res: Extract<
      Awaited<ReturnType<typeof getTeacherRelatedDiagramStudentDetailAction>>,
      { ok: true }
    >) => {
      setMilestone(res.milestone);
      setStudent(res.student);
      setHistory(res.history);
      setCandidateSubmissionId(res.candidateSubmissionId);
      setViewingSubmissionId(res.viewingSubmissionId);
      setIsViewingCandidate(res.isViewingCandidate);
      setReview(res.review);
      setViewingSnapshot(res.viewingSnapshot);
      setTab("overview");
      setError(null);
      setSaveNotice(null);
    },
    [],
  );

  const loadStudentDetail = useCallback(
    (nextStudentId: string) => {
      void (async () => {
        setLoadingDetail(true);
        setError(null);
        try {
          const res = await getDetail({
            milestoneId,
            studentId: nextStudentId,
          });
          if (!res.ok) {
            setError("学生データを読み込めませんでした。");
            return;
          }
          setStudentId(nextStudentId);
          applyDetail(res);
        } finally {
          setLoadingDetail(false);
        }
      })();
    },
    [applyDetail, getDetail, milestoneId],
  );

  const loadSubmission = useCallback(
    (submissionId: string) => {
      void (async () => {
        setLoadingDetail(true);
        setError(null);
        try {
          const res = await getDetail({
            milestoneId,
            studentId,
            viewingSubmissionId: submissionId,
          });
          if (!res.ok) {
            setError("提出データを読み込めませんでした。");
            return;
          }
          applyDetail(res);
          syncQuery({
            studentId,
            open: reviewOpen,
            submissionId,
            mode: "replace",
          });
        } finally {
          setLoadingDetail(false);
        }
      })();
    },
    [applyDetail, getDetail, milestoneId, reviewOpen, studentId, syncQuery],
  );

  const reloadCurrent = useCallback(() => {
    void (async () => {
      setLoadingDetail(true);
      setError(null);
      try {
        const res = await getDetail({
          milestoneId,
          studentId,
          viewingSubmissionId,
        });
        if (!res.ok) {
          setError("学生データを読み込めませんでした。");
          return;
        }
        applyDetail(res);
      } finally {
        setLoadingDetail(false);
        setPending(false);
      }
    })();
  }, [applyDetail, getDetail, milestoneId, studentId, viewingSubmissionId]);

  const onOpenChange = (open: boolean) => {
    setReviewOpen(open);
    syncQuery({
      studentId,
      open,
      submissionId: viewingSubmissionId,
      mode: "replace",
    });
  };

  const onNavigateStudent = (nextId: string) => {
    if (!nextId || nextId === studentId) return;
    syncQuery({ studentId: nextId, open: true, mode: "push" });
    loadStudentDetail(nextId);
  };

  const onListLinkClick = (e: MouseEvent) => {
    e.preventDefault();
    if (reviewOpen || reviewDirty) {
      setReviewOpen(true);
      syncQuery({
        studentId,
        open: true,
        submissionId: viewingSubmissionId,
        mode: "replace",
      });
      setListNavRequestId((n) => n + 1);
      return;
    }
    if (onNavigateList) onNavigateList();
    else router.push(listHref);
  };

  const runWrite = async (
    fn: () => Promise<
      | { ok: true; review?: RelatedDiagramReviewRow }
      | { ok: false; message: string }
    >,
    kind: "draft" | "other",
  ): Promise<boolean> => {
    setPending(true);
    setError(null);
    setSaveNotice(null);
    try {
      const res = await fn();
      if (!res.ok) {
        setError(res.message);
        return false;
      }
      if (res.review) setReview(res.review);
      if (kind === "draft") setSaveNotice("保存済み");
      return true;
    } catch {
      setError("評価の保存に失敗しました。入力内容は残しています。もう一度お試しください。");
      return false;
    } finally {
      setPending(false);
    }
  };

  const candidateTimingText = candidate
    ? formatTeacherTimingDisplayText(
        buildTeacherTimingDisplayLines({
          timingStatus: candidate.timingStatus,
          submittedAt: candidate.submittedAt,
          currentDeadlineAt: milestone.deadlineAt,
          deadlineAtAtSubmit: candidate.deadlineAtAtSubmit,
        }),
      )
    : "—";

  const viewingTimingText = viewing
    ? formatTeacherTimingDisplayText(
        buildTeacherTimingDisplayLines({
          timingStatus: viewing.timingStatus,
          submittedAt: viewing.submittedAt,
          currentDeadlineAt: milestone.deadlineAt,
          deadlineAtAtSubmit: viewing.deadlineAtAtSubmit,
        }),
      )
    : "—";

  const headerMeta: Array<{
    label: string;
    value: string;
    preLine?: boolean;
  }> = [
    { label: "学籍番号 / ID", value: studentIdLabel(student) },
    { label: "講義・課題グループ", value: milestone.cycleTitle },
    { label: "課題名", value: milestone.title },
    {
      label: "評価種別",
      value: evaluationTypeLabel(milestone.evaluationType),
    },
    { label: "提出回数", value: String(history.length) },
    {
      label: "評価対象提出日時",
      value: candidate
        ? formatAssessmentDateTimeJa(candidate.submittedAt)
        : "評価対象なし",
    },
    {
      label: "提出時判定 / 現在期限との関係（評価対象）",
      value: candidateTimingText,
      preLine: true,
    },
    {
      label: "評価対象の提出番号",
      value: candidate ? `第${candidate.submissionNumber}回` : "—",
    },
    {
      label: "提出範囲",
      value: formatSubmissionScopeJa(
        milestone.milestoneType,
        milestone.submissionScope,
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <div>
        <Link
          href={listHref}
          onClick={onListLinkClick}
          className="inline-flex min-h-11 items-center text-sm text-slate-500 hover:underline"
        >
          ← 学生提出一覧
        </Link>
      </div>

      <header className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">
          {student.displayName}
        </h1>
        <dl className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {headerMeta.map((m) => (
            <div key={m.label}>
              <dt className="text-xs text-slate-500">{m.label}</dt>
              <dd
                className={`text-sm break-all text-slate-900 ${
                  m.preLine ? "whitespace-pre-line" : ""
                }`}
              >
                {m.value}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex flex-wrap gap-2 text-sm">
          {candidateSubmissionId ? (
            <span className="rounded-full bg-emerald-100 px-3 py-1 font-medium text-emerald-900">
              評価対象提出あり
              {candidate ? `（第${candidate.submissionNumber}回）` : ""}
            </span>
          ) : (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">
              評価対象なし
            </span>
          )}
          {viewing ? (
            <span
              className={`rounded-full px-3 py-1 font-medium ${
                isViewingCandidate
                  ? "bg-sky-100 text-sky-900"
                  : "bg-amber-100 text-amber-950"
              }`}
            >
              閲覧中：第{viewing.submissionNumber}回
              {isViewingCandidate ? "（評価対象）" : "（履歴）"}
            </span>
          ) : (
            <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">
              提出なし
            </span>
          )}
        </div>
        {viewingSubmissionId && !hideAiTools ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <RelatedDiagramTeacherAiExportDialog
              milestoneId={milestoneId}
              studentId={studentId}
              submissionId={viewingSubmissionId}
              channel={relatedDiagramAiChannelForStudent({
                excludeFromAssessment: student.excludeFromAssessment,
                loginId: student.loginId,
              })}
              buttonLabel="この提出をAI解析用エクスポート"
            />
            <RelatedDiagramTeacherAiImportDialog
              channel={relatedDiagramAiChannelForStudent({
                excludeFromAssessment: student.excludeFromAssessment,
                loginId: student.loginId,
              })}
              buttonLabel={
                relatedDiagramAiChannelForStudent({
                  excludeFromAssessment: student.excludeFromAssessment,
                  loginId: student.loginId,
                }) === "verification"
                  ? "検証用: AI評価結果を取込"
                  : "AI評価結果を取込"
              }
            />
            <button
              type="button"
              className="flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800"
              onClick={() => {
                const blob = new Blob([RELATED_DIAGRAM_AI_EVALUATION_PROMPT], {
                  type: "text/plain;charset=utf-8",
                });
                const url = URL.createObjectURL(blob);
                const link = document.createElement("a");
                link.href = url;
                link.download = "related-diagram-ai-prompt.txt";
                link.click();
                URL.revokeObjectURL(url);
              }}
            >
              評価プロンプトを書き出す
            </button>
          </div>
        ) : null}
      </header>

      <div
        className={`space-y-4 ${
          reviewOpen && isSplitReview === true
            ? "mr-[clamp(26.25rem,42vw,35rem)] min-w-[26.25rem]"
            : ""
        }`}
      >
        <RelatedDiagramTeacherReviewPanel
          key={viewingSubmissionId ?? "none"}
          milestoneId={milestoneId}
          channel={relatedDiagramAiChannelForStudent({
            excludeFromAssessment: student.excludeFromAssessment,
            loginId: student.loginId,
          })}
          hideAiTools={hideAiTools}
          onEmphasize={(cards, connections) => {
            setAiEmphasis({ cards, connections });
            setTab("related_diagram");
          }}
          onReviewAdopted={(next) => setReview(next)}
          review={review}
          reviewTarget={reviewTarget}
          isEvaluationCandidate={isViewingCandidate}
          milestoneTitle={milestone.title}
          milestoneDeadlineAt={milestone.deadlineAt}
          studentDisplayName={student.displayName}
          studentIdsOrdered={studentIdsOrdered}
          currentStudentId={studentId}
          open={reviewOpen}
          onOpenChange={onOpenChange}
          onNavigateStudent={onNavigateStudent}
          onNavigateList={() => {
            if (onNavigateList) onNavigateList();
            else router.push(listHref);
          }}
          onDirtyChange={(dirty) => {
            setReviewDirty(dirty);
            if (dirty) setSaveNotice(null);
          }}
          listNavRequestId={listNavRequestId}
          busy={pending}
          error={error}
          saveNotice={saveNotice}
          onSaveDraft={async (input) => {
            if (!viewingSubmissionId) return false;
            return runWrite(
              () =>
                saveDraft({
                  milestoneId,
                  studentId,
                  submissionId: viewingSubmissionId,
                  ...commentsOf(input),
                  reviewId: input.reviewId,
                  baseUpdatedAt: input.baseUpdatedAt,
                }),
              "draft",
            );
          }}
          onComplete={async (input) => {
            if (!viewingSubmissionId) return false;
            return runWrite(
              () =>
                completeReview({
                  milestoneId,
                  studentId,
                  submissionId: viewingSubmissionId,
                  ...commentsOf(input),
                  reviewId: input.reviewId,
                  baseUpdatedAt: input.baseUpdatedAt,
                }),
              "other",
            );
          }}
          onPublish={async (input) => {
            if (!viewingSubmissionId) return false;
            return runWrite(
              () =>
                publishReview({
                  ...input,
                  submissionId: viewingSubmissionId,
                }),
              "other",
            );
          }}
          onRevoke={async (input) => {
            if (!viewingSubmissionId) return false;
            return runWrite(
              () =>
                revokeReview({
                  ...input,
                  submissionId: viewingSubmissionId,
                }),
              "other",
            );
          }}
        />

        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {TABS.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${
                  tab === t.key
                    ? "bg-slate-900 text-white"
                    : "border border-slate-300 bg-white text-slate-700"
                }`}
                onClick={() => setTab(t.key)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {error && !reviewOpen ? (
            <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
              {error}
            </p>
          ) : null}
          {loadingDetail ? (
            <p className="text-sm text-slate-500">読み込み中…</p>
          ) : null}

          <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
            {history.length === 0 ? (
              <p className="text-sm text-slate-600">この学生は未提出です。</p>
            ) : viewingSnapshot == null && tab !== "history" ? (
              <p className="text-sm text-slate-600">
                表示できる提出データがありません。
              </p>
            ) : (
              <>
                {tab === "overview" ? (
                  <RelatedDiagramOverviewPanel
                    historyCount={history.length}
                    candidateSubmissionNumber={
                      candidate?.submissionNumber ?? null
                    }
                    viewing={viewing}
                    viewingTimingText={viewingTimingText}
                    form3Missing={!form3}
                    sourceVersions={viewing?.sourceVersions}
                    milestone={milestone}
                  />
                ) : null}
                {localAiExchange && viewingSnapshot && viewing ? (
                  <div className="mb-4">
                    <RelatedDiagramAiExchangePanel
                      showViewer={false}
                      identity={{
                        evaluationRequestId: aiRequestId,
                        assessmentMilestoneId: milestoneId,
                        relatedDiagramSubmissionId: viewing.id,
                        submissionNumber: viewing.submissionNumber,
                        caseId: milestone.caseId ?? "demo-case",
                        patientId: null,
                        channel: "verification",
                        isVerificationAccount: true,
                        generatedAt: new Date().toISOString(),
                        generatedByRole: "teacher",
                      }}
                      diagramSnapshot={viewingSnapshot.diagram}
                      form3Snapshot={viewingSnapshot.form3}
                      knowledgeSnapshot={viewingSnapshot.knowledge}
                      sourceVersions={viewing.sourceVersions}
                      emphasizedCardIds={new Set(aiEmphasis.cards)}
                      emphasizedConnectionIds={new Set(aiEmphasis.connections)}
                      onEmphasize={(cards, connections) => {
                        setAiEmphasis({ cards, connections });
                        setTab("related_diagram");
                      }}
                    />
                  </div>
                ) : null}
                {tab === "related_diagram" ? (
                  <RelatedDiagramSubmissionViewer
                    diagramSnapshot={viewingSnapshot?.diagram ?? null}
                    knowledgeSnapshot={viewingSnapshot?.knowledge ?? null}
                    emphasizedCardIds={new Set(aiEmphasis.cards)}
                    emphasizedConnectionIds={new Set(aiEmphasis.connections)}
                  />
                ) : null}
                {tab === "form3" ? (
                  !form3 ? (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                      資料欠落：この提出には様式3が含まれていません。
                    </p>
                  ) : (
                    <SnapshotForm3Readonly
                      data={form3}
                      meta={{
                        studentName: student.displayName.trim(),
                        studentNumber: studentIdLabel(student).trim(),
                      }}
                    />
                  )
                ) : null}
                {tab === "history" ? (
                  <ul className="space-y-3">
                    {history.map((item) => {
                      const isCand = item.id === candidateSubmissionId;
                      const isView = item.id === viewingSubmissionId;
                      return (
                        <li
                          key={item.id}
                          className={`rounded-lg border px-3 py-2 ${
                            isView
                              ? "border-sky-400 bg-sky-50"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <button
                            type="button"
                            className="flex min-h-11 w-full flex-col items-start text-left text-sm"
                            onClick={() => loadSubmission(item.id)}
                          >
                            <span className="font-semibold text-slate-900">
                              第{item.submissionNumber}回 ・{" "}
                              {formatAssessmentDateTimeJa(item.submittedAt)}
                            </span>
                            <span className="mt-1 text-slate-600">
                              <TeacherTimingDisplayBlock
                                timingStatus={item.timingStatus}
                                submittedAt={item.submittedAt}
                                currentDeadlineAt={milestone.deadlineAt}
                                deadlineAtAtSubmit={item.deadlineAtAtSubmit}
                                className="whitespace-pre-line text-xs leading-snug text-slate-600"
                              />
                              <span className="mt-1 block">
                                版：{sourceVersionsLabel(item.sourceVersions)}
                              </span>
                            </span>
                            <span className="mt-1 flex flex-wrap gap-2">
                              {isCand ? (
                                <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-900">
                                  現在の評価対象
                                </span>
                              ) : (
                                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                                  過去の提出
                                </span>
                              )}
                              {item.reviewDisplayStatus !== "none" ? (
                                <span
                                  className={`rounded px-2 py-0.5 text-xs font-medium ${
                                    item.reviewDisplayStatus === "returned"
                                      ? "bg-sky-100 text-sky-900"
                                      : item.reviewDisplayStatus ===
                                          "return_revoked"
                                        ? "bg-amber-100 text-amber-900"
                                        : item.reviewDisplayStatus ===
                                            "completed"
                                          ? "bg-emerald-100 text-emerald-900"
                                          : "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {isCand
                                    ? reviewDisplayStatusLabel(
                                        item.reviewDisplayStatus,
                                      )
                                    : item.reviewDisplayStatus === "returned"
                                      ? "過去に返却済み"
                                      : `過去の評価・${reviewDisplayStatusLabel(item.reviewDisplayStatus)}`}
                                </span>
                              ) : null}
                              {isView ? (
                                <span className="rounded bg-sky-100 px-2 py-0.5 text-xs font-medium text-sky-900">
                                  閲覧中
                                </span>
                              ) : null}
                            </span>
                          </button>
                          <div className="mt-2 border-t border-slate-100 pt-2">
                            <RelatedDiagramLateReviewActions
                              submissionId={item.id}
                              lateReviewStatus={item.lateReviewStatus}
                              timingIsLate={item.timingStatus === "late"}
                              onDone={reloadCurrent}
                              reviewLate={adapters?.reviewLate}
                            />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function RelatedDiagramOverviewPanel({
  historyCount,
  candidateSubmissionNumber,
  viewing,
  viewingTimingText,
  form3Missing,
  sourceVersions,
  milestone,
}: {
  historyCount: number;
  candidateSubmissionNumber: number | null;
  viewing: TeacherSubmissionHistoryItem | null;
  viewingTimingText: string;
  form3Missing: boolean;
  sourceVersions: unknown;
  milestone: TeacherReviewMilestoneSummary;
}) {
  const artifacts = form3Missing ? "関連図" : "関連図・様式3";
  const rows: Array<{ label: string; value: string; preLine?: boolean }> = [
    { label: "提出回数（この課題）", value: String(historyCount) },
    {
      label: "評価対象の提出番号",
      value:
        candidateSubmissionNumber != null
          ? String(candidateSubmissionNumber)
          : "評価対象なし",
    },
    {
      label: "この提出の日時",
      value: viewing
        ? formatAssessmentDateTimeJa(viewing.submittedAt)
        : "—",
    },
    {
      label: "閲覧中の提出番号",
      value: viewing ? `第${viewing.submissionNumber}回` : "—",
    },
    {
      label: "提出時判定 / 現在期限との関係",
      value: viewingTimingText,
      preLine: true,
    },
    { label: "含まれる成果物", value: artifacts },
    { label: "版", value: sourceVersionsLabel(sourceVersions) },
    {
      label: "提出範囲",
      value: formatSubmissionScopeJa(
        milestone.milestoneType,
        milestone.submissionScope,
      ),
    },
    {
      label: "評価種別",
      value: evaluationTypeLabel(milestone.evaluationType),
    },
  ];
  return (
    <div className="space-y-3">
      {form3Missing ? (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          資料欠落：この提出には様式3が含まれていません。
        </p>
      ) : null}
      <dl className="grid gap-2 sm:grid-cols-2">
        {rows.map((row) => (
          <div key={row.label}>
            <dt className="text-xs text-slate-500">{row.label}</dt>
            <dd
              className={`text-sm text-slate-900 ${
                row.preLine ? "whitespace-pre-line" : ""
              }`}
            >
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
