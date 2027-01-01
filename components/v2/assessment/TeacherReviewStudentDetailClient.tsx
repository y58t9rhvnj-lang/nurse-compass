"use client";

import { useCallback, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  getTeacherStudentSubmissionDetailAction,
  listTeacherStudentSubmissionRowsAction,
} from "@/app/v2/actions/assessmentReviews";
import {
  getFinalCombinedAiCandidateForStudentAction,
  getUnsubmittedEvaluationMaterialViewAction,
} from "@/app/v2/actions/finalCombinedEvaluation";
import type {
  TeacherReviewMilestoneSummary,
  TeacherStudentProfile,
  TeacherSubmissionHistoryItem,
} from "@/lib/v2/assessment/teacherReviewRepository";
import type { SnapshotReadModel } from "@/lib/v2/assessment/snapshotReadModel";
import type { CombinedAiStudentView } from "@/lib/v2/assessment/finalCombinedAiStudentView";
import {
  unsubmittedUnevaluableReason,
  type UnsubmittedMaterialDisplay,
} from "@/lib/v2/assessment/unsubmittedMaterialDisplay";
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
import { TeacherTimingDisplayBlock } from "@/components/v2/assessment/TeacherTimingDisplayBlock";
import LateSubmissionReviewActions from "@/components/v2/assessment/LateSubmissionReviewActions";
import TeacherAssessmentReviewPanel from "@/components/v2/assessment/TeacherAssessmentReviewPanel";
import FinalRelatedDiagramPanel from "@/components/v2/assessment/FinalRelatedDiagramPanel";
import UnsubmittedEvaluationMaterialPanel from "@/components/v2/assessment/UnsubmittedEvaluationMaterialPanel";
import FinalCombinedAiStudentPane, {
  type FinalReviewTabKey,
} from "@/components/v2/assessment/FinalCombinedAiStudentPane";
import FinalCategoryWorkspace from "@/components/v2/assessment/FinalCategoryWorkspace";
import FinalReviewStudentNav from "@/components/v2/assessment/FinalReviewStudentNav";
import RelatedDiagramSubmissionViewer from "@/components/v2/relatedDiagram/RelatedDiagramSubmissionViewer";
import {
  SnapshotEvidenceLinksReadonly,
  SnapshotFieldReflectionsReadonly,
  SnapshotForm2Readonly,
  SnapshotForm3Readonly,
  SnapshotInformationCardsReadonly,
  SnapshotOverviewPanel,
  SnapshotPatientUnderstandingReadonly,
  SnapshotUnsupportedMessage,
} from "@/components/v2/assessment/SnapshotReadonlyPanels";

type HistoryMeta = Omit<TeacherSubmissionHistoryItem, "snapshot">;

type TabKey = FinalReviewTabKey;

const TABS: Array<{ key: TabKey; label: string }> = [
  { key: "overview", label: "概要" },
  { key: "form2", label: "様式2" },
  { key: "form3", label: "様式3" },
  { key: "cards", label: "情報カード" },
  { key: "evidence", label: "Evidenceリンク" },
  { key: "reflections", label: "フィールド振り返り" },
  { key: "understanding", label: "患者理解" },
  { key: "history", label: "提出履歴" },
];

function visibleTabs(milestoneType: string) {
  if (milestoneType !== "final") return TABS;
  return [
    ...TABS.slice(0, 3),
    { key: "related-diagram" as const, label: "関連図" },
    ...TABS.slice(3),
  ];
}


/** TeacherAssessmentReviewPanel と同じ分割条件 */
const SPLIT_REVIEW_MQ =
  "(min-width: 900px) and (orientation: landscape), (min-width: 1100px)";

function useSplitReviewLayout(): boolean | null {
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

type Props = {
  milestoneId: string;
  studentId: string;
  initial: {
    milestone: TeacherReviewMilestoneSummary;
    student: TeacherStudentProfile;
    history: HistoryMeta[];
    candidateSubmissionId: string | null;
    viewingSubmissionId: string | null;
    isViewingCandidate: boolean;
    readModel: SnapshotReadModel | null;
  };
};

function sourceVersionsLabel(raw: unknown): string {
  if (!raw || typeof raw !== "object") return "—";
  const o = raw as Record<string, unknown>;
  const parts: string[] = [];
  if (typeof o.form2 === "number") parts.push(`様式2 v${o.form2}`);
  if (typeof o.form3 === "number") parts.push(`様式3 v${o.form3}`);
  if (typeof o.patientUnderstanding === "string") {
    parts.push("患者理解あり");
  }
  return parts.length > 0 ? parts.join("・") : "—";
}

function UnevaluableMaterial({ reason }: { reason: string }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-950">
      <p className="font-medium">評価不能</p>
      <p className="mt-1">{reason}</p>
    </div>
  );
}

export default function TeacherReviewStudentDetailClient({
  milestoneId,
  studentId: initialStudentId,
  initial,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();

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
  const [milestone, setMilestone] = useState(initial.milestone);
  const [student, setStudent] = useState(initial.student);
  const [history, setHistory] = useState(initial.history);
  const [candidateSubmissionId, setCandidateSubmissionId] = useState(
    initial.candidateSubmissionId,
  );
  const [viewingSubmissionId, setViewingSubmissionId] = useState(
    initial.viewingSubmissionId,
  );
  const [isViewingCandidate, setIsViewingCandidate] = useState(
    initial.isViewingCandidate,
  );
  const [readModel, setReadModel] = useState(initial.readModel);
  const [error, setError] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [reviewOpen, setReviewOpen] = useState(
    () => searchParams.get("review") === "open",
  );
  const isSplitReview = useSplitReviewLayout();
  const [studentIdsOrdered, setStudentIdsOrdered] = useState<string[]>([
    initialStudentId,
  ]);
  const [reviewDirty, setReviewDirty] = useState(false);
  const [listNavRequestId, setListNavRequestId] = useState(0);
  const [candidateChangeNotice, setCandidateChangeNotice] = useState<
    string | null
  >(null);
  const [combinedAiView, setCombinedAiView] = useState<CombinedAiStudentView | null>(null);
  const [combinedAiResult, setCombinedAiResult] = useState<unknown>(null);
  const [combinedAiStagingId, setCombinedAiStagingId] = useState<string | null>(null);
  const [unsubmittedMaterialId, setUnsubmittedMaterialId] = useState<string | null>(null);
  const [combinedAiLoading, setCombinedAiLoading] = useState(
    initial.milestone.milestoneType === "final",
  );
  const [combinedAiError, setCombinedAiError] = useState<string | null>(null);
  const [unsubmittedView, setUnsubmittedView] = useState<UnsubmittedMaterialDisplay | null>(null);

  const isFinal = milestone.milestoneType === "final";
  const viewing = history.find((h) => h.id === viewingSubmissionId) ?? null;
  const candidate = history.find((h) => h.id === candidateSubmissionId) ?? null;

  const candidateInfo = useMemo(
    () =>
      candidate
        ? {
            submissionId: candidate.id,
            submissionNumber: candidate.submissionNumber,
            submittedAt: candidate.submittedAt,
            timingStatus: candidate.timingStatus,
            deadlineAtAtSubmit: candidate.deadlineAtAtSubmit,
          }
        : null,
    [
      candidate?.id,
      candidate?.submissionNumber,
      candidate?.submittedAt,
      candidate?.timingStatus,
      candidate?.deadlineAtAtSubmit,
    ],
  );

  const navIndex = studentIdsOrdered.indexOf(studentId);
  const prevStudentId =
    navIndex > 0 ? studentIdsOrdered[navIndex - 1] ?? null : null;
  const nextStudentId =
    navIndex >= 0 && navIndex < studentIdsOrdered.length - 1
      ? studentIdsOrdered[navIndex + 1] ?? null
      : null;

  const clearStudentEvaluation = useCallback(() => {
    setCombinedAiView(null);
    setCombinedAiResult(null);
    setCombinedAiStagingId(null);
    setCombinedAiError(null);
    setCombinedAiLoading(true);
    setUnsubmittedView(null);
    setUnsubmittedMaterialId(null);
    setReviewDirty(false);
  }, []);

  // sessionStorage 順序（失敗時は一覧再取得で名前順）
  // studentId 変更のたびに再取得し直さない（前後移動で順序を維持）
  useEffect(() => {
    const fromStorage = loadTeacherReviewOrder(milestoneId, studentId);
    if (fromStorage) {
      setStudentIdsOrdered(fromStorage);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await listTeacherStudentSubmissionRowsAction(milestoneId);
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
    // intentionally only milestoneId: order is shared across students in the same review session
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [milestoneId]);

  // 直リンクで現在学生が一覧順に無い場合のみ、フォールバックで先頭に足す
  useEffect(() => {
    setStudentIdsOrdered((prev) =>
      prev.includes(studentId) ? prev : [studentId, ...prev],
    );
  }, [studentId]);

  // URL の review=open と同期
  useEffect(() => {
    const wantOpen = searchParams.get("review") === "open";
    setReviewOpen(wantOpen);
  }, [searchParams]);

  // URL（サーバー props）の studentId が変わったときだけ初期データを同期する。
  // 注意: local の studentId を dependency に入れると、前後ナビで
  // loadStudentDetail が先に studentId を更新した直後に、まだ古い
  // initialStudentId へ戻してしまい「押せるが切り替わらない」になる。
  useEffect(() => {
    setStudentId(initialStudentId);
    setMilestone(initial.milestone);
    setStudent(initial.student);
    setHistory(initial.history);
    setCandidateSubmissionId(initial.candidateSubmissionId);
    setViewingSubmissionId(initial.viewingSubmissionId);
    setIsViewingCandidate(initial.isViewingCandidate);
    setReadModel(initial.readModel);
    setTab("overview");
    setError(null);
    clearStudentEvaluation();
    // initial は initialStudentId と同じ render の値を使う
    // eslint-disable-next-line react-hooks/exhaustive-deps -- route studentId only
  }, [initialStudentId]);

  useEffect(() => {
    if (!isFinal) return;
    let cancelled = false;
    setCombinedAiView(null);
    setCombinedAiError(null);
    setCombinedAiLoading(true);
    void getFinalCombinedAiCandidateForStudentAction(milestoneId, studentId).then((result) => {
      if (cancelled) return;
      setCombinedAiLoading(false);
      if (!result.ok) {
        setCombinedAiError(result.message);
        setCombinedAiView(null);
        return;
      }
      setCombinedAiView(result.found ? result.candidate.view : null);
      setCombinedAiResult(result.found ? result.candidate.result : null);
      setCombinedAiStagingId(result.found ? result.candidate.id : null);
    });
    return () => {
      cancelled = true;
    };
  }, [isFinal, milestoneId, studentId]);

  useEffect(() => {
    if (!isFinal || loadingDetail || history.length > 0) {
      if (history.length > 0) setUnsubmittedView(null);
      return;
    }
    let cancelled = false;
    setUnsubmittedView(null);
    void getUnsubmittedEvaluationMaterialViewAction(milestoneId, studentId).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setUnsubmittedView(null);
        return;
      }
      setUnsubmittedView(result.view);
      setUnsubmittedMaterialId(result.captured ? result.materialId : null);
    });
    return () => {
      cancelled = true;
    };
  }, [history.length, isFinal, loadingDetail, milestoneId, studentId]);

  const syncReviewOpenQuery = useCallback(
    (open: boolean, targetStudentId: string, mode: "push" | "replace") => {
      const path = `/v2/teacher/reviews/${milestoneId}/${targetStudentId}`;
      const params = new URLSearchParams();
      const filter = searchParams.get("filter");
      const sort = searchParams.get("sort");
      if (filter) params.set("filter", filter);
      if (sort) params.set("sort", sort);
      if (open) params.set("review", "open");
      const q = params.toString();
      const url = q ? `${path}?${q}` : path;
      if (mode === "push") router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    },
    [milestoneId, router, searchParams],
  );

  const applyDetail = useCallback(
    (res: Extract<
      Awaited<ReturnType<typeof getTeacherStudentSubmissionDetailAction>>,
      { ok: true }
    >) => {
      setMilestone(res.milestone);
      setStudent(res.student);
      setHistory(res.history);
      setCandidateSubmissionId(res.candidateSubmissionId);
      setViewingSubmissionId(res.viewingSubmissionId);
      setIsViewingCandidate(res.isViewingCandidate);
      setReadModel(res.readModel);
      setTab("overview");
      setError(null);
    },
    [],
  );

  const loadStudentDetail = useCallback(
    (nextStudentId: string) => {
      // startTransition(async) は pending が張り付くことがあるため使わない
      void (async () => {
        setLoadingDetail(true);
        setError(null);
        clearStudentEvaluation();
        setReadModel(null);
        setCandidateSubmissionId(null);
        setViewingSubmissionId(null);
        try {
          const res = await getTeacherStudentSubmissionDetailAction({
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
    [applyDetail, clearStudentEvaluation, milestoneId],
  );

  const loadSubmission = useCallback(
    (submissionId: string) => {
      void (async () => {
        setLoadingDetail(true);
        setError(null);
        try {
          const res = await getTeacherStudentSubmissionDetailAction({
            milestoneId,
            studentId,
            submissionId,
          });
          if (!res.ok) {
            setError("提出データを読み込めませんでした。");
            return;
          }
          applyDetail(res);
        } finally {
          setLoadingDetail(false);
        }
      })();
    },
    [applyDetail, milestoneId, studentId],
  );

  const onOpenChange = (open: boolean) => {
    setReviewOpen(open);
    syncReviewOpenQuery(open, studentId, "replace");
  };

  const onNavigateStudent = (nextId: string) => {
    if (!nextId || nextId === studentId) return;
    // 未dirty時は確認なしで即遷移。URL更新は push、表示は client fetch で先行更新。
    syncReviewOpenQuery(true, nextId, "push");
    loadStudentDetail(nextId);
  };

  const onNavigateList = () => {
    router.push(listHref);
  };

  const reloadCurrentStudent = useCallback(() => {
    void (async () => {
      setLoadingDetail(true);
      setError(null);
      try {
        const res = await getTeacherStudentSubmissionDetailAction({
          milestoneId,
          studentId,
          submissionId: viewingSubmissionId,
        });
        if (!res.ok) {
          setError("学生データを読み込めませんでした。");
          return;
        }
        applyDetail(res);
      } finally {
        setLoadingDetail(false);
      }
    })();
  }, [applyDetail, milestoneId, studentId, viewingSubmissionId]);

  const onLateReviewDone = useCallback(
    (result: {
      candidateChanged: boolean;
      previousCandidateSubmissionId: string | null;
      newCandidateSubmissionId: string | null;
      submissionNumber: number;
      decision: "approved" | "rejected";
    }) => {
      if (result.decision === "approved" && result.candidateChanged) {
        const prev = history.find(
          (h) => h.id === result.previousCandidateSubmissionId,
        );
        const prevLabel = prev
          ? `第${prev.submissionNumber}回提出`
          : "以前の評価対象";
        setCandidateChangeNotice(
          `期限後提出の承認により、評価対象が第${result.submissionNumber}回提出へ変更されました。\n${prevLabel}の評価は履歴として保持されています。`,
        );
      } else {
        setCandidateChangeNotice(null);
      }
      reloadCurrentStudent();
    },
    [history, reloadCurrentStudent],
  );

  const onListLinkClick = (e: MouseEvent) => {
    e.preventDefault();
    // 評価パネル open 中は z-index 貫通させず、パネル側の listNav 経路へ寄せる
    // （dirty 確認・dialog 中の二重要求ロックはパネル内で処理）
    if (isFinal && history.length === 0) {
      router.push(listHref);
      return;
    }
    if (reviewOpen || isFinal) {
      setListNavRequestId((n) => n + 1);
      return;
    }
    if (reviewDirty) {
      setReviewOpen(true);
      syncReviewOpenQuery(true, studentId, "replace");
      setListNavRequestId((n) => n + 1);
      return;
    }
    router.push(listHref);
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
    {
      label: "提出回数",
      value: String(history.length),
    },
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
      label: "評価対象の提出ID",
      value: candidateSubmissionId ?? "—",
    },
    {
      label: "提出範囲",
      value: formatSubmissionScopeJa(
        milestone.milestoneType,
        milestone.submissionScope,
      ),
    },
  ];

  const submittedTabBody: ReactNode =
    readModel == null ? (
      <p className="text-sm text-slate-600">
        表示できる提出データがありません。
      </p>
    ) : !readModel.ok ? (
      <SnapshotUnsupportedMessage message={readModel.message} />
    ) : (
      <>
        {tab === "overview" ? (
          <SnapshotOverviewPanel
            model={readModel}
            submissionNumber={history.length}
            candidateSubmissionNumber={
              candidate?.submissionNumber ?? null
            }
            timingDisplayText={viewingTimingText}
            evaluationType={milestone.evaluationType}
            milestoneType={milestone.milestoneType}
            submissionScope={milestone.submissionScope}
          />
        ) : null}
        {tab === "form2" ? (
          <SnapshotForm2Readonly data={readModel.form2} />
        ) : null}
        {tab === "related-diagram" && viewingSubmissionId ? (
          <FinalRelatedDiagramPanel
            submissionId={viewingSubmissionId}
            pane={isFinal ? "submission" : "full"}
          />
        ) : null}
        {tab === "form3" ? (
          <SnapshotForm3Readonly
            data={readModel.form3}
            meta={{
              studentName: student.displayName.trim(),
              studentNumber: studentIdLabel(student).trim(),
            }}
          />
        ) : null}
        {tab === "cards" ? (
          <SnapshotInformationCardsReadonly
            items={readModel.informationCards}
          />
        ) : null}
        {tab === "evidence" ? (
          <SnapshotEvidenceLinksReadonly
            items={readModel.form2EvidenceLinks}
          />
        ) : null}
        {tab === "reflections" ? (
          <SnapshotFieldReflectionsReadonly
            items={readModel.fieldReflections}
            availability={readModel.fieldReflectionsAvailability}
            reason={readModel.fieldReflectionsReason}
          />
        ) : null}
        {tab === "understanding" ? (
          <SnapshotPatientUnderstandingReadonly
            value={readModel.patientUnderstanding}
          />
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
                        版：
                        {sourceVersionsLabel(item.sourceVersions)}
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
                    <LateSubmissionReviewActions
                      submissionId={item.id}
                      lateReviewStatus={item.lateReviewStatus}
                      timingIsLate={item.timingStatus === "late"}
                      onDone={onLateReviewDone}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : null}
      </>
    );

  const unsubmittedTabBody: ReactNode = (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">この学生は未提出です。提出記録は作成しません。</p>
      {unsubmittedView?.captured ? (
        <p className="text-xs text-slate-500">
          教員取得の評価資料を表示しています。
          {unsubmittedView.capturedAt ? ` 取得日時：${formatAssessmentDateTimeJa(unsubmittedView.capturedAt)}` : ""}
        </p>
      ) : (
        <p className="text-sm text-slate-600">まだ評価資料として取得していません。</p>
      )}
      {tab === "overview" || tab === "form2" ? (
        unsubmittedView?.form2 ? (
          <SnapshotForm2Readonly data={unsubmittedView.form2} />
        ) : (
          <UnevaluableMaterial
            reason={unsubmittedUnevaluableReason(
              unsubmittedView?.artifactStatus ?? null,
              "form2",
              "様式2",
            )}
          />
        )
      ) : null}
      {tab === "form3" ? (
        unsubmittedView?.form3 ? (
          <SnapshotForm3Readonly
            data={unsubmittedView.form3}
            meta={{
              studentName: student.displayName.trim(),
              studentNumber: studentIdLabel(student).trim(),
            }}
          />
        ) : (
          <UnevaluableMaterial
            reason={unsubmittedUnevaluableReason(
              unsubmittedView?.artifactStatus ?? null,
              "form3",
              "様式3",
            )}
          />
        )
      ) : null}
      {tab === "related-diagram" ? (
        unsubmittedView?.diagramSnapshot ? (
          <RelatedDiagramSubmissionViewer
            diagramSnapshot={unsubmittedView.diagramSnapshot}
            knowledgeSnapshot={unsubmittedView.knowledgeSnapshot}
            caption="教員取得の関連図（閲覧のみ）"
            emptyMessage="取得した関連図を表示できません。"
          />
        ) : (
          <UnevaluableMaterial
            reason={unsubmittedUnevaluableReason(
              unsubmittedView?.artifactStatus ?? null,
              "relatedDiagram",
              "関連図",
            )}
          />
        )
      ) : null}
      {tab === "cards" ? (
        <SnapshotInformationCardsReadonly items={unsubmittedView?.informationCards ?? []} />
      ) : null}
      {tab === "evidence" ? (
        <SnapshotEvidenceLinksReadonly items={unsubmittedView?.evidenceLinks ?? []} />
      ) : null}
      {tab === "reflections" ? (
        <SnapshotFieldReflectionsReadonly
          items={unsubmittedView?.fieldReflections ?? []}
          availability={unsubmittedView?.fieldReflectionsAvailability}
          reason={unsubmittedView?.fieldReflectionsReason}
        />
      ) : null}
      {tab === "understanding" ? (
        unsubmittedView?.patientUnderstanding ? (
          <SnapshotPatientUnderstandingReadonly value={unsubmittedView.patientUnderstanding} />
        ) : (
          <UnevaluableMaterial
            reason={unsubmittedUnevaluableReason(
              unsubmittedView?.artifactStatus ?? null,
              "patientUnderstanding",
              "患者理解",
            )}
          />
        )
      ) : null}
      {tab === "history" ? (
        <p className="text-sm text-slate-600">提出履歴はありません。提出記録は作成しません。</p>
      ) : null}
      <details className="rounded-lg border border-slate-200 bg-white px-3 py-2">
        <summary className="cursor-pointer select-none text-sm font-medium text-slate-700">
          評価資料の取得
        </summary>
        <UnsubmittedEvaluationMaterialPanel
          milestoneId={milestoneId}
          studentId={studentId}
        />
      </details>
    </div>
  );

  const submissionPane: ReactNode = (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {visibleTabs(milestone.milestoneType).map((t) => (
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

      {error ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
          {error}
        </p>
      ) : null}
      {loadingDetail ? (
        <p className="text-sm text-slate-500">読み込み中…</p>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
        {history.length === 0 ? (
          isFinal ? unsubmittedTabBody : (
            <div>
              <p className="text-sm text-slate-600">この学生は未提出です。</p>
            </div>
          )
        ) : (
          submittedTabBody
        )}
      </div>
    </div>
  );

  const exportImportBlock = null;

  if (isFinal) {
    return (
      <div
        data-final-review-split="true"
        className="flex h-full min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div className="shrink-0 border-b border-slate-200 bg-white px-3 py-2">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={listHref}
              onClick={onListLinkClick}
              className="inline-flex min-h-11 items-center text-sm text-slate-500 hover:underline"
            >
              ← 学生提出一覧
            </Link>
            <h1 className="truncate text-base font-bold text-slate-900">
              {student.displayName}
            </h1>
            {candidateSubmissionId ? (
              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-900">
                評価対象提出あり
                {candidate ? `（第${candidate.submissionNumber}回）` : ""}
              </span>
            ) : (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs text-slate-700">
                未提出
              </span>
            )}
          </div>
          <details className="mt-1 text-xs text-slate-600">
            <summary className="cursor-pointer select-none">学生・課題の詳細</summary>
            <dl className="mt-2 grid gap-2 sm:grid-cols-2">
              {headerMeta.map((m) => (
                <div key={m.label}>
                  <dt className="text-slate-500">{m.label}</dt>
                  <dd className={`break-all text-slate-900 ${"preLine" in m && m.preLine ? "whitespace-pre-line" : ""}`}>
                    {m.value}
                  </dd>
                </div>
              ))}
            </dl>
          </details>
          {candidateChangeNotice ? (
            <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm whitespace-pre-line text-amber-950">
              {candidateChangeNotice}
            </div>
          ) : null}
        </div>

        <div className="flex min-h-0 flex-1 flex-col landscape:flex-row">
          <section
            data-final-review-pane="submission"
            className="min-h-0 flex-1 overflow-y-auto overscroll-contain border-slate-200 p-3 landscape:border-r [-webkit-overflow-scrolling:touch]"
            style={{ touchAction: "pan-y" }}
          >
            {submissionPane}
          </section>
          <section
            data-final-review-pane="evaluation"
            className="flex min-h-0 flex-1 flex-col overflow-hidden border-t border-slate-200 bg-white landscape:border-t-0"
          >
            <div
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]"
              style={{ touchAction: "pan-y" }}
            >
              {history.length === 0 ? (
                <FinalReviewStudentNav
                  studentDisplayName={student.displayName}
                  navIndex={navIndex}
                  total={studentIdsOrdered.length}
                  prevStudentId={prevStudentId}
                  nextStudentId={nextStudentId}
                  onNavigateStudent={onNavigateStudent}
                  onNavigateList={onNavigateList}
                />
              ) : null}
              <div className="space-y-3 p-3">
                <FinalCombinedAiStudentPane
                  key={`ai-${studentId}`}
                  tab={tab}
                  loading={combinedAiLoading}
                  error={combinedAiError}
                  view={combinedAiView}
                />
                {history.length > 0 || unsubmittedMaterialId ? (
                  <>
                    {tab === "overview" && history.length > 0 ? (
                      <details className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                        <summary className="cursor-pointer select-none text-sm font-medium text-amber-950">
                          既存の提出評価（保全）
                        </summary>
                        <p className="mt-2 text-xs text-amber-950">
                          以前の教員評価下書きはここに残します。新しい最終総括へは自動転記しません。
                        </p>
                        <TeacherAssessmentReviewPanel
                          key={`legacy-review-${studentId}`}
                          milestoneId={milestoneId}
                          milestoneTitle={milestone.title}
                          milestoneDeadlineAt={milestone.deadlineAt}
                          studentId={studentId}
                          studentDisplayName={student.displayName}
                          candidate={candidateInfo}
                          viewingSubmissionId={viewingSubmissionId}
                          open
                          onOpenChange={onOpenChange}
                          studentIdsOrdered={studentIdsOrdered}
                          onNavigateStudent={onNavigateStudent}
                          onNavigateList={onNavigateList}
                          onDirtyChange={setReviewDirty}
                          listNavRequestId={listNavRequestId}
                          layout="embedded"
                          collapseLegacyAi
                          teacherFormVisible
                          preserveReadOnly
                        />
                      </details>
                    ) : null}
                    {tab === "related-diagram" && viewingSubmissionId ? (
                      <FinalRelatedDiagramPanel
                        key={`rd-review-${studentId}-${viewingSubmissionId}`}
                        submissionId={viewingSubmissionId}
                        pane="submission"
                      />
                    ) : null}
                    <FinalCategoryWorkspace
                      key={`category-${studentId}`}
                      milestoneId={milestoneId}
                      studentId={studentId}
                      submissionId={viewingSubmissionId}
                      materialId={unsubmittedMaterialId}
                      stagingId={combinedAiStagingId}
                      tab={tab}
                      aiView={combinedAiView}
                      aiResult={combinedAiResult}
                      materialMissing={history.length === 0 && !unsubmittedMaterialId}
                    />
                  </>
                ) : (
                  <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
                    未提出のため、教員の正式評価・確定・返却の対象提出はありません。提出記録は作成しません。未保存資料は評価不能です。
                  </p>
                )}
              </div>
            </div>
          </section>
        </div>
      </div>
    );
  }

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
                className={`text-sm text-slate-900 break-all ${
                  "preLine" in m && m.preLine ? "whitespace-pre-line" : ""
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
        {null}
      </header>

      {candidateChangeNotice ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm whitespace-pre-line text-amber-950">
          {candidateChangeNotice}
        </div>
      ) : null}

      <div
        className={`space-y-4 ${
          reviewOpen && isSplitReview === true
            ? "mr-[clamp(26.25rem,42vw,35rem)] min-w-[26.25rem]"
            : ""
        }`}
      >
        <TeacherAssessmentReviewPanel
          milestoneId={milestoneId}
          milestoneTitle={milestone.title}
          milestoneDeadlineAt={milestone.deadlineAt}
          studentId={studentId}
          studentDisplayName={student.displayName}
          candidate={candidateInfo}
          viewingSubmissionId={viewingSubmissionId}
          open={reviewOpen}
          onOpenChange={onOpenChange}
          studentIdsOrdered={studentIdsOrdered}
          onNavigateStudent={onNavigateStudent}
          onNavigateList={onNavigateList}
          onDirtyChange={setReviewDirty}
          listNavRequestId={listNavRequestId}
        />

        {submissionPane}
      </div>
    </div>
  );
}
