"use client";

import { useEffect, useState } from "react";
import { previewFinalRelatedDiagramCaptureAction } from "@/app/v2/actions/finalRelatedDiagramCapture";

export default function FinalRelatedDiagramPreview({
  milestoneId,
}: {
  milestoneId: string;
}) {
  const [text, setText] = useState("関連図の紐付けを集計しています。");

  useEffect(() => {
    let cancelled = false;
    void previewFinalRelatedDiagramCaptureAction(milestoneId).then((result) => {
      if (cancelled) return;
      if (!result.ok || !("preview" in result)) {
        setText(result.ok ? "集計できませんでした。" : result.message);
        return;
      }
      const p = result.preview;
      setText(
        `評価対象 ${p.candidates}名。関連図あり ${p.saved}、未保存 ${p.missing}、初期状態 ${p.initial}、空 ${p.empty}、提出後更新 ${p.updatedAfterSubmission}、期限後更新 ${p.updatedAfterDeadline}、両方 ${p.updatedAfterBoth}。紐付け要確認 ${Number(p.ambiguous) + Number(p.cycleConflict)}、固定済み ${p.alreadyCaptured}。未保存や更新だけでは0点にしません。`,
      );
    });
    return () => {
      cancelled = true;
    };
  }, [milestoneId]);

  return (
    <p className="mt-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
      {text}
    </p>
  );
}
