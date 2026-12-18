"use client";

import { useState } from "react";
import {
  disposeFinalCombinedAiCandidateAction,
  exportFinalCombinedAiAction,
  importFinalCombinedAiAction,
  listFinalCombinedAiCandidatesAction,
} from "@/app/v2/actions/finalCombinedEvaluation";

type Candidate = {
  id: string;
  anonymous_eval_id: string;
  unsubmitted_material_id: string | null;
  disposition: string;
  teacher_note: string;
  normalized_result: Record<string, unknown>;
};

function textOf(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const rationale = (value as { rationale?: unknown }).rationale;
  return typeof rationale === "string" ? rationale : "";
}

export default function FinalCombinedAiPanel({ milestoneId }: { milestoneId: string }) {
  const [splitSize, setSplitSize] = useState("67");
  const [exportId, setExportId] = useState("");
  const [raw, setRaw] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [rows, setRows] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);

  async function download() {
    setBusy(true);
    setMessage(null);
    const result = await exportFinalCombinedAiAction(milestoneId);
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setExportId(result.exportId);
    const size = Math.max(1, Number(splitSize) || result.count);
    const students = result.document.students;
    const parts = [];
    for (let index = 0; index < students.length; index += size) {
      parts.push({ ...result.document, part: parts.length + 1, students: students.slice(index, index + size) });
    }
    const body = JSON.stringify(parts.length === 1 ? parts[0] : { exportId: result.exportId, parts }, null, 2);
    const blob = new Blob([body], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `final-combined-ai-${result.count}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage(`${result.count}名分の評価資料を書き出しました。外部へは送信していません。`);
  }

  async function load() {
    const result = await listFinalCombinedAiCandidatesAction(milestoneId);
    if (result.ok) setRows(result.rows as Candidate[]);
  }

  async function importResults(coverage: "complete" | "partial") {
    setBusy(true);
    setMessage(null);
    let parsed: { results?: unknown } | unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      setBusy(false);
      setMessage("JSONの形式を確認してください。");
      return;
    }
    const results = parsed && typeof parsed === "object" && "results" in parsed
      ? (parsed as { results: unknown }).results
      : parsed;
    const result = await importFinalCombinedAiAction(exportId.trim(), results, coverage);
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
    setMessage(`候補を${result.imported}件保存しました。不足は${result.missing}件です。確定や返却はしていません。`);
    await load();
  }

  async function dispose(id: string, disposition: "accepted" | "declined") {
    const note = rows.find((row) => row.id === id)?.teacher_note ?? "";
    const result = await disposeFinalCombinedAiCandidateAction(id, disposition, note);
    setMessage(result.ok ? "確認結果を保存しました。" : result.message);
    if (result.ok) await load();
  }

  return (
    <div className="mt-3 space-y-2 rounded-lg border border-slate-200 bg-white p-3">
      <p className="text-sm font-medium text-slate-900">最終提出の一括AI評価</p>
      <p className="text-xs text-slate-600">
        提出済みの評価対象と、教員が取得した未提出者の資料を重複なく書き出します。氏名と学籍番号は含めません。結果は確認前の候補です。
      </p>
      <label className="block text-xs text-slate-600">
        1ファイルあたりの人数
        <input
          className="ml-2 w-16 rounded border border-slate-300 px-2 py-1"
          value={splitSize}
          onChange={(event) => setSplitSize(event.target.value)}
        />
      </label>
      <button type="button" className="rounded-lg bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50" disabled={busy} onClick={() => void download()}>
        評価資料を書き出す
      </button>
      <label className="block text-xs text-slate-600">
        書き出しID
        <input className="mt-1 w-full rounded border border-slate-300 px-2 py-1" value={exportId} onChange={(event) => setExportId(event.target.value)} />
      </label>
      <textarea
        className="min-h-28 w-full rounded border border-slate-300 p-2 text-xs"
        placeholder='{"results":[...]}'
        value={raw}
        onChange={(event) => setRaw(event.target.value)}
      />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" disabled={busy} onClick={() => void importResults("complete")}>全員分を取り込む</button>
        <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" disabled={busy} onClick={() => void importResults("partial")}>分割分を取り込む</button>
        <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" onClick={() => void load()}>候補を表示</button>
      </div>
      {message ? <p className="text-sm text-slate-700">{message}</p> : null}
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.id} className="rounded border border-slate-200 p-2 text-xs text-slate-700">
            <p>{row.anonymous_eval_id} ・ {row.unsubmitted_material_id ? "未提出者資料" : "提出済み"} ・ {row.disposition}</p>
            <p>様式2：{textOf(row.normalized_result.form2) || "—"}</p>
            <p>様式3：{textOf(row.normalized_result.form3) || "—"}</p>
            <p>関連図：{textOf(row.normalized_result.relatedDiagram) || "—"}</p>
            <p>連続性：{textOf(row.normalized_result.continuity) || "—"}</p>
            <p>総括案：{textOf(row.normalized_result.summativeProposal) || "—"}</p>
            <textarea
              className="mt-1 w-full rounded border border-slate-300 p-1"
              value={row.teacher_note}
              onChange={(event) => setRows((current) => current.map((item) => item.id === row.id ? { ...item, teacher_note: event.target.value } : item))}
            />
            <div className="mt-1 flex gap-2">
              <button type="button" className="rounded border border-slate-300 px-2 py-1" onClick={() => void dispose(row.id, "accepted")}>採用</button>
              <button type="button" className="rounded border border-slate-300 px-2 py-1" onClick={() => void dispose(row.id, "declined")}>見送り</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
