"use client";

import type {
  CombinedAiCheckItemView,
  CombinedAiCitationView,
  CombinedAiDiagramView,
  CombinedAiRubricItemView,
  CombinedAiSectionView,
  CombinedAiStudentView,
} from "@/lib/v2/assessment/finalCombinedAiStudentView";

export type FinalReviewTabKey =
  | "overview"
  | "form2"
  | "form3"
  | "cards"
  | "evidence"
  | "reflections"
  | "understanding"
  | "history"
  | "related-diagram";

function CitationList({ citations }: { citations: CombinedAiCitationView[] }) {
  if (citations.length === 0) {
    return <p className="text-xs text-slate-500">引用根拠はありません。</p>;
  }
  return (
    <details className="mt-2 rounded-lg border border-sky-100 bg-white px-2.5 py-2">
      <summary className="cursor-pointer select-none text-xs font-medium text-sky-900">
        引用根拠（{citations.length}）
      </summary>
      <ul className="mt-2 space-y-2">
        {citations.map((citation, index) => (
          <li key={`${citation.fieldPath ?? "cite"}-${index}`} className="text-xs text-slate-700">
            {citation.fieldPath ? (
              <p className="font-mono text-[11px] text-slate-500">{citation.fieldPath}</p>
            ) : null}
            {citation.anonymousObjectId ? (
              <p className="font-mono text-[11px] text-slate-500">{citation.anonymousObjectId}</p>
            ) : null}
            {citation.excerpt ? (
              <p className="mt-0.5 whitespace-pre-wrap text-slate-800">{citation.excerpt}</p>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}

function RubricItemCard({ item }: { item: CombinedAiRubricItemView }) {
  return (
    <article className="rounded-lg border border-sky-100 bg-white px-3 py-2.5">
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900">{item.label}</h4>
        <span className="shrink-0 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-950">
          {item.scoreLabel}
        </span>
      </div>
      <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-700">{item.rationale}</p>
      <CitationList citations={item.citations} />
    </article>
  );
}

function UnevaluableBlock({ reason }: { reason: string | null }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-950">
      <p className="font-medium">評価不能</p>
      <p className="mt-1 whitespace-pre-wrap">{reason || "この資料は評価できません。"}</p>
    </div>
  );
}

function SectionBlock({
  title,
  section,
}: {
  title: string;
  section: CombinedAiSectionView;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-sky-950">{title}</h3>
      {section.status === "unevaluable" ? (
        <UnevaluableBlock reason={section.unevaluableReason} />
      ) : section.status === "missing" || section.items.length === 0 ? (
        <p className="text-sm text-slate-600">この学生のAI評価候補はありません。</p>
      ) : (
        <div className="space-y-2">
          {section.items.map((item) => (
            <RubricItemCard key={item.rubricKey} item={item} />
          ))}
        </div>
      )}
    </section>
  );
}

function CheckItems({ items }: { items: CombinedAiCheckItemView[] }) {
  if (items.length === 0) {
    return <p className="text-sm text-slate-600">教員確認事項はありません。</p>;
  }
  return (
    <ul className="space-y-2">
      {items.map((item, index) => (
        <li key={`${item.reason}-${index}`} className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <p className="whitespace-pre-wrap">{item.reason}</p>
          {item.cardIds.length > 0 ? (
            <p className="mt-1 text-xs">カード：{item.cardIds.join("、")}</p>
          ) : null}
          {item.connectionIds.length > 0 ? (
            <p className="text-xs">線：{item.connectionIds.join("、")}</p>
          ) : null}
          {item.form3Refs.length > 0 ? (
            <p className="text-xs">様式3：{item.form3Refs.join("、")}</p>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function DiagramBlock({ diagram }: { diagram: CombinedAiDiagramView }) {
  if (diagram.status === "unevaluable") {
    return <UnevaluableBlock reason={diagram.unevaluableReason} />;
  }
  if (diagram.status === "missing") {
    return <p className="text-sm text-slate-600">この学生の関連図AI評価候補はありません。</p>;
  }
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-sky-100 bg-white px-3 py-2.5">
        <p className="text-sm font-semibold text-slate-900">
          総合到達Level：{diagram.levelLabel}
        </p>
        <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{diagram.levelRationale}</p>
        {diagram.reviewStatusLabel ? (
          <p className="mt-1 text-xs text-slate-600">確認：{diagram.reviewStatusLabel}</p>
        ) : null}
      </div>
      <div className="space-y-2">
        {diagram.findings.map((finding) => (
          <article key={finding.key} className="rounded-lg border border-sky-100 bg-white px-3 py-2.5">
            <div className="flex items-start justify-between gap-2">
              <h4 className="text-sm font-semibold text-slate-900">{finding.label}</h4>
              <span className="shrink-0 rounded-full bg-sky-100 px-2 py-0.5 text-xs font-semibold text-sky-950">
                {finding.statusLabel}
              </span>
            </div>
            <p className="mt-1.5 whitespace-pre-wrap text-sm text-slate-700">{finding.reason}</p>
            <details className="mt-2 rounded-lg border border-sky-100 bg-slate-50 px-2.5 py-2">
              <summary className="cursor-pointer select-none text-xs font-medium text-sky-900">
                根拠
              </summary>
              <div className="mt-2 space-y-1 text-xs text-slate-700">
                <p>カード：{finding.cardIds.length > 0 ? finding.cardIds.join("、") : "なし"}</p>
                <p>線：{finding.connectionIds.length > 0 ? finding.connectionIds.join("、") : "なし"}</p>
                <p>様式3：{finding.form3Refs.length > 0 ? finding.form3Refs.join("、") : "なし"}</p>
              </div>
            </details>
          </article>
        ))}
      </div>
    </div>
  );
}

export default function FinalCombinedAiStudentPane({
  tab,
  loading,
  error,
  view,
}: {
  tab: FinalReviewTabKey;
  loading: boolean;
  error: string | null;
  view: CombinedAiStudentView | null;
}) {
  return (
    <section
      data-ai-evaluation-pane="combined"
      className="space-y-3 rounded-xl border border-sky-200 bg-sky-50/70 p-3"
    >
      <div>
        <p className="text-xs font-semibold tracking-wide text-sky-900">AI評価（確認用）</p>
        <p className="mt-0.5 text-xs text-sky-900/80">
          教員の正式評価ではありません。点数の自動確定や学生への返却はしません。
        </p>
      </div>
      {loading ? <p className="text-sm text-slate-600">AI評価を読み込んでいます。</p> : null}
      {error ? (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900">
          {error}
        </p>
      ) : null}
      {!loading && !error && !view ? (
        <p className="text-sm text-slate-600">この学生の一括AI評価候補はありません。</p>
      ) : null}
      {!loading && view && tab === "form2" ? (
        <>
          <SectionBlock title="様式2のAI評価7観点" section={view.form2} />
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-sky-950">不足情報</h3>
            {view.form2MissingInfo ? (
              <RubricItemCard item={view.form2MissingInfo} />
            ) : view.form2.status === "unevaluable" ? (
              <UnevaluableBlock reason={view.form2.unevaluableReason} />
            ) : (
              <p className="text-sm text-slate-600">不足情報の候補はありません。</p>
            )}
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-sky-950">教員確認事項</h3>
            <CheckItems items={view.teacherCheckItems} />
          </section>
        </>
      ) : null}
      {!loading && view && tab === "form3" ? (
        <>
          <SectionBlock title="様式3のAI評価7観点" section={view.form3} />
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-sky-950">根拠情報カードとアセスメントの対応</h3>
            {view.form3.status === "unevaluable" ? (
              <UnevaluableBlock reason={view.form3.unevaluableReason} />
            ) : view.form3Correspondence.length === 0 ? (
              <p className="text-sm text-slate-600">対応する根拠はありません。</p>
            ) : (
              <ul className="space-y-2">
                {view.form3Correspondence.map((row, index) => (
                  <li key={`${row.label}-${index}`} className="rounded-lg border border-sky-100 bg-white px-3 py-2">
                    <p className="text-sm font-medium text-slate-900">{row.label}</p>
                    {row.citations.length > 0 ? <CitationList citations={row.citations} /> : null}
                    {row.cardIds.length > 0 ? (
                      <p className="mt-1 text-xs text-slate-600">カード：{row.cardIds.join("、")}</p>
                    ) : null}
                    {row.form3Refs.length > 0 ? (
                      <p className="text-xs text-slate-600">様式3：{row.form3Refs.join("、")}</p>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-sky-950">教員確認事項</h3>
            <CheckItems items={view.teacherCheckItems} />
          </section>
        </>
      ) : null}
      {!loading && view && tab === "related-diagram" ? (
        <>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-sky-950">関連図のAI定性評価</h3>
            <DiagramBlock diagram={view.relatedDiagram} />
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-sky-950">教員確認事項</h3>
            <CheckItems items={view.teacherCheckItems} />
          </section>
        </>
      ) : null}
      {!loading && view && tab === "overview" ? (
        <>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-sky-950">評価サマリー</h3>
            <dl className="space-y-1 rounded-lg border border-sky-100 bg-white px-3 py-2 text-sm text-slate-800">
              <div>
                <dt className="text-xs text-slate-500">様式2</dt>
                <dd>{view.summaries.form2}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">様式3</dt>
                <dd>{view.summaries.form3}</dd>
              </div>
              <div>
                <dt className="text-xs text-slate-500">関連図</dt>
                <dd>{view.summaries.relatedDiagram}</dd>
              </div>
            </dl>
          </section>
          <SectionBlock title="最終総括AI評価7観点" section={view.summative} />
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-sky-950">思考過程の連続性</h3>
            <p className="whitespace-pre-wrap rounded-lg border border-sky-100 bg-white px-3 py-2 text-sm text-slate-800">
              {view.continuity || "連続性の記載はありません。"}
            </p>
          </section>
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-sky-950">学生へのフィードバック案</h3>
            <p className="text-xs text-slate-600">
              最終総括の採用前に内容を確認してください。空欄は教員が補ってください。
            </p>
            {view.feedbackDraft.length === 0 ? (
              <p className="text-sm text-slate-600">フィードバック案はありません。</p>
            ) : (
              <ul className="space-y-2">
                {view.feedbackDraft.map((line, index) => (
                  <li key={`${index}-${line.slice(0, 12)}`} className="rounded-lg border border-sky-100 bg-white px-3 py-2 text-sm text-slate-800">
                    {line}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
      {!loading && view && tab !== "overview" && tab !== "form2" && tab !== "form3" && tab !== "related-diagram" ? (
        <p className="text-sm text-slate-700">
          このタブの提出物は左で確認できます。AI評価は概要・様式2・様式3・関連図で表示します。
        </p>
      ) : null}
    </section>
  );
}
