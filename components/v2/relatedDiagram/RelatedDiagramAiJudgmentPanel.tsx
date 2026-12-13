"use client";

import { useMemo, useState } from "react";
import RelatedDiagramAiExchangePanel from "@/components/v2/relatedDiagram/RelatedDiagramAiExchangePanel";
import { relatedDiagramAiCaseMaterials } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiCaseMaterials";
import {
  RELATED_DIAGRAM_AI_EVALUATION_PROMPT,
  decideRelatedDiagramAiJudgment,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiJudgment";
import {
  RELATED_DIAGRAM_AI_JUDGMENT_CASES,
  type RelatedDiagramAiCase,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiJudgmentCases";

const REVIEW_LABEL = {
  AUTO_CLEAR: "AUTO_CLEAR 重要な判断保留なし",
  REVIEW: "REVIEW 一部の確認が必要",
  REQUIRED: "REQUIRED 詳細確認が必要",
} as const;

function levelText(level: number | null) {
  return level == null ? "判定しない" : `Level ${level}`;
}

function matches(item: RelatedDiagramAiCase) {
  const judgment = decideRelatedDiagramAiJudgment(item);
  const findings = Object.fromEntries(
    judgment.dimensionFindings.map((finding) => [finding.key, finding.status]),
  );
  return (
    judgment.level === item.expected.level &&
    judgment.reviewStatus === item.expected.reviewStatus &&
    findings.form3_visualization === item.expected.form3 &&
    findings.cross_pattern_integration === item.expected.crossPattern &&
    findings.understanding_update === item.expected.understandingUpdate &&
    findings.nursing_focus === item.expected.nursingFocus
  );
}

export default function RelatedDiagramAiJudgmentPanel() {
  const [selectedId, setSelectedId] = useState(RELATED_DIAGRAM_AI_JUDGMENT_CASES[0]?.id ?? "");
  const [confirmed, setConfirmed] = useState<Record<string, string>>({});
  const [emphasis, setEmphasis] = useState({ cards: [] as string[], connections: [] as string[] });
  const selected =
    RELATED_DIAGRAM_AI_JUDGMENT_CASES.find((item) => item.id === selectedId) ??
    RELATED_DIAGRAM_AI_JUDGMENT_CASES[0];
  if (!selected) return null;
  const judgment = decideRelatedDiagramAiJudgment(selected);
  const agreed = matches(selected);
  const materials = useMemo(
    () => relatedDiagramAiCaseMaterials(selected.id),
    [selected.id],
  );

  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 text-slate-900">
      <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
        <p className="text-[15px] font-semibold">外部モデルは呼び出していません</p>
        <p className="mt-1 text-[13px] leading-relaxed">
          表示しているのは、正本の判定規則による模擬判定です。統合失調症の架空事例だけを使い、実在の患者・学生データは含みません。教員の4軸各5点には書き込まず、自動確定も自動返却もしません。
        </p>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className="flex flex-col gap-2">
          {RELATED_DIAGRAM_AI_JUDGMENT_CASES.map((item) => {
            const ok = matches(item);
            return (
              <button
                key={item.id}
                type="button"
                className={`rounded-lg border px-3 py-2 text-left text-[13px] ${
                  item.id === selected.id
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-200 bg-white"
                }`}
                onClick={() => {
                  setSelectedId(item.id);
                  setEmphasis({ cards: [], connections: [] });
                }}
              >
                <span className="block font-medium">{item.title}</span>
                <span className={`mt-1 block text-[12px] ${item.id === selected.id ? "text-slate-200" : "text-slate-500"}`}>
                  期待 {levelText(item.expected.level)} / {ok ? "規則と一致" : "不一致"}
                </span>
              </button>
            );
          })}
        </div>

        <article className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[12px] font-medium text-slate-500">提出時点のsnapshotだけを対象</p>
          <h2 className="mt-1 text-lg font-semibold">{selected.title}</h2>
          <p className="mt-2 text-[14px] leading-relaxed">{selected.expectationReason}</p>

          <dl className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg bg-slate-50 p-3">
              <dt className="text-[12px] text-slate-500">事前に定義した期待</dt>
              <dd className="mt-1 text-[15px] font-semibold">
                {levelText(selected.expected.level)} / {selected.expected.reviewStatus}
              </dd>
            </div>
            <div className={`rounded-lg p-3 ${agreed ? "bg-emerald-50" : "bg-rose-50"}`}>
              <dt className="text-[12px] text-slate-500">規則判定（外部AIではない）</dt>
              <dd className="mt-1 text-[15px] font-semibold">
                {levelText(judgment.level)} / {judgment.reviewStatus}
                {agreed ? " ・一致" : " ・不一致"}
              </dd>
            </div>
          </dl>

          <p className="mt-3 text-[14px]">{judgment.teacherSummary}</p>
          <p className="mt-1 text-[13px] text-slate-600">{REVIEW_LABEL[judgment.reviewStatus]}</p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-3 font-medium">軸</th>
                  <th className="py-2 pr-3 font-medium">期待</th>
                  <th className="py-2 pr-3 font-medium">規則判定</th>
                  <th className="py-2 font-medium">根拠ID</th>
                </tr>
              </thead>
              <tbody>
                {judgment.dimensionFindings.map((finding) => {
                  const expected =
                    finding.key === "form3_visualization"
                      ? selected.expected.form3
                      : finding.key === "cross_pattern_integration"
                        ? selected.expected.crossPattern
                        : finding.key === "understanding_update"
                          ? selected.expected.understandingUpdate
                          : selected.expected.nursingFocus;
                  const ids = [
                    ...finding.evidence.cardIds,
                    ...finding.evidence.connectionIds,
                    ...finding.evidence.form3Refs,
                  ];
                  return (
                    <tr key={finding.key} className="border-b border-slate-100 align-top">
                      <th className="py-2 pr-3 font-medium">{finding.label}</th>
                      <td className="py-2 pr-3">{expected}</td>
                      <td className="py-2 pr-3">
                        {finding.status}
                        <span className="mt-1 block font-normal text-slate-600">{finding.reason}</span>
                      </td>
                      <td className="py-2">
                        {ids.length > 0 ? (
                          <button
                            type="button"
                            className="text-left text-[#0A5FCC] underline"
                            onClick={() =>
                              setEmphasis({
                                cards: finding.evidence.cardIds,
                                connections: finding.evidence.connectionIds,
                              })
                            }
                          >
                            {ids.join(", ")}
                          </button>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {judgment.connections.length > 0 ? (
            <ul className="mt-4 space-y-1 text-[13px]">
              {judgment.connections.map((connection) => (
                <li key={connection.connectionId}>
                  {connection.connectionId}：{connection.classification}
                  {connection.reachesPriorityOrProblem ? "（看護問題または優先1に届く）" : "（そこには届かない）"}
                  。誤りとは判定していません。
                </li>
              ))}
            </ul>
          ) : null}

          {judgment.reviewPoints.length > 0 ? (
            <ul className="mt-4 space-y-2">
              {judgment.reviewPoints.map((point) => (
                <li key={point.type} className="rounded-lg bg-amber-50 px-3 py-2 text-[13px]">
                  {point.shortReason}
                  {point.connectionIds.length > 0 ? ` 線: ${point.connectionIds.join(", ")}` : ""}
                  {point.cardIds.length > 0 ? ` カード: ${[...new Set(point.cardIds)].join(", ")}` : ""}
                </li>
              ))}
            </ul>
          ) : null}

          <div className="mt-4">
            <RelatedDiagramAiExchangePanel
              identity={{
                evaluationRequestId: materials.evaluationRequestId,
                assessmentMilestoneId: "55555555-5555-4555-8555-555555555555",
                relatedDiagramSubmissionId: materials.submissionId,
                submissionNumber:
                  RELATED_DIAGRAM_AI_JUDGMENT_CASES.findIndex((item) => item.id === selected.id) +
                  1,
                caseId: materials.publicId,
                patientId: null,
                channel: "verification",
                isVerificationAccount: true,
                generatedAt: "2026-12-13T00:00:00.000Z",
                generatedByRole: "teacher",
              }}
              diagramSnapshot={materials.diagramSnapshot}
              form3Snapshot={materials.form3Snapshot}
              knowledgeSnapshot={materials.knowledgeSnapshot}
              sourceVersions={materials.sourceVersions}
              emphasizedCardIds={new Set(emphasis.cards)}
              emphasizedConnectionIds={new Set(emphasis.connections)}
              onEmphasize={(cards, connections) => setEmphasis({ cards, connections })}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="min-h-11 rounded-lg bg-slate-900 px-3 text-sm text-white"
              onClick={() =>
                setConfirmed((current) => ({
                  ...current,
                  [selected.id]: "教員が確認した。4軸の点数欄へは転記していない。",
                }))
              }
            >
              確認した（点数欄へは転記しない）
            </button>
            {confirmed[selected.id] ? (
              <p className="text-[13px] text-slate-700">{confirmed[selected.id]}</p>
            ) : (
              <p className="text-[13px] text-slate-500">未確認。この操作は模擬画面の中だけに残ります。</p>
            )}
          </div>
        </article>
      </div>

      <details className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <summary className="cursor-pointer text-sm font-medium">AIに渡す評価プロンプト全文</summary>
        <pre className="mt-3 whitespace-pre-wrap text-[12px] leading-relaxed text-slate-700">
          {RELATED_DIAGRAM_AI_EVALUATION_PROMPT}
        </pre>
      </details>
    </div>
  );
}
