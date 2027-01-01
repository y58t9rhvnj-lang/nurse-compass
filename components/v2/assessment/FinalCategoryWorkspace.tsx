"use client";

import { adoptionFeedback, fieldKeys, fields, props, type Comments } from "@/lib/v2/assessment/adoptionFeedback";
import { useRef, useCallback, useEffect, useMemo, useState } from "react";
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
  type RelatedDiagramDiagnosticKey,
  type RelatedDiagramRubricScores,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import {
  parseRdItemRationales,
  validateFinalRelatedDiagramRdAiResult,
  type FinalRdItemAiNormalized,
} from "@/lib/v2/assessment/finalRelatedDiagramRdAi";
import { RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS } from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import type { FinalReviewTabKey } from "@/components/v2/assessment/FinalCombinedAiStudentPane";
import { FinalCategoryReturnView } from "@/components/v2/assessment/FinalCategoryReturnView";
import type { StudentVisibleFormCategory, StudentVisibleRelatedDiagram } from "@/lib/v2/assessment/finalCategoryReview";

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
  runtime?: {
    getBundle: typeof getFinalCategoryReviewBundleAction;
    adopt: typeof adoptFinalCombinedAiAction;
    cancel: typeof cancelFinalCombinedAiAdoptionAction;
    saveForm: typeof saveFinalCategoryReviewAction;
    saveRelated: typeof saveFinalRelatedDiagramCategoryAction;
    preview: typeof previewFinalCategoryReturnAction;
    returnReview: typeof returnFinalCategoryReviewAction;
  };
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
  adoptedComments: Comments;
  itemRationales: Record<RelatedDiagramDiagnosticKey, string>;
  studentItemRationales: Record<RelatedDiagramDiagnosticKey, string>;
  adoptedRdSnapshot: {
    rubricScores: RelatedDiagramRubricScores;
    itemRationales: Record<RelatedDiagramDiagnosticKey, string>;
    studentItemRationales: Record<RelatedDiagramDiagnosticKey, string>;
  } | null;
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
    adoptedLevel: null, adoptedComments: {},
    itemRationales: parseRdItemRationales({}),
    studentItemRationales: parseRdItemRationales({}),
    adoptedRdSnapshot: null,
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
  runtime,
}: Props) {
  const getBundle = runtime?.getBundle ?? getFinalCategoryReviewBundleAction;
  const adoptAi = runtime?.adopt ?? adoptFinalCombinedAiAction;
  const cancelAi = runtime?.cancel ?? cancelFinalCombinedAiAdoptionAction;
  const saveFormReview = runtime?.saveForm ?? saveFinalCategoryReviewAction;
  const saveRelatedReview = runtime?.saveRelated ?? saveFinalRelatedDiagramCategoryAction;
  const previewReturn = runtime?.preview ?? previewFinalCategoryReturnAction;
  const returnReview = runtime?.returnReview ?? returnFinalCategoryReviewAction;
  const [forms, setForms] = useState<Record<FinalFormCategoryKey, FinalFormCategoryDraft & { reviewId: string | null }>>({
    form2: { ...emptyFormCategoryDraft(), reviewId: null },
    form3: { ...emptyFormCategoryDraft(), reviewId: null },
    summative: { ...emptyFormCategoryDraft(), reviewId: null },
  });
  const [related, setRelated] = useState(emptyRelated);
  const [rdAi, setRdAi] = useState<FinalRdItemAiNormalized | null>(null);
  const [captureId, setCaptureId] = useState<string | null>(null);
  const [adoptionId, setAdoptionId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [plan, setPlan] = useState<AdoptionPlan | null>(null);
  const [preview, setPreview] = useState<StudentVisibleFormCategory | StudentVisibleRelatedDiagram | null>(null);
  const [busy, setBusy] = useState(false);

  const feedback = useMemo(() => adoptionFeedback(aiResult), [aiResult]);
  const dialog = useRef<HTMLDialogElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [replace, setReplace] = useState(false);
  const [commentsOnly, setCommentsOnly] = useState(false);
  const [rdOnly, setRdOnly] = useState(false);
  const [relatedWhole, setRelatedWhole] = useState(false);
  const [dirty, setDirty] = useState<FinalCategoryKey | null>(null);
  const [ready,setReady] = useState(false);
  const [focusField,setFocusField] = useState("");
  useEffect(() => {
    setPlan(null); setMessage(null); setPreview(null);
  }, [tab, stagingId, submissionId, materialId]);
  useEffect(() => {
    if (plan) dialog.current?.showModal();
  }, [plan]);
  useEffect(() => {
    if (!focusField || busy) return;
    const field = root.current?.querySelector<HTMLElement>('[data-field="'+focusField+'"]')
      ?? root.current?.querySelector<HTMLElement>('[data-adopted="true"]') ?? root.current;
    field?.scrollIntoView({ block: "center" });
    setFocusField("");
  }, [focusField,busy]);

  const reload = useCallback(async () => {
    const res = await getBundle({
      milestoneId,
      studentId,
      submissionId,
      materialId,
    });
    if (!res.ok) {
      setMessage(res.message);
      return;
    }
    setReady(true);
    setDirty(null);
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
              studentItemRationales: row.studentItemRationales,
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
        adoptedLevel: res.related.adoptedLevel, adoptedComments: res.related.adoptedComments,
        itemRationales: parseRdItemRationales(res.related.itemRationales),
        studentItemRationales: parseRdItemRationales(res.related.studentItemRationales),
        adoptedRdSnapshot: res.related.adoptedRdSnapshot
          ? {
              rubricScores: res.related.adoptedRdSnapshot.rubricScores,
              itemRationales: parseRdItemRationales(res.related.adoptedRdSnapshot.itemRationales),
              studentItemRationales: parseRdItemRationales(res.related.adoptedRdSnapshot.studentItemRationales),
            }
          : null,
        reviewId: res.related.id,
      });
    } else {
      setRelated(emptyRelated());
    }
    if (res.rdAi) {
      const rdParsed = validateFinalRelatedDiagramRdAiResult({
        source: res.rdAi,
        diagramSaved: (res.rdAi as { status?: string }).status === "saved",
        existingLevel: res.related?.scores.overall_level ?? null,
      });
      setRdAi(rdParsed.normalized);
    } else {
      setRdAi(null);
    }
  }, [milestoneId, studentId, submissionId, materialId, getBundle]);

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

  function showPlan(next: AdoptionPlan, only = false, flags?: { rdOnly?: boolean; relatedWhole?: boolean }) {
    if (!ready || busy) return;
    if (dirty) {
      window.alert(FINAL_CATEGORY_LABELS[dirty]+"の変更を先に下書き保存してください。");
      return;
    }
    setReplace(false);
    setCommentsOnly(only);
    setRdOnly(flags?.rdOnly === true);
    setRelatedWhole(flags?.relatedWhole === true);
    setPlan(next);
    setMessage(null);
    setPreview(null);
  }

  const changes: {name:string; before:string; after:string; target:string}[] = [];
  const missing: string[] = [];
  if (plan && currentCategory) {
    const categories = new Set<FinalCategoryKey>();
    const add = (category: FinalCategoryKey, target: string, name:string, before:string, after:string, protectedField=false) => {
      if (!after || before === after || (!replace && (before || protectedField))) return;
      changes.push({name: FINAL_CATEGORY_LABELS[category]+"　"+name, before, after, target});
    };
    for (const row of plan.formChanges) {
      const draft = forms[row.category];
      if (draft.status !== "draft" || draft.returnedAt && !draft.returnRevokedAt) continue;
      categories.add(row.category);
      const section = aiView?.[row.category];
      const label = section?.items.find(i => i.rubricKey === row.key)?.scoreLabel;
      if (section?.status !== "saved" || !label || !/^[1-5]$/.test(label)) continue;
      const old = row.beforeScore;
      const reason = feedback.reasons[row.category]?.[row.key] ?? "";
      const studentReason = feedback.studentReasons[row.category]?.[row.key] ?? "";
      const currentStudent = (draft.studentItemRationales[row.key] ?? "").trim();
      if (replace || (old == null && !row.beforeRationale && draft.adoptedSnapshot?.rubricScores[row.key] == null)) {
        const before = [old,row.beforeRationale].filter(Boolean).join("　");
        add(row.category,row.key,row.label,before,[label,reason].filter(Boolean).join("　"));
      }
      if (studentReason) {
        add(row.category,row.key+"-student",row.label+"の学生向け評価理由",currentStudent,studentReason);
      }
    }
    if (plan.levelChange && related.status === "draft" && (!related.returnedAt || related.returnRevokedAt)
        && aiView?.relatedDiagram.status === "saved" && /^[1-5]$/.test(aiView.relatedDiagram.levelLabel)) {
      categories.add("related_diagram");
      if (!commentsOnly) add("related_diagram","level","総合到達Level",String(related.scores.overall_level ?? ""),
        aiView.relatedDiagram.levelLabel, related.adoptedLevel != null);
    }
    if (related.status === "draft" && (!related.returnedAt || related.returnRevokedAt)) {
      for (const row of plan.rdChanges) {
        if (row.skippedReason || row.afterScore == null) continue;
        categories.add("related_diagram");
        const item = rdAi?.items.find((entry) => entry.rubricKey === row.key);
        const currentStudent = (related.studentItemRationales[row.key] ?? "").trim();
        if (replace || (row.beforeScore == null && !row.beforeRationale && related.adoptedRdSnapshot?.rubricScores[row.key] == null)) {
          add("related_diagram", row.key, row.label, [row.beforeScore, row.beforeRationale].filter(Boolean).join("　"), [row.afterScore, row.afterRationale].filter(Boolean).join("　"));
        }
        if (item?.studentReason) {
          add("related_diagram", row.key + "-student", row.label + "の学生向け評価理由", currentStudent, item.studentReason);
        }
      }
    }
    if (plan.scope !== "item" && !rdOnly) for (const cat of categories) {
      const draft = cat === "related_diagram" ? related : forms[cat];
      const adopted = cat === "related_diagram" ? related.adoptedComments : forms[cat].adoptedSnapshot?.comments;
      for (const k of fieldKeys) {
        const text = feedback[cat][k];
        if (text) add(cat,k,fields[k],draft[props[k]],text,adopted?.[k] !== undefined);
        else if (!draft[props[k]]) missing.push(FINAL_CATEGORY_LABELS[cat]+"・"+fields[k]);
      }
    }
  }

  async function confirmAdopt() {
    if (!stagingId || !plan || !changes.length || busy || dirty) return;
    setBusy(true);
    try {
      const res = await adoptAi({
        stagingId, scope: plan.scope, commentsOnly, rdOnly, relatedWhole,
        category: plan.scope === "student" ? null : currentCategory,
        keys: plan.formChanges.map(row => row.key),
        rdKeys: plan.rdChanges.map(row => row.key),
        mode: replace ? "replace" : "fill_empty", confirmReplace: replace,
      });
      setPlan(null);
      if (!res.ok) { setMessage(res.message); return; }
      setMessage("教員の下書きに保存しました。確定・返却はしていません。");
      setReady(false);
      await reload();
      setFocusField(plan.scope === "student" ? changes.find(c=>c.name.startsWith(FINAL_CATEGORY_LABELS.summative))?.target ?? "comparison" : changes[0].target);
    } catch {
      setPlan(null);
      setMessage("保存結果を確認できません。再読込して下書きを確認してください。");
    } finally { setBusy(false); }
  }

  async function saveForm(category: FinalFormCategoryKey, complete: boolean) {
    const draft = forms[category];
    setBusy(true);
    const res = await saveFormReview({
      milestoneId,
      studentId,
      category,
      submissionId,
      materialId,
      rubricScores: draft.rubricScores,
      itemRationales: draft.itemRationales,
      studentItemRationales: draft.studentItemRationales,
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
    const res = await saveRelatedReview({
      captureId,
      materialId: captureId ? null : materialId,
      scores: related.scores,
      itemRationales: related.itemRationales,
      studentItemRationales: related.studentItemRationales,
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
        ? await previewReturn({
            category,
            relatedScores: related.scores,
            studentItemRationales: related.studentItemRationales,
            overallComment: related.overallComment,
            strengthsComment: related.strengthsComment,
            nextStepsComment: related.nextStepsComment,
            missingInformationComment: related.missingInformationComment,
          })
        : await previewReturn({
            category,
            rubricScores: forms[category].rubricScores,
            studentItemRationales: forms[category].studentItemRationales,
            overallComment: forms[category].overallComment,
            strengthsComment: forms[category].strengthsComment,
            nextStepsComment: forms[category].nextStepsComment,
            missingInformationComment: forms[category].missingInformationComment,
          });
    if (!res.ok) {
      setMessage(res.message);
      return;
    }
    setPreview(res.preview);
  }

  async function returnCategory(category: FinalCategoryKey) {
    const reviewId = category === "related_diagram" ? related.reviewId : forms[category].reviewId;
    if (!reviewId) return;
    setBusy(true);
    const res = await returnReview({ reviewId, category });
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
    <div ref={root} className="space-y-3" data-final-category-workspace="true">
      {dirty && <p className="rounded bg-amber-50 p-2 text-sm">{FINAL_CATEGORY_LABELS[dirty]}に未保存の変更があります。採用・取消の前に下書き保存してください。</p>}
      <fieldset disabled={!ready || busy || (!!dirty && dirty !== currentCategory)} className="min-w-0 space-y-3"
        onChangeCapture={(event) => {
          if (currentCategory && !(event.target as HTMLElement).closest("dialog")) {
            setDirty(currentCategory); setPreview(null);
          }
        }}>
      {message ? <p className="text-sm text-slate-700">{message}</p> : null}

      {tab === "overview" ? (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
          <p className="text-sm font-semibold text-slate-800">AI評価と教員評価の比較</p>
          <div data-field="comparison" className="overflow-x-auto">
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
                    rdAi,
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
            AI定性4軸は参考表示です。RD-1〜4へは換算しません。追加のRD評価候補がある場合は、項目ごとに採用できます。
          </p>
          {aiView?.relatedDiagram.findings.map((finding) => (
            <p key={finding.key} className="text-xs text-slate-600">
              {finding.label}：{finding.statusLabel}（参考）
            </p>
          ))}
          {rdAi?.teacherCheckItems.length ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs text-amber-950">
              {rdAi.teacherCheckItems.map((note) => <p key={note}>{note}</p>)}
            </div>
          ) : null}
          <div className="space-y-3">
            {RELATED_DIAGRAM_DIAGNOSTIC_KEYS.map((key) => {
              const item = rdAi?.items.find((row) => row.rubricKey === key);
              const adopted = related.adoptedRdSnapshot?.rubricScores[key] != null
                && related.adoptedRdSnapshot.rubricScores[key] === related.scores[key];
              return (
                <div key={key} data-field={key} data-adopted={adopted} className={"space-y-2 rounded-lg border border-slate-200 p-3 " + (adopted ? "bg-emerald-50" : "")}>
                  <p className="text-sm font-medium text-slate-800">
                    {RELATED_DIAGRAM_RUBRIC_LABELS[key]}
                    {adopted ? " ・AI採用済み" : ""}
                    {related.adoptedRdSnapshot?.rubricScores[key] != null && related.scores[key] !== related.adoptedRdSnapshot.rubricScores[key] ? " ・教員修正" : ""}
                  </p>
                  <p className="text-xs text-slate-600">AI評価点数：{item?.score ?? "—"}</p>
                  <p className="text-xs text-slate-600">AI判定理由：{item?.rationale || "未生成"}</p>
                  {item ? (
                    <details className="text-xs text-slate-600">
                      <summary className="cursor-pointer">根拠</summary>
                      <p className="mt-1 whitespace-pre-wrap">{item.evidence || "根拠なし"}</p>
                      <p>カード：{item.cardIds.join("、") || "なし"}</p>
                      <p>関連線：{item.connectionIds.join("、") || "なし"}</p>
                      <p>様式3参照：{item.form3Refs.join("、") || "なし"}</p>
                    </details>
                  ) : null}
                  {item?.teacherCheckItems.length ? (
                    <p className="text-xs text-amber-900">教員確認事項：{item.teacherCheckItems.join(" / ")}</p>
                  ) : null}
                  <label className="block text-sm text-slate-700">
                    教員評価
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
                        <option key={n} value={n}>{n}{n === 3 ? "（基本到達）" : ""}</option>
                      ))}
                    </select>
                  </label>
                  {typeof related.scores[key] === "number" ? (
                    <p className="text-xs text-slate-500">{RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS[key][related.scores[key] as 1|2|3|4|5]}</p>
                  ) : null}
                  <label className="block text-sm text-slate-700">
                    学生向け評価理由
                    {!related.studentItemRationales[key] ? <span className="ml-2 text-xs text-amber-800">未生成</span> : null}
                    <textarea
                      className="mt-1 min-h-20 w-full rounded-lg border border-slate-300 p-2 text-sm"
                      value={related.studentItemRationales[key] ?? ""}
                      onChange={(event) => setRelated((prev) => ({
                        ...prev,
                        studentItemRationales: { ...prev.studentItemRationales, [key]: event.target.value },
                      }))}
                    />
                  </label>
                  {stagingId ? (
                    <button
                      type="button"
                      className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
                      disabled={busy}
                      onClick={() =>
                        showPlan(
                          planFinalCombinedAiAdoption({
                            result: aiResult,
                            rdAi,
                            scope: "item",
                            category: "related_diagram",
                            keys: [key],
                            formDrafts: draftsForPlan,
                            relatedDraft: related,
                          }),
                        )
                      }
                    >
                      この項目を採用
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label data-field="level" data-adopted={related.adoptedLevel != null} className={"text-sm text-slate-700 "+(related.adoptedLevel != null && related.adoptedLevel === related.scores.overall_level ? "bg-emerald-50" : "")}>
              {RELATED_DIAGRAM_OVERALL_LEVEL_LABEL}
              {related.adoptedLevel != null && related.adoptedLevel === related.scores.overall_level && " ・AI採用済み"}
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
                    rdAi,
                    scope: "category",
                    category: "related_diagram",
                    rdOnly: true,
                    formDrafts: draftsForPlan,
                    relatedDraft: related,
                  }),
                  false,
                  { rdOnly: true },
                )
              }
            >
              RD-1〜4だけを一括採用
            </button>
          ) : null}
          {stagingId ? (
            <button
              type="button"
              className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
              disabled={busy}
              onClick={() =>
                showPlan(
                  planFinalCombinedAiAdoption({
                    result: aiResult,
                    rdAi,
                    scope: "category",
                    category: "related_diagram",
                    relatedWhole: true,
                    formDrafts: draftsForPlan,
                    relatedDraft: related,
                  }),
                  false,
                  { relatedWhole: true },
                )
              }
            >
              関連図全体を一括採用
            </button>
          ) : null}
          {stagingId ? (
            <button
              type="button"
              className="min-h-11 rounded-lg border border-slate-300 px-3 text-sm"
              disabled={busy}
              onClick={() =>
                showPlan(
                  planFinalCombinedAiAdoption({
                    result: aiResult,
                    rdAi,
                    scope: "category",
                    category: "related_diagram",
                    formDrafts: draftsForPlan,
                    relatedDraft: related,
                  }),
                )
              }
            >
              総合到達Levelとコメントを採用
            </button>
          ) : null}
          {stagingId && aiView?.relatedDiagram.status === "saved" && <button type="button" className="min-h-11 rounded-lg border px-3 text-sm" disabled={busy}
            onClick={()=>showPlan(planFinalCombinedAiAdoption({result:aiResult,rdAi,scope:"category",category:"related_diagram",formDrafts:draftsForPlan,relatedDraft:related}),true)}>
            コメントだけ採用
          </button>}
          <CommentFields
            adopted={related.adoptedComments}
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

      </fieldset>
      {adoptionId ? (
        <button
          type="button"
          className="min-h-11 rounded-lg border border-amber-300 px-3 text-sm text-amber-950"
          disabled={busy || !!dirty || !ready}
          onClick={() => {
            setPreview(null);
            void (async () => {
              setBusy(true);
              const res = await cancelAi(adoptionId);
              setBusy(false);
              setMessage(res.ok ? "直前の採用を取り消しました。" : res.message);
              if (res.ok) await reload();
            })();
          }}
        >
          採用取消
        </button>
      ) : null}

      {plan && (
        <dialog ref={dialog} aria-labelledby="adoption-title" onCancel={e=>{e.preventDefault();if (!busy) setPlan(null);}}
          className="fixed inset-0 m-auto max-h-[85dvh] w-[min(92vw,38rem)] overflow-y-auto rounded-xl bg-white p-4 shadow-xl backdrop:bg-slate-900/50">
          <h2 id="adoption-title" className="font-bold">採用前後の確認</h2>
          <p className="text-sm">教員の下書きだけを更新します。確定・返却は行いません。</p>
          <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={replace} disabled={busy}
            onChange={e=>setReplace(e.target.checked)}/>入力済みの欄も置き換える</label>
          {changes.map(row=><div key={row.name} className="border-t py-2 text-sm">
            <strong>{row.name}</strong>
            <p className="text-slate-600">現在　{row.before || "未入力"}</p>
            <p className="bg-emerald-50 p-1">採用後　{row.after}</p>
          </div>)}
          {!changes.length && <p>変更対象がありません。</p>}
          {!!missing.length && <p className="text-sm text-amber-900">未生成　{missing.join("、")}</p>}
          <div className="sticky bottom-0 flex flex-wrap gap-2 bg-white py-2">
            <button type="button" disabled={busy || !changes.length} className="min-h-11 rounded-lg bg-slate-900 px-4 text-white disabled:opacity-40"
              onClick={()=>void confirmAdopt()}>{replace ? "確認して置き換える" : "空欄だけ採用する"}</button>
            <button type="button" disabled={busy} className="min-h-11 rounded-lg border px-4" onClick={()=>setPlan(null)}>キャンセル</button>
          </div>
        </dialog>
      )}

      {preview ? (
        <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
          <p className="text-sm font-semibold text-slate-800">学生に表示される内容のプレビュー</p>
          <p className="text-xs text-slate-600">AI内部判定、教員用評価理由、教員メモ、採用履歴は含めていません。</p>
          <FinalCategoryReturnView review={preview} />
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
        <div key={key} data-field={key} data-adopted={draft.adoptedSnapshot?.rubricScores[key] != null}
          className={"rounded-lg border border-slate-200 p-2 "+(draft.adoptedSnapshot?.rubricScores[key] != null && !modified.has(key) ? "bg-emerald-50" : "")}>
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-slate-800">
              {ASSESSMENT_RUBRIC_LABELS[key]}
              {draft.adoptedSnapshot?.rubricScores[key] != null && !modified.has(key) && " ・AI採用済み"}
              {draft.adoptedSnapshot?.rubricScores[key] != null && !draft.itemRationales[key] && <span className="text-amber-800"> 教員用理由は未生成</span>}
              {!draft.studentItemRationales[key] && <span className="text-amber-800"> 学生向け理由は未生成</span>}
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
          <label className="mt-2 block text-xs text-slate-600">
            教員用評価理由（AI原文）
            <textarea
              className="mt-1 min-h-16 w-full rounded-lg border border-slate-300 p-2 text-sm"
              value={draft.itemRationales[key] ?? ""}
              onChange={(event) =>
                onChange({
                  ...draft,
                  itemRationales: { ...draft.itemRationales, [key]: event.target.value },
                })
              }
              placeholder="教員用評価理由"
            />
          </label>
          <label className="mt-2 block text-xs text-slate-600">
            学生向け評価理由
            <textarea
              className="mt-1 min-h-16 w-full rounded-lg border border-slate-300 p-2 text-sm"
              value={draft.studentItemRationales[key] ?? ""}
              onChange={(event) =>
                onChange({
                  ...draft,
                  studentItemRationales: { ...draft.studentItemRationales, [key]: event.target.value },
                })
              }
              placeholder="学生向け評価理由"
            />
          </label>
        </div>
      ))}
      <CommentFields
        adopted={draft.adoptedSnapshot?.comments}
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
  adopted,
  overall,
  strengths,
  next,
  missing,
  note,
  onChange,
}: {
  adopted?: Comments;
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
      {fieldKeys.map(k=>{
        const value = {overall_comment:overall,strengths_comment:strengths,next_steps_comment:next,missing_information_comment:missing}[k];
        const saved = adopted?.[k];
        const same = saved !== undefined && value === saved;
        return <label key={k} data-field={k} data-adopted={same} className="block text-sm">
          {fields[k]}　{same ? "AI採用済み" : saved !== undefined ? "教員修正" : ""}
          {!value.trim() ? <span className="ml-2 text-xs text-amber-800">未生成</span> : null}
          <textarea className={"mt-1 min-h-24 w-full rounded-lg border border-slate-300 p-2 text-sm "+(same?"bg-emerald-50":"bg-white")}
            value={value} placeholder={fields[k]} onChange={e=>onChange({[props[k]]:e.target.value})}/>
        </label>;
      })}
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
