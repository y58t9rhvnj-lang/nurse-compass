"use client";

import { useEffect, useState } from "react";
import {
  captureUnsubmittedEvaluationMaterialAction,
  getUnsubmittedEvaluationMaterialAction,
} from "@/app/v2/actions/finalCombinedEvaluation";

const STATUS_LABEL: Record<string, string> = {
  form2: "様式2",
  form3: "様式3",
  informationCards: "情報カード",
  evidence: "根拠",
  fieldReflections: "各項目から考えたこと",
  patientUnderstanding: "患者理解",
  relatedDiagram: "関連図",
};

export default function UnsubmittedEvaluationMaterialPanel({
  milestoneId,
  studentId,
}: {
  milestoneId: string;
  studentId: string;
}) {
  const [status, setStatus] = useState<Record<string, unknown> | null>(null);
  const [capturedAt, setCapturedAt] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getUnsubmittedEvaluationMaterialAction(milestoneId, studentId).then((result) => {
      if (cancelled || !result.ok || !result.captured) return;
      setStatus((result.material.artifact_status ?? null) as Record<string, unknown> | null);
      setCapturedAt(typeof result.material.captured_at === "string" ? result.material.captured_at : null);
    });
    return () => {
      cancelled = true;
    };
  }, [milestoneId, studentId]);

  async function capture() {
    setBusy(true);
    setMessage(null);
    const result = await captureUnsubmittedEvaluationMaterialAction(milestoneId, studentId);
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setStatus(result.artifactStatus);
    setMessage(result.alreadyCaptured ? "すでに取得済みです。内容は上書きしていません。" : "保存済みの資料を評価資料として固定しました。");
  }

  return (
    <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-sm font-medium text-slate-900">教員取得・未提出者評価資料</p>
      <p className="text-xs text-slate-600">
        提出記録は作りません。未提出のまま、保存済みの内容だけを評価資料にします。
      </p>
      {status ? (
        <ul className="text-sm text-slate-700">
          {Object.entries(STATUS_LABEL).map(([key, label]) => (
            <li key={key}>
              {label}：{status[key] === "saved" ? "保存あり" : status[key] === "cycle_conflict" ? "紐付け要確認" : status[key] == null && key === "fieldReflections" ? "未取得" : "未保存"}
            </li>
          ))}
          {capturedAt ? <li>取得日時：{capturedAt}</li> : null}
        </ul>
      ) : (
        <p className="text-sm text-slate-600">まだ評価資料として取得していません。</p>
      )}
      <button
        type="button"
        className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50"
        disabled={busy}
        onClick={() => void capture()}
      >
        {busy ? "取得中…" : "保存済みデータから評価資料を取得"}
      </button>
      {message ? <p className="text-sm text-slate-700">{message}</p> : null}
    </div>
  );
}
