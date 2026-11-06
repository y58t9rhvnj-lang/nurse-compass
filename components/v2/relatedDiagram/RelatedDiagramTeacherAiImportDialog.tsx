"use client";

import { useState, useTransition } from "react";
import {
  importRelatedDiagramAiResultAction,
  previewRelatedDiagramAiImportAction,
} from "@/app/v2/actions/relatedDiagramAiImport";
import type { RelatedDiagramAiChannel } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVerification";

export default function RelatedDiagramTeacherAiImportDialog({
  channel,
  buttonLabel = "AI評価結果を取込",
  className,
}: {
  channel: RelatedDiagramAiChannel;
  buttonLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [jsonText, setJsonText] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    validationStatus: string;
    reviewStatus: string;
    evaluationRequestId: string | null;
    requestFound: boolean;
    requestExpired: boolean;
    isVerificationAccount: boolean | null;
    errors: Array<{ code: string; message: string }>;
    warnings: Array<{ code: string; message: string }>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [resultMsg, setResultMsg] = useState<string | null>(null);
  const [confirmChecked, setConfirmChecked] = useState(false);
  const [pending, startTransition] = useTransition();

  const reset = () => {
    setFileName(null);
    setJsonText(null);
    setPreview(null);
    setError(null);
    setResultMsg(null);
    setConfirmChecked(false);
  };

  const onFile = (file: File | null) => {
    setError(null);
    setPreview(null);
    setResultMsg(null);
    setConfirmChecked(false);
    if (!file) {
      setFileName(null);
      setJsonText(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith(".json")) {
      setError("初期版は .json ファイル1件のみです。");
      setFileName(null);
      setJsonText(null);
      return;
    }
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? "");
      setJsonText(text);
      startTransition(async () => {
        const res = await previewRelatedDiagramAiImportAction({
          fileName: file.name,
          jsonText: text,
          channel,
        });
        if (!res.ok) {
          setError(res.message);
          return;
        }
        setPreview(res.preview);
      });
    };
    reader.onerror = () => setError("ファイルを読み取れませんでした。");
    reader.readAsText(file, "utf-8");
  };

  const onImport = () => {
    if (!jsonText || !fileName || !preview || !confirmChecked) return;
    if (preview.validationStatus === "invalid") return;
    setError(null);
    startTransition(async () => {
      const res = await importRelatedDiagramAiResultAction({
        fileName,
        jsonText,
        channel,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setResultMsg(
        `取込完了: staging=${res.stagingId}（教員評価は更新していません）` +
          (res.supersededCount > 0
            ? ` / 旧候補 ${res.supersededCount} 件を superseded`
            : ""),
      );
    });
  };

  return (
    <>
      <button
        type="button"
        className={
          className ??
          "flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800"
        }
        onClick={() => {
          reset();
          setOpen(true);
        }}
      >
        {buttonLabel}
      </button>
      {open ? (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/50 p-4 sm:items-center">
          <div
            role="dialog"
            aria-modal="true"
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-4 shadow-xl sm:p-5"
          >
            <h2 className="text-base font-semibold text-slate-900">
              関連図AI評価結果の取込
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              1ファイル = 1 result（JSON）。staging にだけ保存します。教員評価へは自動反映しません。
            </p>
            {channel === "verification" ? (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                検証用経路です。通常取込への迂回はサーバー側で拒否します。
              </p>
            ) : (
              <p className="mt-2 text-xs text-slate-500">
                通常経路です。検証用アカウントの結果は取り込めません。
              </p>
            )}
            <div className="mt-4 space-y-3">
              <label className="block text-sm font-medium text-slate-800">
                JSON ファイル
                <input
                  type="file"
                  accept="application/json,.json"
                  className="mt-1 block w-full text-sm"
                  onChange={(e) => onFile(e.target.files?.[0] ?? null)}
                />
              </label>
              {preview ? (
                <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
                  <p>
                    検証結果: {preview.validationStatus} / 取込後状態:{" "}
                    {preview.reviewStatus}
                  </p>
                  <p className="break-all text-xs text-slate-600">
                    evaluation_request_id:{" "}
                    {preview.evaluationRequestId ?? "（なし）"}
                  </p>
                  <p className="text-xs text-slate-600">
                    request:{" "}
                    {preview.requestFound
                      ? preview.requestExpired
                        ? "見つかりました（期限切れ）"
                        : "見つかりました"
                      : "見つかりません"}
                    {preview.isVerificationAccount
                      ? " / 検証用"
                      : preview.isVerificationAccount === false
                        ? " / 通常"
                        : ""}
                  </p>
                  {preview.errors.length > 0 ? (
                    <ul className="list-disc pl-5 text-rose-900">
                      {preview.errors.map((e) => (
                        <li key={`${e.code}-${e.message}`}>
                          [{e.code}] {e.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {preview.warnings.length > 0 ? (
                    <ul className="list-disc pl-5 text-amber-950">
                      {preview.warnings.map((w) => (
                        <li key={`${w.code}-${w.message}`}>
                          [{w.code}] {w.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
              {preview && preview.validationStatus !== "invalid" ? (
                <label className="flex items-start gap-2 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={confirmChecked}
                    onChange={(e) => setConfirmChecked(e.target.checked)}
                  />
                  <span>
                    内容を確認し、staging へ取り込みます（related_diagram_reviews
                    へは反映しません）。
                  </span>
                </label>
              ) : null}
              {error ? (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
                  {error}
                </p>
              ) : null}
              {resultMsg ? (
                <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-950">
                  {resultMsg}
                </p>
              ) : null}
            </div>
            <div className="mt-5 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="min-h-11 rounded-lg border border-slate-300 px-4 text-sm font-medium text-slate-800"
                onClick={() => {
                  setOpen(false);
                  reset();
                }}
                disabled={pending}
              >
                閉じる
              </button>
              <button
                type="button"
                className="min-h-11 rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50"
                disabled={
                  pending ||
                  !preview ||
                  !confirmChecked ||
                  !jsonText ||
                  !!resultMsg ||
                  preview.validationStatus === "invalid"
                }
                onClick={onImport}
              >
                {pending ? "処理中…" : "取り込む"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
