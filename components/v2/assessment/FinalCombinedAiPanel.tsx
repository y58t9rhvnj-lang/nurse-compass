"use client";

import { useEffect, useState } from "react";
import {
  disposeFinalCombinedAiCandidateAction,
  exportFinalCombinedAiAction,
  importFinalCombinedAiAction,
  listFinalCombinedAiCandidatesAction,
} from "@/app/v2/actions/finalCombinedEvaluation";
import { redisplayCombinedAiCandidate } from "@/lib/v2/assessment/finalCombinedAiRedisplay";

type Candidate = {
  id: string;
  anonymous_eval_id: string;
  unsubmitted_material_id: string | null;
  disposition: string;
  teacher_note: string;
  normalized_result: Record<string, unknown>;
};

function compactScoreLine(lines: string[]): string {
  if (lines.length === 0) return "—";
  return lines
    .map((line) => line.split("。")[0] ?? line)
    .join(" / ");
}

export default function FinalCombinedAiPanel({ milestoneId }: { milestoneId: string }) {
  const [splitSize, setSplitSize] = useState("67");
  const [raw, setRaw] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [rows, setRows] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);

  async function download() {
    setBusy(true);
    setMessage(null);
    const result = await exportFinalCombinedAiAction(milestoneId);
    setBusy(false);
    if (!result.ok) {
      setMessage(result.message);
      return;
    }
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
    if (result.ok) {
      setRows(result.rows as Candidate[]);
      setLoaded(true);
    } else {
      setMessage(result.message);
    }
  }

  useEffect(() => {
    void load();
    // 取込済み候補は画面表示時に読み、確認を先に進める。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [milestoneId]);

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
    const result = await importFinalCombinedAiAction(parsed, coverage);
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
    <div className="space-y-3 rounded-lg border border-slate-200 bg-white p-3">
      <div>
        <p className="text-sm font-medium text-slate-900">最終提出の一括AI評価</p>
        <p className="mt-1 text-xs text-slate-600">
          取込済みの候補は確認用です。確定や返却は教員が行います。氏名と学籍番号は含めません。
        </p>
        <p className="mt-1 text-sm text-slate-700">
          {loaded ? `取込済み候補 ${rows.length}件` : "候補を読み込んでいます…"}
        </p>
      </div>

      <details className="rounded-lg border border-slate-200 bg-slate-50 p-3">
        <summary className="cursor-pointer text-sm font-medium text-slate-800">
          評価資料の書き出しとJSON取込
        </summary>
        <div className="mt-3 space-y-2">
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
          <textarea
            className="min-h-28 w-full rounded border border-slate-300 p-2 text-xs"
            placeholder='{"exportId":"...","results":[...]}'
            value={raw}
            onChange={(event) => setRaw(event.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" disabled={busy} onClick={() => void importResults("complete")}>全員分を取り込む</button>
            <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" disabled={busy} onClick={() => void importResults("partial")}>分割分を取り込む</button>
            <button type="button" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" onClick={() => void load()}>候補を再読込</button>
          </div>
        </div>
      </details>

      {message ? <p className="text-sm text-slate-700">{message}</p> : null}

      <ul className="space-y-2">
        {rows.map((row) => {
          const view = redisplayCombinedAiCandidate(row.normalized_result);
          return (
            <li key={row.id} className="rounded border border-slate-200 p-2 text-xs text-slate-700">
              <details>
                <summary className="cursor-pointer">
                  <span className="font-medium text-slate-900">{row.anonymous_eval_id}</span>
                  {" ・ "}
                  {row.unsubmitted_material_id ? "未提出者資料" : "提出済み"}
                  {" ・ "}
                  {row.disposition}
                  <span className="mt-1 block text-slate-600">
                    様式2：{compactScoreLine(view.form2)}
                  </span>
                  <span className="mt-0.5 block text-slate-600">
                    様式3：{compactScoreLine(view.form3)}
                  </span>
                  <span className="mt-0.5 block text-slate-600">
                    関連図：{compactScoreLine(view.diagram)}
                  </span>
                  <span className="mt-0.5 block text-slate-600">
                    総括案：{compactScoreLine(view.summative)}
                  </span>
                </summary>
                <div className="mt-2 space-y-1 border-t border-slate-100 pt-2">
                  <p>様式2：{view.form2.join(" / ") || "—"}</p>
                  <p>様式3：{view.form3.join(" / ") || "—"}</p>
                  <p>関連図：{view.diagram.join(" / ") || "—"}</p>
                  <p>根拠の強調：カード {view.emphasis.cardIds.join(", ") || "なし"} ・ 関連線 {view.emphasis.connectionIds.join(", ") || "なし"} ・ 様式3 {view.emphasis.form3Refs.join(", ") || "なし"}</p>
                  {view.reviewNotes.length > 0 ? <p>教員確認メモ：{view.reviewNotes.join(" / ")}</p> : null}
                  <p>連続性：{view.continuity || "—"}</p>
                  <p>総括案：{view.summative.join(" / ") || "—"}</p>
                  <textarea
                    className="mt-1 w-full rounded border border-slate-300 p-1"
                    value={row.teacher_note}
                    onChange={(event) => setRows((current) => current.map((item) => item.id === row.id ? { ...item, teacher_note: event.target.value } : item))}
                  />
                  <div className="mt-1 flex gap-2">
                    <button type="button" className="rounded border border-slate-300 px-2 py-1" onClick={() => void dispose(row.id, "accepted")}>採用</button>
                    <button type="button" className="rounded border border-slate-300 px-2 py-1" onClick={() => void dispose(row.id, "declined")}>見送り</button>
                  </div>
                </div>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
