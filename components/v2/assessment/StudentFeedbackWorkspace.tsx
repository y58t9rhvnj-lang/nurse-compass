"use client";

import { useCallback, useEffect, useState } from "react";
import {
  getStudentReturnedReviewDetailAction,
  listStudentReturnedReviewsAction,
  type StudentReturnedReviewDetail,
  type StudentReturnedReviewListItem,
} from "@/app/v2/actions/assessmentStudentFeedback";
import {
  getStudentReturnedRelatedDiagramReviewDetailAction,
  listStudentReturnedRelatedDiagramReviewsAction,
  type StudentReturnedRelatedDiagramReviewDetail,
  type StudentReturnedRelatedDiagramReviewListItem,
} from "@/app/v2/actions/relatedDiagramStudentFeedback";
import {
  getStudentReturnedFinalCategoryReviewAction,
  listStudentReturnedFinalCategoryReviewsAction,
} from "@/app/v2/actions/finalCategoryReview";
import { FinalCategoryReturnView } from "@/components/v2/assessment/FinalCategoryReturnView";
import {
  FINAL_CATEGORY_LABELS,
  type FinalCategoryKey,
  type StudentVisibleFormCategory,
  type StudentVisibleRelatedDiagram,
} from "@/lib/v2/assessment/finalCategoryReview";
import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_OVERALL_LEVEL_LABEL,
  RELATED_DIAGRAM_RUBRIC_LABELS,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import {
  ASSESSMENT_RUBRIC_KEYS,
  ASSESSMENT_RUBRIC_LABELS,
  ASSESSMENT_RUBRIC_LEVELS,
} from "@/lib/v2/assessment/assessmentRubric";
import { formatAssessmentDateTimeJa } from "@/lib/v2/assessment/formatAssessmentDate";
import { evaluationTypeLabel } from "@/lib/v2/assessment/submissionScope";
import {
  countUnviewedStudentFeedbackReviews,
  isStudentFeedbackReviewViewed,
  markStudentFeedbackReviewViewed,
  pruneStudentFeedbackViewed,
} from "@/lib/v2/assessment/studentFeedbackViewedStorage";

function levelLabel(value: number | null | undefined): string {
  if (value == null) return "評価なし";
  const found = ASSESSMENT_RUBRIC_LEVELS.find((l) => l.value === value);
  return found?.label ?? "評価なし";
}

export default function StudentFeedbackWorkspace({
  onCountChange,
  relatedDiagramSource,
  skipForm2 = false,
}: {
  onCountChange?: (count: number) => void;
  relatedDiagramSource?: {
    list: typeof listStudentReturnedRelatedDiagramReviewsAction;
    detail: typeof getStudentReturnedRelatedDiagramReviewDetailAction;
  };
  skipForm2?: boolean;
}) {
  const [items, setItems] = useState<StudentReturnedReviewListItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<StudentReturnedReviewDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [viewedTick, setViewedTick] = useState(0);
  const [rdItems, setRdItems] = useState<
    StudentReturnedRelatedDiagramReviewListItem[]
  >([]);
  const [rdSelectedId, setRdSelectedId] = useState<string | null>(null);
  const [rdDetail, setRdDetail] =
    useState<StudentReturnedRelatedDiagramReviewDetail | null>(null);
  const [finalItems, setFinalItems] = useState<
    Array<{ reviewId: string; category: string; milestoneTitle: string; returnedAt: string }>
  >([]);
  const [finalSelected, setFinalSelected] = useState<string | null>(null);
  const [finalDetail, setFinalDetail] = useState<StudentVisibleFormCategory | StudentVisibleRelatedDiagram | null>(null);

  const publishUnviewedCount = useCallback(
    (list: Array<{ reviewId: string }>) => {
      const ids = list.map((i) => i.reviewId);
      pruneStudentFeedbackViewed(ids);
      onCountChange?.(countUnviewedStudentFeedbackReviews(ids));
    },
    [onCountChange],
  );

  const loadList = useCallback(async () => {
    setLoading(true);
    setError(null);
    let form2Items: StudentReturnedReviewListItem[] = [];
    if (!skipForm2) {
      const res = await listStudentReturnedReviewsAction();
      if (!res.ok) {
        setLoading(false);
        setError(res.message);
        setItems([]);
        onCountChange?.(0);
        return;
      }
      form2Items = res.items;
    }
    setItems(form2Items);
    const rdRes = await (
      relatedDiagramSource?.list ?? listStudentReturnedRelatedDiagramReviewsAction
    )();
    const rdList = rdRes.ok ? rdRes.items : [];
    setRdItems(rdList);
    const finalRes = await listStudentReturnedFinalCategoryReviewsAction();
    setFinalItems(finalRes.ok ? finalRes.items : []);
    setLoading(false);
    publishUnviewedCount([
      ...form2Items,
      ...rdList.map((item) => ({ reviewId: item.reviewId })),
    ]);
  }, [onCountChange, publishUnviewedCount, relatedDiagramSource, skipForm2]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await getStudentReturnedReviewDetailAction(selectedId);
      if (cancelled) return;
      if (!res.ok) {
        setError(res.message);
        setDetail(null);
        return;
      }
      setDetail(res.review);
      // 詳細取得成功時のみ既読（一覧表示だけでは既読にしない）
      markStudentFeedbackReviewViewed(selectedId);
      setViewedTick((n) => n + 1);
      setItems((current) => {
        publishUnviewedCount(current);
        return current;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedId, publishUnviewedCount]);

  useEffect(() => {
    if (!rdSelectedId) {
      setRdDetail(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const res = await (
        relatedDiagramSource?.detail ??
        getStudentReturnedRelatedDiagramReviewDetailAction
      )(rdSelectedId);
      if (cancelled) return;
      if (!res.ok) {
        setError(res.message);
        setRdDetail(null);
        return;
      }
      setRdDetail(res.review);
      markStudentFeedbackReviewViewed(rdSelectedId);
      setViewedTick((n) => n + 1);
      setRdItems((current) => {
        publishUnviewedCount([
          ...items.map((i) => ({ reviewId: i.reviewId })),
          ...current.map((i) => ({ reviewId: i.reviewId })),
        ]);
        return current;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [rdSelectedId, items, publishUnviewedCount, relatedDiagramSource]);

  return (
    <main className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
      <header className="shrink-0 border-b border-slate-200 px-4 py-4 sm:px-6">
        <h1 className="text-xl font-bold text-slate-900">フィードバック</h1>
        <p className="mt-1 text-sm text-slate-600">
          教員から返却された評価とコメントを確認できます。
        </p>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">
        {loading ? (
          <p className="text-sm text-slate-500">読み込み中…</p>
        ) : null}
        {error ? (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
            {error}
          </p>
        ) : null}

        {!loading && items.length === 0 && rdItems.length === 0 && finalItems.length === 0 ? (
          <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-600">
            まだ返却されたフィードバックはありません。
          </p>
        ) : null}

        <ul className="space-y-3">
          {items.map((item) => {
            const open = selectedId === item.reviewId;
            const unviewed =
              viewedTick >= 0 && !isStudentFeedbackReviewViewed(item.reviewId);
            return (
              <li key={item.reviewId}>
                <button
                  type="button"
                  className={`flex min-h-11 w-full flex-col items-start rounded-xl border px-4 py-3 text-left ${
                    open
                      ? "border-sky-400 bg-sky-50"
                      : "border-slate-200 bg-white"
                  }`}
                  onClick={() =>
                    setSelectedId(open ? null : item.reviewId)
                  }
                >
                  <span className="flex w-full items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      {item.cycleTitle}
                    </span>
                    {unviewed ? (
                      <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                        未確認
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-0.5 text-sm font-medium text-slate-800">
                    {item.milestoneTitle}
                  </span>
                  <span className="mt-0.5 text-xs text-slate-600">
                    {evaluationTypeLabel(item.evaluationType)} ・ 第
                    {item.submissionNumber}回提出
                  </span>
                  <span className="mt-1 text-xs text-slate-500">
                    返却：
                    {item.returnedAt
                      ? formatAssessmentDateTimeJa(item.returnedAt)
                      : "—"}
                  </span>
                </button>

                {open && detail && detail.reviewId === item.reviewId ? (
                  <div className="mt-2 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
                    <section>
                      <h2 className="text-sm font-semibold text-slate-800">
                        評価項目
                      </h2>
                      <ul className="mt-2 space-y-2">
                        {ASSESSMENT_RUBRIC_KEYS.map((key) => {
                          const score = detail.rubricScores[key];
                          const n =
                            typeof score === "number" ? score : null;
                          return (
                            <li
                              key={key}
                              className="rounded-lg bg-slate-50 px-3 py-2"
                            >
                              <p className="text-sm font-medium text-slate-900">
                                {ASSESSMENT_RUBRIC_LABELS[key]}
                              </p>
                              <p className="mt-0.5 text-sm text-slate-700">
                                {n == null
                                  ? "評価なし"
                                  : `${n} / 5　${levelLabel(n)}`}
                              </p>
                            </li>
                          );
                        })}
                      </ul>
                    </section>

                    {detail.overallComment.trim() ? (
                      <CommentSection
                        title="総合コメント"
                        body={detail.overallComment}
                      />
                    ) : null}
                    {detail.strengthsComment.trim() ? (
                      <CommentSection
                        title="良かった点"
                        body={detail.strengthsComment}
                      />
                    ) : null}
                    {detail.nextStepsComment.trim() ? (
                      <CommentSection
                        title="次に考えてほしいこと"
                        body={detail.nextStepsComment}
                      />
                    ) : null}
                    {detail.missingInformationComment.trim() ? (
                      <CommentSection
                        title="不足情報・再確認事項"
                        body={detail.missingInformationComment}
                      />
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>

        {rdItems.length > 0 ? (
          <section className="mt-8 space-y-3">
            <h2 className="text-base font-semibold text-slate-900">
              関連図の評価
            </h2>
            <ul className="space-y-3">
              {rdItems.map((item) => {
                const open = rdSelectedId === item.reviewId;
                const unviewed =
                  viewedTick >= 0 &&
                  !isStudentFeedbackReviewViewed(item.reviewId);
                return (
                  <li key={item.reviewId}>
                    <button
                      type="button"
                      className={`flex min-h-11 w-full flex-col items-start rounded-xl border px-4 py-3 text-left ${
                        open
                          ? "border-sky-400 bg-sky-50"
                          : "border-slate-200 bg-white"
                      }`}
                      onClick={() =>
                        setRdSelectedId(open ? null : item.reviewId)
                      }
                    >
                      <span className="flex w-full items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {item.cycleTitle}
                        </span>
                        {unviewed ? (
                          <span className="rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-semibold text-white">
                            未確認
                          </span>
                        ) : null}
                      </span>
                      <span className="mt-0.5 text-sm font-medium text-slate-800">
                        {item.milestoneTitle}
                      </span>
                      <span className="mt-0.5 text-xs text-slate-600">
                        {item.milestoneTitle} ・ 関連図 ・{" "}
                        {evaluationTypeLabel(item.evaluationType)} ・ 第
                        {item.submissionNumber}回提出
                      </span>
                      {item.isLatestSubmission === false ? (
                        <span className="mt-1 text-xs font-medium text-amber-800">
                          最新提出への評価ではない
                        </span>
                      ) : null}
                      <span className="mt-1 text-xs text-slate-500">
                        返却：
                        {item.returnedAt
                          ? formatAssessmentDateTimeJa(item.returnedAt)
                          : "—"}
                      </span>
                    </button>
                    {open && rdDetail && rdDetail.reviewId === item.reviewId ? (
                      <div className="mt-2 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
                        <section>
                          <h3 className="text-sm font-semibold text-slate-800">
                            診断項目
                          </h3>
                          <ul className="mt-2 space-y-2">
                            {RELATED_DIAGRAM_DIAGNOSTIC_KEYS.map((key) => {
                              const score = rdDetail.rubricScores[key];
                              const n = typeof score === "number" ? score : null;
                              return (
                                <li
                                  key={key}
                                  className="rounded-lg bg-slate-50 px-3 py-2"
                                >
                                  <p className="text-sm font-medium text-slate-900">
                                    {key === "rd1_form3_continuity"
                                      ? "RD-1"
                                      : key === "rd2_relation_validity"
                                        ? "RD-2"
                                        : key === "rd3_cross_pattern_integration"
                                          ? "RD-3"
                                          : "RD-4"}{" "}
                                    {RELATED_DIAGRAM_RUBRIC_LABELS[key]}
                                  </p>
                                  <p className="mt-0.5 text-sm text-slate-700">
                                    {n == null ? "評価なし" : `${n} / 5`}
                                  </p>
                                </li>
                              );
                            })}
                          </ul>
                        </section>
                        <p className="text-sm text-slate-800">
                          診断合計：
                          {rdDetail.diagnosticTotal == null
                            ? "—"
                            : `${rdDetail.diagnosticTotal} / 20`}
                          <span className="ml-2 text-xs text-slate-500">
                            参考値
                          </span>
                        </p>
                        <p className="text-sm text-slate-800">
                          {RELATED_DIAGRAM_OVERALL_LEVEL_LABEL}：
                          {rdDetail.overallLevel == null
                            ? "—"
                            : `${rdDetail.overallLevel} / 5`}
                        </p>
                        {rdDetail.overallComment.trim() ? (
                          <CommentSection
                            title="全体コメント"
                            body={rdDetail.overallComment}
                          />
                        ) : null}
                        {rdDetail.strengthsComment.trim() ? (
                          <CommentSection
                            title="よい点"
                            body={rdDetail.strengthsComment}
                          />
                        ) : null}
                        {rdDetail.nextStepsComment.trim() ? (
                          <CommentSection
                            title="次に考えること"
                            body={rdDetail.nextStepsComment}
                          />
                        ) : null}
                        {rdDetail.missingInformationComment.trim() ? (
                          <CommentSection
                            title="不足情報・不確実性"
                            body={rdDetail.missingInformationComment}
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        {finalItems.length > 0 ? (
          <section className="mt-6 space-y-2">
            <h2 className="text-sm font-semibold text-slate-800">最終提出の区分評価</h2>
            <ul className="space-y-2">
              {finalItems.map((item) => {
                const open = finalSelected === `${item.category}:${item.reviewId}`;
                return (
                  <li key={`${item.category}:${item.reviewId}`}>
                    <button
                      type="button"
                      className="flex min-h-11 w-full flex-col items-start rounded-xl border border-slate-200 bg-white px-4 py-3 text-left"
                      onClick={() => {
                        const key = `${item.category}:${item.reviewId}`;
                        setFinalSelected(open ? null : key);
                        if (!open) {
                          void getStudentReturnedFinalCategoryReviewAction({
                            reviewId: item.reviewId,
                            category: item.category,
                          }).then((res) => {
                            setFinalDetail(res.ok ? res.review : null);
                          });
                        }
                      }}
                    >
                      <span className="text-sm font-medium text-slate-800">
                        {item.milestoneTitle} ・ {FINAL_CATEGORY_LABELS[item.category as FinalCategoryKey] ?? item.category}
                      </span>
                      <span className="text-xs text-slate-500">返却：{item.returnedAt}</span>
                    </button>
                    {open && finalDetail ? (
                      <div className="mt-2 rounded-xl border border-slate-200 bg-white p-4">
                        <FinalCategoryReturnView review={finalDetail} />
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
}

function CommentSection({ title, body }: { title: string; body: string }) {
  return (
    <section>
      <h2 className="text-sm font-semibold text-slate-800">{title}</h2>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{body}</p>
    </section>
  );
}
