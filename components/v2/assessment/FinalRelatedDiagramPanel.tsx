"use client";

import { useCallback, useEffect, useState } from "react";
import {
  captureFinalRelatedDiagramAction,
  exportFinalRelatedDiagramAiPackageAction,
  getFinalRelatedDiagramForSubmissionAction,
  importFinalRelatedDiagramAiAction,
  saveFinalRelatedDiagramReviewAction,
} from "@/app/v2/actions/finalRelatedDiagramCapture";
import RelatedDiagramSubmissionViewer from "@/components/v2/relatedDiagram/RelatedDiagramSubmissionViewer";
import { finalRelatedDiagramEvidenceEmphasis } from "@/lib/v2/assessment/finalRelatedDiagramCapture";
import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_OVERALL_LEVEL_LABEL,
  RELATED_DIAGRAM_RUBRIC_LABELS,
  type RelatedDiagramRubricScores,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";

type Loaded = Awaited<ReturnType<typeof getFinalRelatedDiagramForSubmissionAction>>;

export default function FinalRelatedDiagramPanel({
  submissionId,
  pane = "full",
}: {
  submissionId: string;
  pane?: "full" | "submission" | "review";
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scores, setScores] = useState<RelatedDiagramRubricScores>({});
  const [comments, setComments] = useState({
    overall: "",
    strengths: "",
    next: "",
    missing: "",
    note: "",
  });
  const [aiText, setAiText] = useState("");

  const reload = useCallback(async () => {
    const next = await getFinalRelatedDiagramForSubmissionAction(submissionId);
    setLoaded(next);
    if (next.ok && next.captured && next.review) {
      setScores((next.review.rubric_scores as RelatedDiagramRubricScores) ?? {});
      setComments({
        overall: next.review.overall_comment ?? "",
        strengths: next.review.strengths_comment ?? "",
        next: next.review.next_steps_comment ?? "",
        missing: next.review.missing_information_comment ?? "",
        note: next.review.private_note ?? "",
      });
    }
  }, [submissionId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function capture() {
    setBusy(true);
    setMessage(null);
    const result = await captureFinalRelatedDiagramAction(submissionId);
    setMessage(result.ok ? "評価用の関連図を固定しました。" : result.message);
    setBusy(false);
    await reload();
  }

  async function save(complete: boolean) {
    if (!loaded?.ok || !loaded.captured) return;
    setBusy(true);
    const result = await saveFinalRelatedDiagramReviewAction({
      captureId: loaded.captureId,
      scores,
      overallComment: comments.overall,
      strengthsComment: comments.strengths,
      nextStepsComment: comments.next,
      missingInformationComment: comments.missing,
      privateNote: comments.note,
      complete,
    });
    setMessage(result.ok ? (complete ? "関連図評価を確定しました。" : "下書きを保存しました。") : result.message);
    setBusy(false);
  }

  async function downloadAi() {
    if (!loaded?.ok || !loaded.captured) return;
    setBusy(true);
    const result = await exportFinalRelatedDiagramAiPackageAction(loaded.captureId);
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    const url = URL.createObjectURL(
      new Blob([result.body], { type: "application/json" }),
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = result.filename;
    anchor.click();
    URL.revokeObjectURL(url);
    setMessage("固定した関連図の評価資料を書き出しました。点数へは変換しません。");
  }

  async function importAi() {
    if (!loaded?.ok || !loaded.captured) return;
    setBusy(true);
    const result = await importFinalRelatedDiagramAiAction({
      captureId: loaded.captureId,
      source: aiText,
    });
    setMessage(result.ok ? "AI評価を保管しました。点数へは変換していません。" : result.message);
    setBusy(false);
    if (result.ok) await reload();
  }

  if (!loaded) return <p className="text-sm text-slate-500">関連図を確認しています。</p>;
  if (!loaded.ok) return <p className="text-sm text-rose-800">{loaded.message}</p>;

  const ai = loaded.captured ? loaded.ai?.normalized_result_json : null;
  const emphasis = finalRelatedDiagramEvidenceEmphasis(ai);
  const findings = Array.isArray(
    (ai as { dimensionFindings?: unknown[] } | null)?.dimensionFindings,
  )
    ? ((ai as { dimensionFindings: Array<{ key?: string; status?: string }> }).dimensionFindings)
    : [];

  const showSubmission = pane !== "review";
  const showReview = pane !== "submission";

  return (
    <div className="space-y-4">
      {showSubmission ? (
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
          <p>{loaded.captured ? loaded.stateLabel : loaded.stateLabel}</p>
          <p className="mt-1">{loaded.fidelityLabel}</p>
          <p className="mt-1">
            提出後更新：{loaded.savedAfterSubmission ? "あり" : "なし"}
            {" · "}
            期限後更新：{loaded.savedAfterDeadline ? "あり" : "なし"}
          </p>
          {loaded.fidelity ? (
            <p className="mt-1">
              これは提出時点の図ではありません。最新保存版です。減点は自動では行いません。
            </p>
          ) : null}
          {loaded.cycleMatch === "unspecified" ? (
            <p className="mt-1 text-slate-500">
              関連図の提出期間は未設定です。組織・年度・事例で一意に結んでいます。
            </p>
          ) : null}
          {!loaded.captured ? (
            <p className="mt-1 text-slate-500">
              未保存や紐付け不能だけで0点にはしません。
            </p>
          ) : null}
        </div>
      ) : null}
      {message ? (
        <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">{message}</p>
      ) : null}
      {showSubmission && !loaded.captured && loaded.link === "ready" ? (
        <button
          type="button"
          className="h-11 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50"
          disabled={busy}
          onClick={() => void capture()}
        >
          今の保存版を評価用に固定する
        </button>
      ) : null}
      {loaded.captured ? (
        <>
          {showSubmission ? (
            <RelatedDiagramSubmissionViewer
              diagramSnapshot={loaded.diagramSnapshot}
              knowledgeSnapshot={loaded.knowledgeSnapshot}
              caption="最新保存版です。提出時点の図ではありません（閲覧のみ。カード・線の編集と保存はできません）"
              emptyMessage="固定した最新保存版を表示できません。"
              emphasizedCardIds={new Set(emphasis.cardIds)}
              emphasizedConnectionIds={new Set(emphasis.connectionIds)}
            />
          ) : null}
          {showReview ? (
            <section
              data-teacher-evaluation-pane="related-diagram"
              className="space-y-3 rounded-xl border border-slate-300 bg-white p-3"
            >
              <div>
                <p className="text-xs font-semibold tracking-wide text-slate-800">教員の正式評価（関連図）</p>
                <p className="mt-0.5 text-xs text-slate-600">
                  AIの所見は点数へ変換しません。下書き保存と確定は教員が行います。
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {RELATED_DIAGRAM_DIAGNOSTIC_KEYS.map((key) => (
                  <label key={key} className="text-sm text-slate-700">
                    {RELATED_DIAGRAM_RUBRIC_LABELS[key]}
                    <select
                      className="mt-1 h-11 w-full rounded-lg border border-slate-300 bg-white px-2"
                      value={scores[key] ?? ""}
                      onChange={(event) =>
                        setScores((prev) => ({
                          ...prev,
                          [key]: event.target.value ? Number(event.target.value) : null,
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
                  <select
                    className="mt-1 h-11 w-full rounded-lg border border-slate-300 bg-white px-2"
                    value={scores.overall_level ?? ""}
                    onChange={(event) =>
                      setScores((prev) => ({
                        ...prev,
                        overall_level: event.target.value ? Number(event.target.value) : null,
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
              <div className="flex flex-wrap gap-2">
                <button type="button" className="h-11 rounded-lg border border-slate-300 px-4 text-sm" disabled={busy} onClick={() => void save(false)}>
                  下書き保存
                </button>
                <button type="button" className="h-11 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white" disabled={busy} onClick={() => void save(true)}>
                  関連図評価を確定
                </button>
              </div>
              {pane === "full" && findings.length > 0 ? (
                <ul className="space-y-1 text-sm text-slate-700">
                  {findings.map((row) => (
                    <li key={row.key}>{row.key}：{row.status}</li>
                  ))}
                </ul>
              ) : null}
              <details className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <summary className="cursor-pointer select-none text-sm font-medium text-slate-700">
                  旧AI評価の書き出しと取込
                </summary>
                <div className="mt-3 space-y-2">
                  <button type="button" className="h-11 rounded-lg border border-slate-300 px-4 text-sm" disabled={busy} onClick={() => void downloadAi()}>
                    固定した図のAI評価資料を書き出す
                  </button>
                  <label className="block text-sm text-slate-700">
                    定性AI評価JSON
                    <textarea
                      className="mt-1 min-h-28 w-full rounded-lg border border-slate-300 p-2 font-mono text-xs"
                      value={aiText}
                      onChange={(event) => setAiText(event.target.value)}
                    />
                  </label>
                  <button type="button" className="h-11 rounded-lg border border-slate-300 px-4 text-sm" disabled={busy || !aiText.trim()} onClick={() => void importAi()}>
                    AI評価を保管する
                  </button>
                  <p className="text-xs text-slate-500">
                    書き出した資料の結果だけを貼り付けてください。AIの所見は教員の点数へ変換しません。
                  </p>
                </div>
              </details>
            </section>
          ) : null}
        </>
      ) : showReview ? (
        <p className="text-sm text-slate-600">
          関連図が固定されていないため、教員評価は入力できません。
        </p>
      ) : null}
    </div>
  );
}
