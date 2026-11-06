"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { adoptRelatedDiagramAiCandidateAction } from "@/app/v2/actions/relatedDiagramAiAdopt";
import { getRelatedDiagramAiCandidateAction } from "@/app/v2/actions/relatedDiagramAiCandidate";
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
    <section className="mt-6 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
      <h3 className="text-sm font-semibold text-slate-900">関連図AI評価候補</h3>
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
            ・取込 {candidate.importedAt.slice(0, 16).replace("T", " ")}
            ・診断合計（再計算）{candidate.diagnosticTotal} / 20
          </p>
          {candidate.inventedPatientFactsDeclared === false ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-2 py-1 text-xs text-amber-950">
              invented_patient_facts: false は自己申告です。内容の正しさは未検証です。
            </p>
          ) : null}
          <div className="space-y-2">
            {comparisons.map((row) => {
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
          <button
            type="button"
            disabled={!canAdopt || selected.size === 0}
            className="min-h-11 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white disabled:opacity-50"
            onClick={() => void onAdopt()}
          >
            {busy ? "反映中…" : "選択した項目を下書きへ反映"}
          </button>
        </div>
      ) : null}
    </section>
  );
}
