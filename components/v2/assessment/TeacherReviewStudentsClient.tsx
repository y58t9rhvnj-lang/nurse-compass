"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  bulkCompleteTeacherAssessmentReviewsAction,
  bulkReturnTeacherAssessmentReviewsAction,
  type BulkCompleteItemResult,
  type BulkReturnItemResult,
} from "@/app/v2/actions/assessmentReviewWrite";
import {
  bulkApproveLateAssessmentSubmissionsAction,
  type BulkApproveLateItemResult,
} from "@/app/v2/actions/assessmentLateReview";
import { listTeacherStudentSubmissionRowsAction } from "@/app/v2/actions/assessmentReviews";
import { listFinalCategoryProgressAction } from "@/app/v2/actions/finalCategoryReview";
import {
  FINAL_CATEGORY_KEYS,
  FINAL_CATEGORY_LABELS,
  FINAL_CATEGORY_PROGRESS_LABELS,
  type FinalCategoryKey,
  type FinalCategoryProgressStatus,
} from "@/lib/v2/assessment/finalCategoryReview";
import type {
  TeacherReviewMilestoneSummary,
  TeacherStudentSubmissionRow,
} from "@/lib/v2/assessment/teacherReviewRepository";
import { formatAssessmentDateTimeJa } from "@/lib/v2/assessment/formatAssessmentDate";
import {
  caseDisplayLabel,
  lateReviewStatusLabel,
  reviewDisplayStatusLabel,
  studentIdLabel,
} from "@/lib/v2/assessment/teacherReviewLabels";
import {
  loadTeacherReviewOrderPayload,
  saveTeacherReviewOrder,
} from "@/lib/v2/assessment/teacherReviewOrderStorage";
import { teacherTimingJudgmentLabel } from "@/lib/v2/assessment/teacherReviewTimingDisplay";
import {
  evaluationTypeLabel,
  formatSubmissionScopeJa,
  statusLabel,
} from "@/lib/v2/assessment/submissionScope";
import FinalRelatedDiagramPreview from "@/components/v2/assessment/FinalRelatedDiagramPreview";
import FinalCombinedAiPanel from "@/components/v2/assessment/FinalCombinedAiPanel";
import TeacherAiExportDialog from "@/components/v2/assessment/TeacherAiExportDialog";
import TeacherAiEvaluationImportDialog from "@/components/v2/assessment/TeacherAiEvaluationImportDialog";
import TeacherAiBatchExportDialog from "@/components/v2/assessment/TeacherAiBatchExportDialog";
import TeacherAiBatchImportDialog from "@/components/v2/assessment/TeacherAiBatchImportDialog";

type FilterKey =
  | "all"
  | "unsubmitted"
  | "submitted"
  | "late"
  | "pending"
  | "has_candidate"
  | "no_candidate"
  | "ai_unevaluated"
  | "not_returned"
  | "exclude_evaluated";

type SortKey = "name" | "submitted_at" | "count";

type Props = {
  milestone: TeacherReviewMilestoneSummary;
  rows: TeacherStudentSubmissionRow[];
};

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "すべて" },
  { key: "unsubmitted", label: "未提出" },
  { key: "submitted", label: "提出済み" },
  { key: "late", label: "期限後" },
  { key: "pending", label: "教員確認待ち" },
  { key: "has_candidate", label: "評価対象あり" },
  { key: "no_candidate", label: "評価対象なし" },
  { key: "ai_unevaluated", label: "AI未評価のみ" },
  { key: "not_returned", label: "未返却のみ" },
  { key: "exclude_evaluated", label: "評価済み除外" },
];

function matchesFilter(
  row: TeacherStudentSubmissionRow,
  filter: FilterKey,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "unsubmitted":
      return row.isUnsubmitted;
    case "submitted":
      return !row.isUnsubmitted;
    case "late":
      return row.isLate;
    case "pending":
      return row.isPendingLateReview;
    case "has_candidate":
      return row.hasCandidate;
    case "no_candidate":
      return !row.isUnsubmitted && !row.hasCandidate;
    case "ai_unevaluated":
      return row.hasCandidate && !row.hasActiveAiEvaluation;
    case "not_returned":
      return row.reviewSummary.status !== "returned";
    case "exclude_evaluated":
      return (
        row.reviewSummary.status !== "completed" &&
        row.reviewSummary.status !== "returned" &&
        row.reviewSummary.status !== "return_revoked"
      );
  }
}

function rowTone(row: TeacherStudentSubmissionRow): string {
  if (row.isUnsubmitted) return "bg-slate-50 text-slate-500";
  if (row.hasCandidate) return "bg-emerald-50/60 text-slate-900";
  if (row.isLate || row.isPendingLateReview) return "bg-amber-50/70 text-amber-950";
  return "text-slate-800";
}

function compareRows(
  a: TeacherStudentSubmissionRow,
  b: TeacherStudentSubmissionRow,
  sort: SortKey,
): number {
  if (sort === "name") {
    return a.student.displayName.localeCompare(b.student.displayName, "ja");
  }
  if (sort === "count") {
    return b.submissionCount - a.submissionCount;
  }
  const at = a.latestSubmittedAt ?? "";
  const bt = b.latestSubmittedAt ?? "";
  if (!at && !bt) return 0;
  if (!at) return 1;
  if (!bt) return -1;
  return bt.localeCompare(at);
}

/** student.id で1行に正規化 */
function dedupeByStudentId(
  list: TeacherStudentSubmissionRow[],
): TeacherStudentSubmissionRow[] {
  const seen = new Set<string>();
  const out: TeacherStudentSubmissionRow[] = [];
  for (const row of list) {
    if (seen.has(row.student.id)) continue;
    seen.add(row.student.id);
    out.push(row);
  }
  return out;
}

function isFilterKey(v: string | null): v is FilterKey {
  return (
    v === "all" ||
    v === "unsubmitted" ||
    v === "submitted" ||
    v === "late" ||
    v === "pending" ||
    v === "has_candidate" ||
    v === "no_candidate" ||
    v === "ai_unevaluated" ||
    v === "not_returned" ||
    v === "exclude_evaluated"
  );
}

function isSortKey(v: string | null): v is SortKey {
  return v === "name" || v === "submitted_at" || v === "count";
}

function canBulkReturnRow(row: TeacherStudentSubmissionRow): boolean {
  const rs = row.reviewSummary;
  return (
    Boolean(rs.reviewId && rs.updatedAt && row.candidateSubmissionId) &&
    (rs.status === "completed" || rs.status === "return_revoked")
  );
}

type BulkOpSummary = {
  label: string;
  successCount: number;
  failureCount: number;
  failMessages: string[];
};

export default function TeacherReviewStudentsClient({
  milestone,
  rows: initialRows,
}: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [filter, setFilter] = useState<FilterKey>(() => {
    const fromUrl = searchParams.get("filter");
    if (isFilterKey(fromUrl)) return fromUrl;
    if (typeof window !== "undefined") {
      const stored = loadTeacherReviewOrderPayload(milestone.milestoneId);
      if (stored && isFilterKey(stored.filter)) return stored.filter;
    }
    return "all";
  });
  const [sort, setSort] = useState<SortKey>(() => {
    const fromUrl = searchParams.get("sort");
    if (isSortKey(fromUrl)) return fromUrl;
    if (typeof window !== "undefined") {
      const stored = loadTeacherReviewOrderPayload(milestone.milestoneId);
      if (stored && isSortKey(stored.sort)) return stored.sort;
    }
    return "name";
  });
  const [rows, setRows] = useState(() => dedupeByStudentId(initialRows));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkResults, setBulkResults] = useState<BulkCompleteItemResult[] | null>(
    null,
  );
  const [bulkOpSummary, setBulkOpSummary] = useState<BulkOpSummary | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [categoryProgress, setCategoryProgress] = useState<
    Record<string, Record<FinalCategoryKey, FinalCategoryProgressStatus>>
  >({});
  const [categoryTotals, setCategoryTotals] = useState<{
    targetCount: number;
    byCategory: Record<FinalCategoryKey, Record<FinalCategoryProgressStatus, number>>;
  } | null>(null);

  useEffect(() => {
    if (milestone.milestoneType !== "final") return;
    void listFinalCategoryProgressAction(milestone.milestoneId).then((res) => {
      if (!res.ok) return;
      setCategoryProgress(res.byStudent);
      setCategoryTotals(res.totals);
    });
  }, [milestone.milestoneId, milestone.milestoneType]);

  const visible = useMemo(() => {
    const filtered = dedupeByStudentId(rows).filter((r) =>
      matchesFilter(r, filter),
    );
    const sorted = [...filtered];
    sorted.sort((a, b) => compareRows(a, b, sort));
    return sorted;
  }, [rows, filter, sort]);

  /** 前後ナビは一覧で見ている（filter+sort 後の）順序と一致させる */
  const orderedStudentIds = useMemo(
    () => visible.map((r) => r.student.id),
    [visible],
  );

  const syncListQuery = (nextFilter: FilterKey, nextSort: SortKey) => {
    const params = new URLSearchParams();
    if (nextFilter !== "all") params.set("filter", nextFilter);
    if (nextSort !== "name") params.set("sort", nextSort);
    const q = params.toString();
    const path = `/v2/teacher/reviews/${milestone.milestoneId}`;
    router.replace(q ? `${path}?${q}` : path, { scroll: false });
  };

  const persistOrderAndOpen = (studentId: string) => {
    saveTeacherReviewOrder({
      milestoneId: milestone.milestoneId,
      studentIds: orderedStudentIds,
      filter,
      sort,
    });
    const params = new URLSearchParams();
    if (filter !== "all") params.set("filter", filter);
    if (sort !== "name") params.set("sort", sort);
    const q = params.toString();
    const base = `/v2/teacher/reviews/${milestone.milestoneId}/${studentId}`;
    router.push(q ? `${base}?${q}` : base);
  };

  const selectableIds = useMemo(() => {
    const ids = new Set<string>();
    for (const row of visible) {
      if (
        row.reviewSummary.canBulkComplete &&
        row.reviewSummary.reviewId &&
        row.reviewSummary.updatedAt &&
        row.candidateSubmissionId
      ) {
        ids.add(row.student.id);
      }
    }
    return ids;
  }, [visible]);

  /** 表示中の承認待ち提出（提出単位） */
  const visiblePendingLateSubmissionIds = useMemo(() => {
    const ids: string[] = [];
    for (const row of visible) {
      for (const id of row.pendingLateSubmissionIds ?? []) {
        ids.push(id);
      }
    }
    return ids;
  }, [visible]);

  /** 表示中の確定済み・未返却（返却取消含む） */
  const visibleReturnableItems = useMemo(() => {
    return visible.filter(canBulkReturnRow).map((r) => ({
      studentId: r.student.id,
      submissionId: r.candidateSubmissionId!,
      reviewId: r.reviewSummary.reviewId!,
      baseUpdatedAt: r.reviewSummary.updatedAt!,
    }));
  }, [visible]);

  /** AI解析用エクスポート対象（一括確定の「選択 N 件」とは別）。visible + selected + candidate */
  const selectedAiExportSubmissionIds = useMemo(() => {
    return visible
      .filter((r) => selected.has(r.student.id) && r.candidateSubmissionId)
      .map((r) => r.candidateSubmissionId!);
  }, [visible, selected]);

  const hasRowSelection = selected.size > 0;
  const selectedAiExportCount = selectedAiExportSubmissionIds.length;
  const aiExportBlockedByEmptySelection =
    hasRowSelection && selectedAiExportCount === 0;
  const aiExportButtonLabel = !hasRowSelection
    ? "AI解析用エクスポート（評価対象全員）"
    : aiExportBlockedByEmptySelection
      ? "選択した学生にAI解析対象の提出がありません"
      : `選択した${selectedAiExportCount}名をAI解析用エクスポート`;
  const aiExportSubmissionIds = !hasRowSelection
    ? undefined
    : selectedAiExportSubmissionIds;
  const zipExportButtonLabel = !hasRowSelection
    ? "一括AI Package Export（ZIP）"
    : aiExportBlockedByEmptySelection
      ? "選択した学生にAI解析対象の提出がありません"
      : `選択した${selectedAiExportCount}名を一括AI Package Export（ZIP）`;

  const selectedCount = [...selected].filter((id) => selectableIds.has(id)).length;

  const toggleSelect = (studentId: string, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(studentId);
      else next.delete(studentId);
      return next;
    });
  };

  const toggleSelectAllVisible = (checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const row of visible) {
        if (checked) next.add(row.student.id);
        else next.delete(row.student.id);
      }
      return next;
    });
  };

  const refreshRows = () => {
    startTransition(async () => {
      const res = await listTeacherStudentSubmissionRowsAction(
        milestone.milestoneId,
      );
      if (!res.ok) {
        setBulkError("一覧の再取得に失敗しました。");
        return;
      }
      setRows(dedupeByStudentId(res.rows));
    });
  };

  const onBulkComplete = () => {
    const items = visible
      .filter((r) => selected.has(r.student.id) && selectableIds.has(r.student.id))
      .map((r) => ({
        studentId: r.student.id,
        submissionId: r.candidateSubmissionId!,
        reviewId: r.reviewSummary.reviewId!,
        baseUpdatedAt: r.reviewSummary.updatedAt!,
      }));
    if (items.length === 0) return;
    const ok = window.confirm(
      `選択した${items.length}件の評価を確定します。\n学生への返却はまだ行われません。`,
    );
    if (!ok) return;

    setBulkError(null);
    setBulkResults(null);
    setBulkOpSummary(null);
    startTransition(async () => {
      const res = await bulkCompleteTeacherAssessmentReviewsAction({
        milestoneId: milestone.milestoneId,
        items,
      });
      if (!res.ok) {
        setBulkError(res.message);
        return;
      }
      setBulkResults(res.results);
      setBulkOpSummary({
        label: "一括確定",
        successCount: res.successCount,
        failureCount: res.failureCount,
        failMessages: res.results
          .filter((r) => !r.ok)
          .map((r) => r.message)
          .slice(0, 5),
      });
      setSelected((prev) => {
        const next = new Set(prev);
        for (const r of res.results) {
          if (r.ok) next.delete(r.studentId);
        }
        return next;
      });
      const listed = await listTeacherStudentSubmissionRowsAction(
        milestone.milestoneId,
      );
      if (listed.ok) setRows(dedupeByStudentId(listed.rows));
    });
  };

  const onBulkApprove = () => {
    const submissionIds = visiblePendingLateSubmissionIds;
    if (submissionIds.length === 0) return;
    const ok = window.confirm(
      `現在表示中の未承認の提出${submissionIds.length}件を一括承認しますか？`,
    );
    if (!ok) return;

    setBulkError(null);
    setBulkResults(null);
    setBulkOpSummary(null);
    startTransition(async () => {
      const res = await bulkApproveLateAssessmentSubmissionsAction({
        submissionIds,
      });
      if (!res.ok) {
        setBulkError(res.message);
        return;
      }
      setBulkOpSummary({
        label: "一括承認",
        successCount: res.successCount,
        failureCount: res.failureCount,
        failMessages: res.results
          .filter((r: BulkApproveLateItemResult) => !r.ok)
          .map((r) => r.message)
          .slice(0, 5),
      });
      const listed = await listTeacherStudentSubmissionRowsAction(
        milestone.milestoneId,
      );
      if (listed.ok) setRows(dedupeByStudentId(listed.rows));
    });
  };

  const onBulkReturn = () => {
    const items = visibleReturnableItems;
    if (items.length === 0) return;
    const ok = window.confirm(
      `現在表示中の確定済み評価${items.length}件を学生へ返却します。返却後、学生が評価を閲覧できるようになります。`,
    );
    if (!ok) return;

    setBulkError(null);
    setBulkResults(null);
    setBulkOpSummary(null);
    startTransition(async () => {
      const res = await bulkReturnTeacherAssessmentReviewsAction({
        milestoneId: milestone.milestoneId,
        items,
      });
      if (!res.ok) {
        setBulkError(res.message);
        return;
      }
      setBulkResults(
        res.results.map(
          (r: BulkReturnItemResult): BulkCompleteItemResult => ({
            studentId: r.studentId,
            ok: r.ok,
            kind: r.kind,
            message: r.message,
          }),
        ),
      );
      setBulkOpSummary({
        label: "一括返却",
        successCount: res.successCount,
        failureCount: res.failureCount,
        failMessages: res.results
          .filter((r) => !r.ok)
          .map((r) => r.message)
          .slice(0, 5),
      });
      const listed = await listTeacherStudentSubmissionRowsAction(
        milestone.milestoneId,
      );
      if (listed.ok) setRows(dedupeByStudentId(listed.rows));
    });
  };

  const allVisibleChecked =
    visible.length > 0 && visible.every((r) => selected.has(r.student.id));
  const someVisibleChecked = visible.some((r) => selected.has(r.student.id));

  const bulkFailByStudent = useMemo(() => {
    const map = new Map<string, string>();
    if (!bulkResults) return map;
    for (const r of bulkResults) {
      if (!r.ok) map.set(r.studentId, r.message);
    }
    return map;
  }, [bulkResults]);

  const pendingApproveCount = visiblePendingLateSubmissionIds.length;
  const pendingReturnCount = visibleReturnableItems.length;

  return (
    <div className="flex min-h-full flex-col">
      {/* 画面全体を縦スクロールする。学生一覧と評価確認を先に置く。 */}
      <div className="space-y-3 border-b border-slate-200 bg-slate-50 px-4 pb-3 pt-4 sm:px-6">
        <div>
          <Link
            href="/v2/teacher/reviews"
            className="inline-flex min-h-11 items-center text-sm text-slate-500 hover:underline"
          >
            ← 課題一覧
          </Link>
          <h1 className="mt-1 text-xl font-bold text-slate-900 sm:text-2xl">
            {milestone.title}
          </h1>
          <p className="mt-1 text-xs text-slate-600 sm:text-sm">
            {milestone.cycleTitle} ・ {caseDisplayLabel(milestone.caseId)} ・{" "}
            {formatSubmissionScopeJa(
              milestone.milestoneType,
              milestone.submissionScope,
            )}{" "}
            ・ {evaluationTypeLabel(milestone.evaluationType)} ・{" "}
            {statusLabel(milestone.status)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            提出期限：{formatAssessmentDateTimeJa(milestone.deadlineAt)} ・ 実学生{" "}
            {milestone.realStudentCount}名・提出{" "}
            {milestone.submittedStudentCount}名・未提出{" "}
            {milestone.unsubmittedStudentCount}名・AI評価対象{" "}
            {milestone.candidateStudentCount}件
            {milestone.verificationStudentCount > 0
              ? `・検証用 ${milestone.verificationStudentCount}ID（本番対象外）`
              : ""}
          </p>
          {milestone.milestoneType === "final" ? (
            <FinalRelatedDiagramPreview milestoneId={milestone.milestoneId} />
          ) : null}
          <details className="mt-3 rounded-lg border border-slate-200 bg-white p-3">
            <summary className="cursor-pointer text-sm font-medium text-slate-800">
              評価資料の書き出し・取込
            </summary>
            <div className="mt-3 flex flex-wrap gap-2">
              <TeacherAiExportDialog
                mode={{
                  kind: "milestone",
                  milestoneId: milestone.milestoneId,
                }}
                buttonLabel={aiExportButtonLabel}
                disabled={aiExportBlockedByEmptySelection}
                submissionIds={aiExportSubmissionIds}
              />
              <TeacherAiEvaluationImportDialog buttonLabel="AI評価結果を取込" />
              <TeacherAiBatchExportDialog
                milestoneId={milestone.milestoneId}
                submissionIds={aiExportSubmissionIds}
                buttonLabel={zipExportButtonLabel}
                disabled={aiExportBlockedByEmptySelection}
              />
              <TeacherAiBatchImportDialog buttonLabel="一括AI結果 Import" />
            </div>
          </details>
        </div>

        <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-950 sm:text-sm">
          現在、対象学生は組織内の有効学生全員で集計しています。
        </div>
        {milestone.milestoneType === "final" && categoryTotals ? (
          <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700">
            評価対象 {categoryTotals.targetCount}名の進捗
            {FINAL_CATEGORY_KEYS.map((category) => (
              <p key={category} className="mt-1">
                {FINAL_CATEGORY_LABELS[category]}：
                未確認 {categoryTotals.byCategory[category].unconfirmed} ・
                下書き {categoryTotals.byCategory[category].draft} ・
                確定 {categoryTotals.byCategory[category].completed} ・
                返却済み {categoryTotals.byCategory[category].returned} ・
                評価不能 {categoryTotals.byCategory[category].unevaluable}
              </p>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              className={`flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${
                filter === f.key
                  ? "bg-slate-900 text-white"
                  : "border border-slate-300 bg-white text-slate-700"
              }`}
              onClick={() => {
                setFilter(f.key);
                syncListQuery(f.key, sort);
              }}
            >
              {f.label}
            </button>
          ))}
          <label className="flex min-h-11 items-center gap-2 text-sm text-slate-600 sm:ml-auto">
            並び替え
            <select
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3"
              value={sort}
              onChange={(e) => {
                const next = e.target.value as SortKey;
                setSort(next);
                syncListQuery(filter, next);
              }}
            >
              <option value="name">学生名順</option>
              <option value="submitted_at">最新提出日時順</option>
              <option value="count">提出回数順</option>
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm text-slate-500">
            {visible.length} / {dedupeByStudentId(rows).length} 名表示
            {selectedCount > 0 ? ` ・ 選択 ${selectedCount} 件` : ""}
          </p>
          <button
            type="button"
            disabled={selectedCount === 0 || pending}
            className="flex min-h-11 items-center rounded-lg bg-emerald-700 px-4 text-sm font-medium text-white disabled:opacity-40"
            onClick={onBulkComplete}
          >
            選択した評価を確定
            {selectedCount > 0 ? `（${selectedCount}）` : ""}
          </button>
          <button
            type="button"
            disabled={pendingApproveCount === 0 || pending}
            className="flex min-h-11 items-center rounded-lg bg-amber-700 px-4 text-sm font-medium text-white disabled:opacity-40"
            onClick={onBulkApprove}
          >
            一括承認
            {pendingApproveCount > 0 ? `（${pendingApproveCount}件）` : ""}
          </button>
          <button
            type="button"
            disabled={pendingReturnCount === 0 || pending}
            className="flex min-h-11 items-center rounded-lg bg-sky-700 px-4 text-sm font-medium text-white disabled:opacity-40"
            onClick={onBulkReturn}
          >
            学生へ一括返却
            {pendingReturnCount > 0 ? `（${pendingReturnCount}件）` : ""}
          </button>
          <button
            type="button"
            disabled={pending}
            className="flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 disabled:opacity-50"
            onClick={refreshRows}
          >
            再読み込み
          </button>
          {bulkOpSummary ? (
            <div className="text-sm text-slate-700">
              <p>
                {bulkOpSummary.label}：{bulkOpSummary.successCount}件成功
                {bulkOpSummary.failureCount > 0
                  ? `・${bulkOpSummary.failureCount}件失敗`
                  : ""}
              </p>
              {bulkOpSummary.failMessages.length > 0 ? (
                <p className="mt-0.5 text-xs text-rose-700">
                  {bulkOpSummary.failMessages.join(" / ")}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>

        {bulkError ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
            {bulkError}
          </p>
        ) : null}
      </div>

      {/* 学生一覧。縦スクロールは画面全体、横だけこの中で送る。 */}
      <div className="overflow-x-auto bg-white px-4 pb-8 sm:px-6">
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">
          <thead className="sticky top-0 z-20">
            <tr className="border-b border-slate-200 bg-white text-xs font-semibold text-slate-500 shadow-[0_1px_0_0_rgba(15,23,42,0.08)]">
              <th className="bg-white px-3 py-3">
                <input
                  type="checkbox"
                  className="h-4 w-4"
                  checked={allVisibleChecked}
                  ref={(el) => {
                    if (el) {
                      el.indeterminate =
                        someVisibleChecked && !allVisibleChecked;
                    }
                  }}
                  disabled={visible.length === 0}
                  onChange={(e) => toggleSelectAllVisible(e.target.checked)}
                  aria-label="表示中の学生をすべて選択"
                />
              </th>
              <th className="bg-white px-3 py-3">学生</th>
              <th className="bg-white px-3 py-3">提出</th>
              <th className="bg-white px-3 py-3 text-right">回数</th>
              <th className="bg-white px-3 py-3">判定</th>
              <th className="bg-white px-3 py-3">確認</th>
              <th className="bg-white px-3 py-3">評価</th>
              {milestone.milestoneType === "final" ? (
                <>
                  <th className="bg-white px-3 py-3">様式2</th>
                  <th className="bg-white px-3 py-3">様式3</th>
                  <th className="bg-white px-3 py-3">関連図</th>
                  <th className="bg-white px-3 py-3">最終総括</th>
                </>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const canBulkSelect = selectableIds.has(row.student.id);
              const failMsg = bulkFailByStudent.get(row.student.id);
              const rs = row.reviewSummary;
              const pendingLateCount =
                row.pendingLateSubmissionIds?.length ?? 0;
              return (
                <tr
                  key={row.student.id}
                  className={`border-b border-slate-100 last:border-0 ${rowTone(row)}`}
                >
                  <td
                    className="px-3 py-3"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      disabled={pending}
                      checked={selected.has(row.student.id)}
                      onChange={(e) =>
                        toggleSelect(row.student.id, e.target.checked)
                      }
                      aria-label={`${row.student.displayName}を選択`}
                      title={
                        canBulkSelect
                          ? "一括確定・一括Export対象"
                          : "一括Export対象（一括確定は下書き条件を満たす場合のみ）"
                      }
                    />
                  </td>
                  <td
                    role="link"
                    tabIndex={0}
                    className="min-w-[8rem] max-w-[14rem] cursor-pointer px-3 py-3 hover:underline"
                    onClick={() => persistOrderAndOpen(row.student.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        persistOrderAndOpen(row.student.id);
                      }
                    }}
                  >
                    <span className="block truncate font-semibold">
                      {row.student.displayName}
                    </span>
                    <span className="block truncate text-xs font-normal text-slate-500">
                      {studentIdLabel(row.student)}
                    </span>
                    {failMsg ? (
                      <span className="mt-1 block text-xs font-normal text-rose-700">
                        {failMsg}
                      </span>
                    ) : null}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-xs">
                    {row.isUnsubmitted
                      ? "未提出"
                      : row.latestSubmittedAt
                        ? formatAssessmentDateTimeJa(row.latestSubmittedAt)
                        : "提出済み"}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums">
                    {row.submissionCount}
                  </td>
                  <td className="px-3 py-3 text-xs">
                    {row.isUnsubmitted
                      ? "—"
                      : teacherTimingJudgmentLabel(row.latestTimingStatus).replace(
                          "提出時判定：",
                          "",
                        )}
                  </td>
                  <td className="px-3 py-3 text-xs">
                    {lateReviewStatusLabel(row.latestLateReviewStatus)}
                    {pendingLateCount > 1 ? (
                      <span className="mt-0.5 block text-[10px] text-amber-800">
                        承認待ち {pendingLateCount}件
                      </span>
                    ) : null}
                  </td>
                  <td className="px-3 py-3">
                    <div className="space-y-0.5">
                      <p className="font-medium">
                        {reviewDisplayStatusLabel(rs.status)}
                      </p>
                      {rs.status === "draft" ||
                      rs.status === "completed" ||
                      rs.status === "returned" ||
                      rs.status === "return_revoked" ? (
                        <>
                          <p className="text-xs tabular-nums text-slate-600">
                            項目 {rs.scoredCount}/{rs.rubricTotal}
                            {rs.hasOverallComment ? " ・総合あり" : ""}
                          </p>
                          <p className="text-xs text-slate-500">
                            {rs.status === "returned" && rs.returnedAt
                              ? `返却 ${formatAssessmentDateTimeJa(rs.returnedAt)}`
                              : rs.status === "completed" && rs.completedAt
                                ? `確定 ${formatAssessmentDateTimeJa(rs.completedAt)}`
                                : rs.status === "return_revoked" && rs.completedAt
                                  ? `確定 ${formatAssessmentDateTimeJa(rs.completedAt)}（返却取消）`
                                  : rs.updatedAt
                                    ? `保存 ${formatAssessmentDateTimeJa(rs.updatedAt)}`
                                    : null}
                            {rs.updatedByName
                              ? ` ・${rs.updatedByName}`
                              : null}
                          </p>
                        </>
                      ) : null}
                    </div>
                  </td>
                  {milestone.milestoneType === "final"
                    ? FINAL_CATEGORY_KEYS.map((category) => (
                        <td key={category} className="px-3 py-3 text-xs">
                          {FINAL_CATEGORY_PROGRESS_LABELS[
                            categoryProgress[row.student.id]?.[category] ??
                              (row.isUnsubmitted ? "unevaluable" : "unconfirmed")
                          ]}
                        </td>
                      ))
                    : null}
                </tr>
              );
            })}
          </tbody>
        </table>
        {visible.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">該当する学生はいません。</p>
        ) : null}
      </div>
      {milestone.milestoneType === "final" ? (
        <div className="border-t border-slate-200 bg-slate-50 px-4 py-4 sm:px-6">
          <FinalCombinedAiPanel milestoneId={milestone.milestoneId} />
        </div>
      ) : null}
    </div>
  );
}
