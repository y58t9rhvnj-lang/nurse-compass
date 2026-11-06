"use client";

import { useState, useTransition } from "react";
import {
  exportRelatedDiagramAiPackageAction,
  previewRelatedDiagramAiExportAction,
} from "@/app/v2/actions/relatedDiagramAiExport";
import type { RelatedDiagramAiChannel } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVerification";

function downloadText(filename: string, contentType: string, body: string) {
  const blob = new Blob([body], { type: contentType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function RelatedDiagramTeacherAiExportDialog({
  milestoneId,
  studentId,
  submissionId,
  channel,
  buttonLabel = "この提出をAI解析用エクスポート",
  className,
  disabled = false,
}: {
  milestoneId: string;
  studentId: string;
  submissionId: string | null;
  channel: RelatedDiagramAiChannel;
  buttonLabel?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [auditWarn, setAuditWarn] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    milestoneTitle: string;
    submissionNumber: number;
    includedArtifacts: string[];
    goldStandardVersion: string | null;
    form3Missing: boolean;
    isVerificationAccount: boolean;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const openDialog = () => {
    if (disabled || !submissionId) return;
    setError(null);
    setAuditWarn(null);
    setPreview(null);
    setOpen(true);
    startTransition(async () => {
      const res = await previewRelatedDiagramAiExportAction({
        milestoneId,
        studentId,
        submissionId,
        channel,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setPreview(res);
    });
  };

  const onConfirm = () => {
    if (!submissionId || !preview) return;
    setError(null);
    startTransition(async () => {
      const res = await exportRelatedDiagramAiPackageAction({
        milestoneId,
        studentId,
        submissionId,
        channel,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      downloadText(res.filename, res.contentType, res.body);
      if (!res.auditLogged) {
        setAuditWarn(
          "ファイルはダウンロードしましたが、監査ログの記録に失敗しました。",
        );
      } else {
        setOpen(false);
      }
    });
  };

  return (
    <>
      <button
        type="button"
        disabled={disabled || !submissionId}
        className={
          className ??
          "flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 disabled:opacity-40"
        }
        onClick={openDialog}
      >
        {buttonLabel}
      </button>
      {open ? (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-slate-900/50 p-4 sm:items-center">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-lg rounded-xl bg-white p-4 shadow-xl sm:p-5"
          >
            <h2 className="text-base font-semibold text-slate-900">
              関連図AI解析用データのエクスポート
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              提出時点の関連図と様式3だけを含めます。現在の下書きは使いません。
              外部で手動解析し、結果JSONを取り込みます。自動確定はしません。
            </p>
            {channel === "verification" ? (
              <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                検証用経路です。通常の本番取込には混ぜられません。
              </p>
            ) : null}
            {pending && !preview && !error ? (
              <p className="mt-4 text-sm text-slate-500">確認情報を読み込み中…</p>
            ) : null}
            {error ? (
              <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
                {error}
              </p>
            ) : null}
            {preview ? (
              <div className="mt-4 space-y-2 text-sm text-slate-800">
                <p>
                  対象：{preview.milestoneTitle} / 第{preview.submissionNumber}回
                </p>
                <p>
                  基準資料：
                  {preview.goldStandardVersion ?? "（実在する Gold なし）"}
                </p>
                {preview.form3Missing ? (
                  <p className="text-amber-900">提出時点の様式3がありません。</p>
                ) : null}
                <ul className="list-inside list-disc text-slate-700">
                  {preview.includedArtifacts.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
              </div>
            ) : null}
            {auditWarn ? (
              <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
                {auditWarn}
              </p>
            ) : null}
            <div className="mt-5 flex flex-col gap-2 sm:flex-row-reverse">
              <button
                type="button"
                disabled={pending || !preview}
                className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-slate-900 text-sm font-medium text-white disabled:opacity-50"
                onClick={onConfirm}
              >
                {pending ? "処理中…" : "確認してダウンロード"}
              </button>
              <button
                type="button"
                className="flex min-h-11 flex-1 items-center justify-center rounded-lg border border-slate-300 text-sm font-medium text-slate-800"
                onClick={() => setOpen(false)}
              >
                キャンセル
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
