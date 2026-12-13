"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { adoptRelatedDiagramAiCandidateAction } from "@/app/v2/actions/relatedDiagramAiAdopt";
import { getRelatedDiagramAiCandidateAction } from "@/app/v2/actions/relatedDiagramAiCandidate";
import { setRelatedDiagramAiDispositionAction } from "@/app/v2/actions/relatedDiagramAiDisposition";
import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_OVERALL_LEVEL_LABEL,
  RELATED_DIAGRAM_RUBRIC_LABELS,
  type RelatedDiagramRubricScores,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import type { RelatedDiagramAiChannel } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVerification";
import {
  RELATED_DIAGRAM_AI_ADOPT_KEYS,
  classifyRelatedDiagramAiAdopt,
  currentValueForAdoptKey,
  proposedValueForAdoptKey,
  type RelatedDiagramAiAdoptKey,
  type RelatedDiagramAiDraftView,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiAdoptionPlan";
import type { RelatedDiagramReviewRow } from "@/lib/v2/relatedDiagram/relatedDiagramReviewRepository";

const DIMENSION_LABEL: Record<string, string> = {
  form3_visualization: "様式3の図式化",
  cross_pattern_integration: "パターンを越えた統合",
  understanding_update: "患者理解の更新",
  nursing_focus: "看護問題の焦点化",
};

const DISPOSITION_LABEL: Record<string, string> = {
  adopted: "採用として記録",
  revised: "修正して評価する、と記録",
  dismissed: "見送り",
};

const KEY_LABEL: Record<RelatedDiagramAiAdoptKey, string> = {
  rd1_form3_continuity: `RD-1 ${RELATED_DIAGRAM_RUBRIC_LABELS.rd1_form3_continuity}`,
  rd2_relation_validity: `RD-2 ${RELATED_DIAGRAM_RUBRIC_LABELS.rd2_relation_validity}`,
  rd3_cross_pattern_integration: `RD-3 ${RELATED_DIAGRAM_RUBRIC_LABELS.rd3_cross_pattern_integration}`,
  rd4_nursing_problem_focus: `RD-4 ${RELATED_DIAGRAM_RUBRIC_LABELS.rd4_nursing_problem_focus}`,
  overall_level: RELATED_DIAGRAM_OVERALL_LEVEL_LABEL,
  overall_comment: "全体コメント",
  strengths_comment: "よい点",
  next_steps_comment: "次に考えること",
  missing_information_comment: "不足情報・不確実性",
};

function formatValue(v: string | number | null): string {
  if (v == null || v === "") return "（空欄）";
  return String(v);
}

export default function RelatedDiagramTeacherAiCandidatePanel({
  milestoneId,
  studentId,
  submissionId,
  reviewId,
  reviewUpdatedAt,
  channel,
  currentDraft,
  readOnly,
  onAdopted,
  onEmphasize,
}: {
  milestoneId: string;
  studentId: string;
  submissionId: string | null;
  reviewId: string | null;
  reviewUpdatedAt: string | null;
  channel: RelatedDiagramAiChannel;
  currentDraft: {
    rubricScores: RelatedDiagramRubricScores;
    overallComment: string;
    strengthsComment: string;
    nextStepsComment: string;
    missingInformationComment: string;
  };
  readOnly: boolean;
  onEmphasize?: (cardIds: string[], connectionIds: string[]) => void;
  onAdopted: (result: {
    reviewId: string;
    reviewUpdatedAt: string;
    review: RelatedDiagramReviewRow;
  }) => void;
}) {
  const [candidate, setCandidate] = useState<
    Extract<
      Awaited<ReturnType<typeof getRelatedDiagramAiCandidateAction>>,
      { ok: true }
    >["candidate"]
  >(null);
  const [actorRole, setActorRole] = useState<string>("teacher");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionOk, setActionOk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Set<RelatedDiagramAiAdoptKey>>(
    () => new Set(),
  );
  const [confirmReplace, setConfirmReplace] = useState<
    Set<RelatedDiagramAiAdoptKey>
  >(() => new Set());

  const load = useCallback(async () => {
    if (!submissionId) {
      setCandidate(null);
      return;
    }
    setLoadError(null);
    const res = await getRelatedDiagramAiCandidateAction({
      submissionId,
    });
    if (!res.ok) {
      setLoadError(res.message);
      setCandidate(null);
      return;
    }
    setActorRole(res.actorRole);
    setCandidate(res.candidate);
    setSelected(new Set());
    setConfirmReplace(new Set());
  }, [submissionId]);

  useEffect(() => {
    void load();
  }, [load]);

  const draftView: RelatedDiagramAiDraftView = useMemo(
    () => ({
      status: "draft",
      updatedAt: reviewUpdatedAt ?? "",
      returnedAt: null,
      returnRevokedAt: null,
      rubricScores: currentDraft.rubricScores,
      overallComment: currentDraft.overallComment,
      strengthsComment: currentDraft.strengthsComment,
      nextStepsComment: currentDraft.nextStepsComment,
      missingInformationComment: currentDraft.missingInformationComment,
      privateNote: "",
    }),
    [currentDraft, reviewUpdatedAt],
  );

  const comparisons = useMemo(() => {
    if (!candidate) return [];
    const result = {
      scores: candidate.scores,
      overallLevel: candidate.overallLevel,
      studentFeedbackDraft: candidate.studentFeedbackDraft,
      teacherSummary: candidate.teacherSummary,
    };
    return RELATED_DIAGRAM_AI_ADOPT_KEYS.map((key) => {
      const current = currentValueForAdoptKey(key, draftView);
      const proposed = proposedValueForAdoptKey(key, result);
      return {
        key,
        current,
        proposed,
        mode: classifyRelatedDiagramAiAdopt({ key, current, proposed }),
      };
    });
  }, [candidate, draftView]);

  const canAdopt =
    Boolean(candidate) && !readOnly && actorRole === "teacher" && !busy;
  const adoptable = comparisons.filter((row) => row.mode !== "empty_proposal");

  const recordDisposition = async (
    disposition: "adopted" | "revised" | "dismissed",
  ) => {
    if (!candidate || !submissionId) return;
    setBusy(true);
    setActionError(null);
    setActionOk(null);
    try {
      const res = await setRelatedDiagramAiDispositionAction({
        stagingId: candidate.stagingId,
        submissionId,
        disposition,
        channel,
      });
      if (!res.ok) {
        setActionError(res.message);
        return;
      }
      setActionOk(
        disposition === "dismissed"
          ? "AI評価を見送りました。教員の4軸と総合レベルは変えていません。"
          : "判断を記録しました。確定・返却はしていません。",
      );
      await load();
    } finally {
      setBusy(false);
    }
  };

  const toggle = (key: RelatedDiagramAiAdoptKey) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const onAdopt = async () => {
    if (!candidate || !submissionId) return;
    setBusy(true);
    setActionError(null);
    setActionOk(null);
    try {
      const res = await adoptRelatedDiagramAiCandidateAction({
        stagingId: candidate.stagingId,
        milestoneId,
        studentId,
        submissionId,
        reviewId,
        baseUpdatedAt: reviewUpdatedAt,
        selectedKeys: [...selected],
        confirmReplacements: [...confirmReplace],
        channel,
        clientOperationId: crypto.randomUUID(),
      });
      if (!res.ok) {
        if (res.kind === "replace_confirmation_required" && "pendingReplacements" in res) {
          const pending = (res.pendingReplacements ?? []) as Array<{
            key: RelatedDiagramAiAdoptKey;
          }>;
          setConfirmReplace(new Set(pending.map((p) => p.key)));
        }
        setActionError(res.message);
        return;
      }
      setActionOk("選択した項目を下書きへ反映しました。確定・公開はしていません。");
      await setRelatedDiagramAiDispositionAction({
        stagingId: candidate.stagingId,
        submissionId,
        disposition: "adopted",
        channel,
      });
      onAdopted({
        reviewId: res.reviewId,
        reviewUpdatedAt: res.reviewUpdatedAt,
        review: res.review,
      });
      setSelected(new Set());
      setConfirmReplace(new Set());
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (!submissionId) return null;

  return (
    <section className="mt-6 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3">
      <h3 className="text-sm font-semibold text-slate-900">AI評価（教員の最終評価とは別）</h3>
      {loadError ? (
        <p className="mt-2 text-xs text-rose-800">{loadError}</p>
      ) : null}
      {!loadError && !candidate ? (
        <p className="mt-2 text-xs text-slate-600">
          この提出のAI評価案はまだ取り込まれていません。
        </p>
      ) : null}
      {candidate ? (
        <div className="mt-3 space-y-3 text-sm">
          <p className="text-xs text-slate-600">
            {candidate.evaluationChannel === "verification" ? "検証用" : "通常"}
            ・第{candidate.submissionNumber}回
            ・取込 {candidate.importedAt.slice(0, 16).replace("T", " ")}
            {candidate.teacherDisposition
              ? `・${DISPOSITION_LABEL[candidate.teacherDisposition] ?? candidate.teacherDisposition}`
              : ""}
          </p>
          <p className="font-medium text-slate-900">
            総合到達レベル案：
            {candidate.overallLevel == null
              ? "判定しない"
              : `Level ${candidate.overallLevel}`}
            {candidate.aiReviewStatus ? ` / ${candidate.aiReviewStatus}` : ""}
            {candidate.confidence ? ` / 確信度 ${candidate.confidence}` : ""}
          </p>
          {candidate.teacherSummary ? (
            <p className="text-sm text-slate-800">{candidate.teacherSummary}</p>
          ) : null}
          {candidate.overallRationale ? (
            <p className="text-xs text-slate-600">{candidate.overallRationale}</p>
          ) : null}
          {(candidate.dimensionFindings ?? []).length > 0 ? (
            <ul className="space-y-1">
              {(candidate.dimensionFindings ?? []).map((finding) => (
                <li key={finding.key}>
                  <button
                    type="button"
                    className="min-h-11 text-left text-sm text-[#0A5FCC] underline"
                    onClick={() =>
                      onEmphasize?.(finding.cardIds, finding.connectionIds)
                    }
                  >
                    {DIMENSION_LABEL[finding.key] ?? finding.key}：{finding.status}
                  </button>
                  <span className="ml-2 text-xs text-slate-600">{finding.reason}</span>
                </li>
              ))}
            </ul>
          ) : null}
          {(candidate.reviewPoints ?? []).length > 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-2 text-xs text-amber-950">
              <p className="font-medium">教員確認ポイント</p>
              <ul className="mt-1 space-y-1">
                {(candidate.reviewPoints ?? []).map((point, index) => (
                  <li key={`${point.type}-${index}`}>
                    <button
                      type="button"
                      className="min-h-11 text-left underline"
                      onClick={() =>
                        onEmphasize?.(point.cardIds, point.connectionIds)
                      }
                    >
                      {point.importance} / {point.type}
                    </button>
                    <span className="ml-2">{point.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <p className="text-xs text-slate-600">
            4軸の1〜5点は教員が入力します。AI案から自動では入りません。
          </p>
          {candidate.inventedPatientFactsDeclared === false ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-950">
              invented_patient_facts: false は自己申告です。内容の正しさは未検証です。
            </p>
          ) : null}
          <div className="space-y-2">
            {adoptable.map((row) => {
              const replaceNeedsConfirm =
                row.mode === "replace" && selected.has(row.key);
              return (
                <label
                  key={row.key}
                  className="block rounded-lg border border-slate-200 bg-white p-2"
                >
                  <span className="flex items-start gap-2">
                    <input
                      type="checkbox"
                      className="mt-1"
                      checked={selected.has(row.key)}
                      disabled={!canAdopt}
                      onChange={() => toggle(row.key)}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="font-medium text-slate-900">
                        {KEY_LABEL[row.key]}
                      </span>
                      <span className="ml-2 text-xs text-slate-500">
                        {row.mode === "fill_empty"
                          ? "空欄へ入れる"
                          : row.mode === "replace"
                            ? "既存値の置換"
                            : row.mode === "same"
                              ? "同じ"
                              : "AI案なし"}
                      </span>
                      <div className="mt-1 grid gap-1 text-xs text-slate-700 sm:grid-cols-2">
                        <p>現在：{formatValue(row.current)}</p>
                        <p>AI案：{formatValue(row.proposed)}</p>
                      </div>
                      {RELATED_DIAGRAM_DIAGNOSTIC_KEYS.includes(
                        row.key as (typeof RELATED_DIAGRAM_DIAGNOSTIC_KEYS)[number],
                      ) ? (
                        <p className="mt-1 text-xs text-slate-600">
                          {candidate.items.find((i) => i.rubricKey === row.key)
                            ?.rationale ?? ""}
                        </p>
                      ) : null}
                      {row.key === "overall_level" ? (
                        <p className="mt-1 text-xs text-slate-600">
                          {candidate.overallRationale}
                        </p>
                      ) : null}
                      {replaceNeedsConfirm ? (
                        <label className="mt-2 flex items-start gap-2 text-xs text-amber-950">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            checked={confirmReplace.has(row.key)}
                            onChange={(e) => {
                              setConfirmReplace((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(row.key);
                                else next.delete(row.key);
                                return next;
                              });
                            }}
                          />
                          <span>
                            現在の値をAI案で置き換えます。上の比較を確認しました。
                          </span>
                        </label>
                      ) : null}
                    </span>
                  </span>
                </label>
              );
            })}
          </div>
          {candidate.teacherObservation.summary ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-950">
              教員向け観察（学生非公開・内部メモへは転記しません）：
              {candidate.teacherObservation.summary}
            </p>
          ) : null}
          {actionError ? (
            <p className="text-xs text-rose-800">{actionError}</p>
          ) : null}
          {actionOk ? (
            <p className="text-xs text-emerald-800">{actionOk}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!canAdopt || selected.size === 0}
              className="min-h-11 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white disabled:opacity-50"
              onClick={() => void onAdopt()}
            >
              {busy ? "反映中…" : "選択した項目を下書きへ反映"}
            </button>
            <button
              type="button"
              disabled={!canAdopt}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 disabled:opacity-50"
              onClick={() => void recordDisposition("revised")}
            >
              修正して評価する
            </button>
            <button
              type="button"
              disabled={!canAdopt}
              className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-800 disabled:opacity-50"
              onClick={() => void recordDisposition("dismissed")}
            >
              見送る
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
