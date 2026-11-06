"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { listTeacherRelatedDiagramStudentRowsAction } from "@/app/v2/actions/relatedDiagramTeacherReview";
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
import RelatedDiagramLateReviewActions from "./RelatedDiagramLateReviewActions";
import RelatedDiagramTeacherAiImportDialog from "./RelatedDiagramTeacherAiImportDialog";

type FilterKey =
  | "all"
  | "unsubmitted"
  | "submitted"
  | "late"
  | "pending"
  | "has_candidate"
  | "no_candidate"
  | "not_returned"
  | "exclude_evaluated";

type SortKey = "name" | "submitted_at" | "count";

const FILTERS: Array<{ key: FilterKey; label: string }> = [
  { key: "all", label: "すべて" },
  { key: "unsubmitted", label: "未提出" },
  { key: "submitted", label: "提出済み" },
  { key: "late", label: "期限後" },
  { key: "pending", label: "教員確認待ち" },
  { key: "has_candidate", label: "評価対象あり" },
  { key: "no_candidate", label: "評価対象なし" },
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
  return FILTERS.some((f) => f.key === v);
}

function isSortKey(v: string | null): v is SortKey {
  return v === "name" || v === "submitted_at" || v === "count";
}

export default function RelatedDiagramTeacherStudentsClient({
  milestone,
  rows: initialRows,
}: {
  milestone: TeacherReviewMilestoneSummary;
  rows: TeacherStudentSubmissionRow[];
}) {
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
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const visible = useMemo(() => {
    const filtered = dedupeByStudentId(rows).filter((r) =>
      matchesFilter(r, filter),
    );
    const sorted = [...filtered];
    sorted.sort((a, b) => compareRows(a, b, sort));
    return sorted;
  }, [rows, filter, sort]);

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

  const refreshRows = () => {
    startTransition(async () => {
      const res = await listTeacherRelatedDiagramStudentRowsAction(
        milestone.milestoneId,
      );
      if (!res.ok) {
        setError("一覧の再取得に失敗しました。");
        return;
      }
      setError(null);
      setRows(dedupeByStudentId(res.rows));
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="shrink-0 space-y-3 border-b border-slate-200 bg-slate-50 px-4 pb-3 pt-4 sm:px-6">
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
            {milestone.unsubmittedStudentCount}名・評価対象{" "}
            {milestone.candidateStudentCount}件
            {milestone.verificationStudentCount > 0
              ? `・検証用 ${milestone.verificationStudentCount}ID（本番対象外）`
              : ""}
          </p>
        </div>

        <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-950 sm:text-sm">
          現在、対象学生は組織内の有効学生全員で集計しています。
        </div>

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
          </p>
          <button
            type="button"
            disabled={pending}
            className="flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 disabled:opacity-50"
            onClick={refreshRows}
          >
            再読み込み
          </button>
          <RelatedDiagramTeacherAiImportDialog
            channel="production"
            buttonLabel="AI評価結果を取込"
          />
          {milestone.verificationStudentCount > 0 ? (
            <RelatedDiagramTeacherAiImportDialog
              channel="verification"
              buttonLabel="検証用: AI評価結果を取込"
            />
          ) : null}
          <p className="w-full text-xs text-slate-500">
            個別Exportは学生詳細の「この提出をAI解析用エクスポート」から行います。一括ZIPは未実装です。
          </p>
        </div>
        {error ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
            {error}
          </p>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-auto overscroll-contain bg-white px-4 pb-8 sm:px-6">
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">
          <thead className="sticky top-0 z-20">
            <tr className="border-b border-slate-200 bg-white text-xs font-semibold text-slate-500 shadow-[0_1px_0_0_rgba(15,23,42,0.08)]">
              <th className="bg-white px-3 py-3">学生</th>
              <th className="bg-white px-3 py-3">提出</th>
              <th className="bg-white px-3 py-3 text-right">回数</th>
              <th className="bg-white px-3 py-3">判定</th>
              <th className="bg-white px-3 py-3">確認</th>
              <th className="bg-white px-3 py-3">評価</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const rs = row.reviewSummary;
              const pendingLateCount = row.pendingLateSubmissionIds.length;
              return (
                <tr
                  key={row.student.id}
                  className={`border-b border-slate-100 last:border-0 ${rowTone(row)}`}
                >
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
                  <td
                    className="px-3 py-3 text-xs"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {row.isUnsubmitted ? (
                      "—"
                    ) : pendingLateCount > 0 ? (
                      <div className="space-y-1">
                        {row.pendingLateSubmissionIds.map((id) => (
                          <RelatedDiagramLateReviewActions
                            key={id}
                            submissionId={id}
                            lateReviewStatus="pending"
                            timingIsLate
                            onDone={refreshRows}
                          />
                        ))}
                      </div>
                    ) : (
                      <>
                        {lateReviewStatusLabel(row.latestLateReviewStatus)}
                      </>
                    )}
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
                </tr>
              );
            })}
          </tbody>
        </table>
        {visible.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">該当する学生はいません。</p>
        ) : null}
      </div>
    </div>
  );
}
