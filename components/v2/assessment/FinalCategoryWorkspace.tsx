"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  adoptFinalCombinedAiAction,
  cancelFinalCombinedAiAdoptionAction,
  getFinalCategoryReviewBundleAction,
  previewFinalCategoryReturnAction,
  returnFinalCategoryReviewAction,
  saveFinalCategoryReviewAction,
  saveFinalRelatedDiagramCategoryAction,
} from "@/app/v2/actions/finalCategoryReview";
import {
  ASSESSMENT_RUBRIC_KEYS,
  ASSESSMENT_RUBRIC_LABELS,
  type AssessmentRubricKey,
} from "@/lib/v2/assessment/assessmentRubric";
import {
  emptyFormCategoryDraft,
  FINAL_CATEGORY_LABELS,
  teacherModifiedFormKeys,
  teacherModifiedRelatedLevel,
  type FinalCategoryKey,
  type FinalFormCategoryDraft,
  type FinalFormCategoryKey,
} from "@/lib/v2/assessment/finalCategoryReview";
import {
  planFinalCombinedAiAdoption,
  type AdoptionPlan,
} from "@/lib/v2/assessment/finalCombinedAiAdoptionPlan";
import type { CombinedAiStudentView } from "@/lib/v2/assessment/finalCombinedAiStudentView";
import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_OVERALL_LEVEL_LABEL,
  RELATED_DIAGRAM_RUBRIC_LABELS,
  emptyRelatedDiagramRubricScores,
  type RelatedDiagramRubricScores,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import type { FinalReviewTabKey } from "@/components/v2/assessment/FinalCombinedAiStudentPane";

type Props = {
  milestoneId: string;
  studentId: string;
  submissionId: string | null;
  materialId: string | null;
  stagingId: string | null;
  tab: FinalReviewTabKey;
  aiView: CombinedAiStudentView | null;
  aiResult: unknown;
  materialMissing: boolean;
};

function emptyRelated(): {
  scores: RelatedDiagramRubricScores;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
  status: "draft" | "completed";
  returnedAt: string | null;
  returnRevokedAt: string | null;
  adoptedLevel: number | null;
  reviewId: string | null;
} {
  return {
    scores: emptyRelatedDiagramRubricScores(),
    overallComment: "",
    strengthsComment: "",
    nextStepsComment: "",
    missingInformationComment: "",
    privateNote: "",
    status: "draft",
    returnedAt: null,
    returnRevokedAt: null,
    adoptedLevel: null,
    reviewId: null,
  };
}

export default function FinalCategoryWorkspace({
  milestoneId,
  studentId,
  submissionId,
  materialId,
  stagingId,
  tab,
  aiView,
  aiResult,
  materialMissing,
}: Props) {
  const [forms, setForms] = useState<Record<FinalFormCategoryKey, FinalFormCategoryDraft & { reviewId: string | null }>>({
    form2: { ...emptyFormCategoryDraft(), reviewId: null },
    form3: { ...emptyFormCategoryDraft(), reviewId: null },
    summative: { ...emptyFormCategoryDraft(), reviewId: null },
  });
  const [related, setRelated] = useState(emptyRelated);
  const [captureId, setCaptureId] = useState<string | null>(null);
  const [adoptionId, setAdoptionId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [plan, setPlan] = useState<AdoptionPlan | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const res = await getFinalCategoryReviewBundleAction({
      milestoneId,
      studentId,
      submissionId,
      materialId,
    });
    if (!res.ok) {
      setMessage(res.message);
      return;
    }
    setCaptureId(res.captureId);
    setAdoptionId(res.latestAdoptionId);
    setForms((prev) => {
      const next = { ...prev };
      for (const category of ["form2", "form3", "summative"] as const) {
        const row = res.forms[category];
        next[category] = row
          ? {
              rubricScores: row.rubricScores,
              itemRationales: row.itemRationales,
              overallComment: row.overallComment,
              strengthsComment: row.strengthsComment,
              nextStepsComment: row.nextStepsComment,
              missingInformationComment: row.missingInformationComment,
              privateNote: row.privateNote,
              status: row.status,
              returnedAt: row.returnedAt,
              returnRevokedAt: row.returnRevokedAt,
              adoptedSnapshot: row.adoptedSnapshot,
              reviewId: row.id,
            }
          : { ...emptyFormCategoryDraft(), reviewId: null };
      }
      return next;
    });
    if (res.related) {
      setRelated({
        scores: res.related.scores,
        overallComment: res.related.overallComment,
        strengthsComment: res.related.strengthsComment,
        nextStepsComment: res.related.nextStepsComment,
        missingInformationComment: res.related.missingInformationComment,
        privateNote: res.related.privateNote,
        status: res.related.status,
        returnedAt: res.related.returnedAt,
        returnRevokedAt: res.related.returnRevokedAt,
        adoptedLevel: res.related.adoptedLevel,
        reviewId: res.related.id,
      });
    } else {
      setRelated(emptyRelated());
    }
  }, [milestoneId, studentId, submissionId, materialId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const currentCategory: FinalCategoryKey | null =
    tab === "form2" || tab === "form3" || tab === "related-diagram" || tab === "overview"
      ? tab === "overview"
        ? "summative"
        : tab === "related-diagram"
          ? "related_diagram"
          : tab
      : null;

  const draftsForPlan = useMemo(
    () => ({
      form2: forms.form2,
      form3: forms.form3,
      summative: forms.summative,
    }),
    [forms],
  );

  function showPlan(next: AdoptionPlan) {
    setPlan(next);
    setPreview(null);
  }

  async function confirmAdopt(replace: boolean) {
    if (!stagingId || !plan) return;
    setBusy(true);
    const res = await adoptFinalCombinedAiAction({
      stagingId,
      scope: plan.scope,
      category: plan.scope === "student" ? null : currentCategory,
      keys: plan.formChanges.filter((row) => !row.skippedReason).map((row) => row.key),
      mode: replace ? "replace" : "fill_empty",
      confirmReplace: replace,
    });
    setBusy(false);
    setMessage(res.ok ? "採用内容を下書きへ反映しました。確定と返却はまだ行いません。" : res.message);
    setPlan(null);
    if (res.ok) await reload();
  }

  async function saveForm(category: FinalFormCategoryKey, complete: boolean) {
    const draft = forms[category];
    setBusy(true);
    const res = await saveFinalCategoryReviewAction({
      milestoneId,
      studentId,
      category,
      submissionId,
      materialId,
      rubricScores: draft.rubricScores,
      itemRationales: draft.itemRationales,
      overallComment: draft.overallComment,
      strengthsComment: draft.strengthsComment,
      nextStepsComment: draft.nextStepsComment,
      missingInformationComment: draft.missingInformationComment,
      privateNote: draft.privateNote,
      complete,
    });
    setBusy(false);
    setMessage(res.ok ? (complete ? "この区分を確定しました。返却はまだ行いません。" : "下書きを保存しました。") : res.message);
    if (res.ok) await reload();
  }

  async function saveRelated(complete: boolean) {
    setBusy(true);
    const res = await saveFinalRelatedDiagramCategoryAction({
      captureId,
      materialId: captureId ? null : materialId,
      scores: related.scores,
      overallComment: related.overallComment,
      strengthsComment: related.strengthsComment,
      nextStepsComment: related.nextStepsComment,
      missingInformationComment: related.missingInformationComment,
      privateNote: related.privateNote,
      complete,
    });
    setBusy(false);
    setMessage(res.ok ? (complete ? "関連図評価を確定しました。返却はまだ行いません。" : "下書きを保存しました。") : res.message);
    if (res.ok) await reload();
  }

  async function showReturnPreview(category: FinalCategoryKey) {
    const res =
      category === "related_diagram"
        ? await previewFinalCategoryReturnAction({
            category,
            relatedScores: related.scores,
            overallComment: related.overallComment,
            strengthsComment: related.strengthsComment,
            nextStepsComment: related.nextStepsComment,
            missingInformationComment: related.missingInformationComment,
          })
        : await previewFinalCategoryReturnAction({
            category,
            rubricScores: forms[category].rubricScores,
            itemRationales: forms[category].itemRationales,
            overallComment: forms[category].overallComment,
            strengthsComment: forms[category].strengthsComment,
            nextStepsComment: forms[category].nextStepsComment,
            missingInformationComment: forms[category].missingInformationComment,
          });
    if (!res.ok) {
      setMessage(res.message);
      return;
    }
    setPreview(JSON.stringify(res.preview, null, 2));
  }

  async function returnCategory(category: FinalCategoryKey) {
    const reviewId = category === "related_diagram" ? related.reviewId : forms[category].reviewId;
    if (!reviewId) return;
    setBusy(true);
    const res = await returnFinalCategoryReviewAction({ reviewId, category });
    setBusy(false);
    setMessage(res.ok ? "学生へ返却しました。" : res.message);
    if (res.ok) await reload();
  }

  if (materialMissing) {
    return (
      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
        未保存資料は評価不能です。提出記録は作成しません。
      </p>
    );
  }

  return (
    <div className="space-y-3" data-final-category-workspace="true">
      {message ? <p className="text-sm text-slate-700">{message}</p> : null}

      {tab === "overview" ? (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-sm font-semibold text-slate-800">AI評価と教員評価の比較</p>
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="px-2 py-2">区分</th>
                  <th className="px-2 py-2">AI評価</th>
                  <th className="px-2 py-2">教員評価</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-slate-100">
                  <td className="px-2 py-2">様式2</td>
                  <td className="px-2 py-2">{aiView?.summaries.form2 ?? "候補なし"}</td>
                  <td className="px-2 py-2">{summarizeForm(forms.form2)}</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <td className="px-2 py-2">様式3</td>
                  <td className="px-2 py-2">{aiView?.summaries.form3 ?? "候補なし"}</td>
                  <td className="px-2 py-2">{summarizeForm(forms.form3)}</td>
                </tr>
                <tr className="border-b border-slate-100">
                  <td className="px-2 py-2">関連図</td>
                  <td className="px-2 py-2">{aiView?.summaries.relatedDiagram ?? "候補なし"}</td>
                  <td className="px-2 py-2">
                    Level {related.scores.overall_level ?? "未入力"}
                    {teacherModifiedRelatedLevel({
                      overallLevel: related.scores.overall_level,
                      adoptedLevel: related.adoptedLevel,
                    })
                      ? " ・教員修正"
                      : ""}
                  </td>
                </tr>
                <tr>
                  <td className="px-2 py-2">最終総括</td>
                  <td className="px-2 py-2">{aiView?.summaries.summative ?? "候補なし"}</td>
                  <td className="px-2 py-2">{summarizeForm(forms.summative)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {stagingId ? (
            <button
              type="button"
              className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
              disabled={busy}
              onClick={() =>
                showPlan(
                  planFinalCombinedAiAdoption({
                    result: aiResult,
                    scope: "student",
                    formDrafts: draftsForPlan,
                    relatedDraft: related,
                  }),
                )
              }
            >
              この学生の採用可能な評価を一括採用
            </button>
          ) : null}
        </section>
      ) : null}

      {currentCategory === "form2" || currentCategory === "form3" || currentCategory === "summative" ? (
        <FormCategoryEditor
          category={currentCategory}
          draft={forms[currentCategory]}
          aiView={aiView}
          busy={busy}
          stagingId={stagingId}
          onChange={(next) => setForms((prev) => ({ ...prev, [currentCategory]: next }))}
          onPlan={showPlan}
          onSave={() => void saveForm(currentCategory, false)}
          onComplete={() => void saveForm(currentCategory, true)}
          onPreview={() => void showReturnPreview(currentCategory)}
          onReturn={() => void returnCategory(currentCategory)}
          planDrafts={draftsForPlan}
          relatedDraft={related}
          aiResult={aiResult}
        />
      ) : null}

      {currentCategory === "related_diagram" ? (
        <section className="space-y-3 rounded-xl border border-slate-300 bg-white p-3">
          <p className="text-xs font-semibold text-slate-800">教員の正式評価（関連図）</p>
          <p className="text-xs text-slate-600">
            AI定性4軸は参考表示です。RD-1〜4へは換算しません。採用できるのは総合到達Levelだけです。
          </p>
          {aiView?.relatedDiagram.findings.map((finding) => (
            <p key={finding.key} className="text-xs text-slate-600">
              {finding.label}：{finding.statusLabel}（参考）
            </p>
          ))}
          <div className="grid gap-3 sm:grid-cols-2">
            {RELATED_DIAGRAM_DIAGNOSTIC_KEYS.map((key) => (
              <label key={key} className="text-sm text-slate-700">
                {RELATED_DIAGRAM_RUBRIC_LABELS[key]}
                <select
                  className="mt-1 h-11 w-full rounded-lg border border-slate-300 bg-white px-2"
                  value={related.scores[key] ?? ""}
                  onChange={(event) =>
                    setRelated((prev) => ({
                      ...prev,
                      scores: {
                        ...prev.scores,
                        [key]: event.target.value ? Number(event.target.value) : null,
                      },
                    }))
                  }
                >
                  <option value="">未入力</option>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
            ))}
            <label className="text-sm text-slate-700">
              {RELATED_DIAGRAM_OVERALL_LEVEL_LABEL}
              {teacherModifiedRelatedLevel({
                overallLevel: related.scores.overall_level,
                adoptedLevel: related.adoptedLevel,
              }) ? " ・教員修正" : ""}
              <select
                className="mt-1 h-11 w-full rounded-lg border border-slate-300 bg-white px-2"
                value={related.scores.overall_level ?? ""}
                onChange={(event) =>
                  setRelated((prev) => ({
                    ...prev,
                    scores: {
                      ...prev.scores,
                      overall_level: event.target.value ? Number(event.target.value) : null,
                    },
                  }))
                }
              >
                <option value="">未入力</option>
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
          {stagingId ? (
            <button
              type="button"
              className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
              disabled={busy}
              onClick={() =>
                showPlan(
                  planFinalCombinedAiAdoption({
                    result: aiResult,
                    scope: "category",
                    category: "related_diagram",
                    formDrafts: draftsForPlan,
                    relatedDraft: related,
                  }),
                )
              }
            >
              総合到達Levelを採用
            </button>
          ) : null}
          <CommentFields
            overall={related.overallComment}
            strengths={related.strengthsComment}
            next={related.nextStepsComment}
            missing={related.missingInformationComment}
            note={related.privateNote}
            onChange={(patch) => setRelated((prev) => ({ ...prev, ...patch }))}
          />
          <ActionRow
            busy={busy}
            completed={related.status === "completed"}
            returned={Boolean(related.returnedAt) && !related.returnRevokedAt}
            onSave={() => void saveRelated(false)}
            onComplete={() => void saveRelated(true)}
            onPreview={() => void showReturnPreview("related_diagram")}
            onReturn={() => void returnCategory("related_diagram")}
          />
        </section>
      ) : null}

      {adoptionId ? (
        <button
          type="button"
          className="min-h-11 rounded-lg border border-amber-300 px-3 text-sm text-amber-950"
          disabled={busy}
          onClick={() => {
            void (async () => {
              setBusy(true);
              const res = await cancelFinalCombinedAiAdoptionAction(adoptionId);
              setBusy(false);
              setMessage(res.ok ? "直前の採用を取り消しました。" : res.message);
              if (res.ok) await reload();
            })();
          }}
        >
          採用取消
        </button>
      ) : null}

      {plan ? (
        <section className="space-y-2 rounded-xl border border-sky-200 bg-sky-50 p-3">
          <p className="text-sm font-semibold text-sky-950">採用前後の確認</p>
          <ul className="space-y-1 text-xs text-slate-800">
            {plan.formChanges.map((row) => (
              <li key={`${row.category}-${row.key}`}>
                {FINAL_CATEGORY_LABELS[row.category]} {row.label}：{row.beforeScore ?? "未入力"} → {row.afterScore ?? "変更なし"}
                {row.skippedReason ? `（${row.skippedReason}）` : ""}
              </li>
            ))}
            {plan.levelChange ? (
              <li>
                関連図 総合到達Level：{plan.levelChange.beforeScore ?? "未入力"} → {plan.levelChange.afterScore ?? "変更なし"}
                {plan.levelChange.skippedReason ? `（${plan.levelChange.skippedReason}）` : ""}
              </li>
            ) : null}
          </ul>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="min-h-11 rounded-lg bg-slate-900 px-3 text-sm text-white" disabled={busy} onClick={() => void confirmAdopt(false)}>
              空欄だけ採用する
            </button>
            <button type="button" className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm" disabled={busy} onClick={() => void confirmAdopt(true)}>
              確認して置き換える
            </button>
            <button type="button" className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm" onClick={() => setPlan(null)}>
              やめる
            </button>
          </div>
        </section>
      ) : null}

      {preview ? (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-sm font-semibold text-slate-800">学生に表示される内容のプレビュー</p>
          <p className="text-xs text-slate-600">AI内部判定、教員メモ、採用履歴は含めていません。</p>
          <pre className="overflow-x-auto whitespace-pre-wrap text-xs text-slate-800">{preview}</pre>
        </section>
      ) : null}
    </div>
  );
}

function summarizeForm(draft: FinalFormCategoryDraft): string {
  const modified = teacherModifiedFormKeys({ draft });
  const scores = ASSESSMENT_RUBRIC_KEYS.map((key) => `${ASSESSMENT_RUBRIC_LABELS[key]} ${draft.rubricScores[key] ?? "—"}`).join(" / ");
  return modified.length ? `${scores} ・教員修正 ${modified.length}項目` : scores;
}

function FormCategoryEditor({
  category,
  draft,
  aiView,
  busy,
  stagingId,
  onChange,
  onPlan,
  onSave,
  onComplete,
  onPreview,
  onReturn,
  planDrafts,
  relatedDraft,
  aiResult,
}: {
  category: FinalFormCategoryKey;
  draft: FinalFormCategoryDraft & { reviewId: string | null };
  aiView: CombinedAiStudentView | null;
  busy: boolean;
  stagingId: string | null;
  onChange: (next: FinalFormCategoryDraft & { reviewId: string | null }) => void;
  onPlan: (plan: AdoptionPlan) => void;
  onSave: () => void;
  onComplete: () => void;
  onPreview: () => void;
  onReturn: () => void;
  planDrafts: Record<FinalFormCategoryKey, FinalFormCategoryDraft>;
  relatedDraft: ReturnType<typeof emptyRelated>;
  aiResult: unknown;
}) {
  const modified = new Set(teacherModifiedFormKeys({ draft }));
  const section = category === "form2" ? aiView?.form2 : category === "form3" ? aiView?.form3 : aiView?.summative;
  return (
    <section className="space-y-3 rounded-xl border border-slate-300 bg-white p-3">
      <p className="text-xs font-semibold text-slate-800">教員評価（{FINAL_CATEGORY_LABELS[category]}）</p>
      {stagingId ? (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
            disabled={busy}
            onClick={() =>
              onPlan(
                planFinalCombinedAiAdoption({
                  result: aiResult,
                  scope: "category",
                  category,
                  formDrafts: planDrafts,
                  relatedDraft,
                }),
              )
            }
          >
            AI評価をすべて採用
          </button>
        </div>
      ) : null}
      {ASSESSMENT_RUBRIC_KEYS.map((key) => (
        <div key={key} className="rounded-lg border border-slate-200 p-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-800">
              {ASSESSMENT_RUBRIC_LABELS[key]}
              {modified.has(key) ? <span className="ml-2 text-xs text-amber-800">教員修正</span> : null}
            </p>
            {stagingId ? (
              <button
                type="button"
                className="min-h-11 rounded-lg border border-slate-300 px-2 text-xs"
                disabled={busy}
                onClick={() =>
                  onPlan(
                    planFinalCombinedAiAdoption({
                      result: aiResult,
                      scope: "item",
                      category,
                      keys: [key],
                      formDrafts: planDrafts,
                      relatedDraft,
                    }),
                  )
                }
              >
                この項目を採用
              </button>
            ) : null}
          </div>
          <p className="text-xs text-slate-500">
            AI：{section?.items.find((item) => item.rubricKey === key)?.scoreLabel ?? "—"}
          </p>
          <select
            className="mt-1 h-11 w-full rounded-lg border border-slate-300 bg-white px-2"
            value={draft.rubricScores[key] ?? ""}
            onChange={(event) =>
              onChange({
                ...draft,
                rubricScores: {
                  ...draft.rubricScores,
                  [key]: event.target.value ? Number(event.target.value) : null,
                },
              })
            }
          >
            <option value="">未入力</option>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <textarea
            className="mt-2 min-h-16 w-full rounded-lg border border-slate-300 p-2 text-sm"
            value={draft.itemRationales[key] ?? ""}
            onChange={(event) =>
              onChange({
                ...draft,
                itemRationales: { ...draft.itemRationales, [key]: event.target.value },
              })
            }
            placeholder="理由"
          />
        </div>
      ))}
      <CommentFields
        overall={draft.overallComment}
        strengths={draft.strengthsComment}
        next={draft.nextStepsComment}
        missing={draft.missingInformationComment}
        note={draft.privateNote}
        onChange={(patch) =>
          onChange({
            ...draft,
            overallComment: patch.overallComment ?? draft.overallComment,
            strengthsComment: patch.strengthsComment ?? draft.strengthsComment,
            nextStepsComment: patch.nextStepsComment ?? draft.nextStepsComment,
            missingInformationComment: patch.missingInformationComment ?? draft.missingInformationComment,
            privateNote: patch.privateNote ?? draft.privateNote,
          })
        }
      />
      <ActionRow
        busy={busy}
        completed={draft.status === "completed"}
        returned={Boolean(draft.returnedAt) && !draft.returnRevokedAt}
        onSave={onSave}
        onComplete={onComplete}
        onPreview={onPreview}
        onReturn={onReturn}
      />
    </section>
  );
}

function CommentFields({
  overall,
  strengths,
  next,
  missing,
  note,
  onChange,
}: {
  overall: string;
  strengths: string;
  next: string;
  missing: string;
  note: string;
  onChange: (patch: {
    overallComment?: string;
    strengthsComment?: string;
    nextStepsComment?: string;
    missingInformationComment?: string;
    privateNote?: string;
    overall?: string;
    strengths?: string;
    next?: string;
    missing?: string;
    note?: string;
  }) => void;
}) {
  return (
    <div className="space-y-2">
      <textarea className="min-h-16 w-full rounded-lg border border-slate-300 p-2 text-sm" value={overall} placeholder="総合コメント" onChange={(e) => onChange({ overallComment: e.target.value, overall: e.target.value })} />
      <textarea className="min-h-16 w-full rounded-lg border border-slate-300 p-2 text-sm" value={strengths} placeholder="良い点" onChange={(e) => onChange({ strengthsComment: e.target.value, strengths: e.target.value })} />
      <textarea className="min-h-16 w-full rounded-lg border border-slate-300 p-2 text-sm" value={next} placeholder="次の課題" onChange={(e) => onChange({ nextStepsComment: e.target.value, next: e.target.value })} />
      <textarea className="min-h-16 w-full rounded-lg border border-slate-300 p-2 text-sm" value={missing} placeholder="不足情報" onChange={(e) => onChange({ missingInformationComment: e.target.value, missing: e.target.value })} />
      <textarea className="min-h-16 w-full rounded-lg border border-slate-300 p-2 text-sm" value={note} placeholder="教員メモ（学生には返しません）" onChange={(e) => onChange({ privateNote: e.target.value, note: e.target.value })} />
    </div>
  );
}

function ActionRow({
  busy,
  completed,
  returned,
  onSave,
  onComplete,
  onPreview,
  onReturn,
}: {
  busy: boolean;
  completed: boolean;
  returned: boolean;
  onSave: () => void;
  onComplete: () => void;
  onPreview: () => void;
  onReturn: () => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      {!completed ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="button" className="min-h-11 flex-1 rounded-lg border border-slate-300 text-sm" disabled={busy} onClick={onSave}>下書き保存</button>
          <button type="button" className="min-h-11 flex-1 rounded-lg bg-emerald-700 text-sm text-white" disabled={busy} onClick={onComplete}>評価を確定</button>
        </div>
      ) : null}
      <button type="button" className="min-h-11 rounded-lg border border-slate-300 text-sm" disabled={busy} onClick={onPreview}>
        学生への返却内容をプレビュー
      </button>
      {completed && !returned ? (
        <button type="button" className="min-h-11 rounded-lg bg-sky-700 text-sm text-white" disabled={busy} onClick={onReturn}>
          学生へ返却
        </button>
      ) : null}
    </div>
  );
}
