"use client";

import { formatAssessmentDateTimeJa } from "@/lib/v2/assessment/formatAssessmentDate";

export type RelatedDiagramSubmitPreview = {
  assessmentMilestoneId: string;
  cycleTitle: string;
  milestoneTitle: string;
  relatedDiagramVersion: number | null;
  form3Version: number | null;
  hasRelatedDiagram: boolean;
  hasForm3: boolean;
  cardCount: number;
  connectionCount: number;
  deadlineAt: string;
  opensAt: string | null;
  status: string;
  serverNow: string;
  wouldBeLate: boolean;
};

export default function RelatedDiagramSubmitDialog({
  open,
  preview,
  submitting,
  error,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  preview: RelatedDiagramSubmitPreview | null;
  submitting: boolean;
  error?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  if (!open || !preview) return null;
  const windowLabel = preview.wouldBeLate
    ? "提出期限を過ぎています。期限後提出として受け付け、教員の承認後に評価対象になります。"
    : "受付期間内です。";
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 px-4 pb-8 pt-16 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rd-submit-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <h2 id="rd-submit-title" className="text-[17px] font-semibold text-[#1D1D1F]">
          関連図を提出する
        </h2>
        <p className="mt-1 text-[13px] text-[#6E6E73]">{preview.cycleTitle}</p>
        <p className="mt-0.5 text-[15px] font-medium text-[#1D1D1F]">
          {preview.milestoneTitle}
        </p>
        <p className="mt-3 text-[13px] text-[#3A3A3C]">{windowLabel}</p>
        <p className="mt-1 text-[12px] text-[#6E6E73]">
          提出期限：{formatAssessmentDateTimeJa(preview.deadlineAt)}
        </p>
        <div className="mt-4 space-y-2 rounded-xl bg-[#F5F5F7] px-3 py-3 text-[13px] text-[#3A3A3C]">
          <p className="font-medium text-[#1D1D1F]">
            最後に保存した内容を提出します。
          </p>
          <p>
            このエディタで確認した保存済み関連図（版{" "}
            {preview.relatedDiagramVersion ?? "—"}／カード {preview.cardCount}／線{" "}
            {preview.connectionCount}）と、保存済みの様式3
            {preview.hasForm3
              ? `（版 ${preview.form3Version}）`
              : "（未作成）"}
            を、この提出に固定します。
          </p>
          {!preview.hasForm3 ? (
            <p className="text-[#C0392B]">
              様式3を保存してから、関連図を提出してください。
            </p>
          ) : null}
          <p>
            提出後も下書きは編集できますが、提出済みの図と様式3はこの提出では変わりません。再提出すると新しい提出番号として履歴に残ります。
          </p>
        </div>
        {error ? (
          <p className="mt-3 text-[13px] text-[#C0392B]">{error}</p>
        ) : null}
        <div className="mt-5 flex flex-col gap-2">
          <button
            type="button"
            className="flex h-11 items-center justify-center rounded-xl bg-[#0A84FF] text-[14px] font-semibold text-white disabled:opacity-50"
            disabled={
              submitting || !preview.hasRelatedDiagram || !preview.hasForm3
            }
            onClick={onConfirm}
          >
            {submitting ? "提出しています…" : "この内容で提出する"}
          </button>
          <button
            type="button"
            className="flex h-11 items-center justify-center rounded-xl border border-[#E5E5EA] text-[14px] text-[#3A3A3C]"
            disabled={submitting}
            onClick={onCancel}
          >
            キャンセル
          </button>
        </div>
      </div>
    </div>
  );
}
