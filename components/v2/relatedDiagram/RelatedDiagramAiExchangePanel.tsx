"use client";

import { useMemo, useState } from "react";
import RelatedDiagramSubmissionViewer from "@/components/v2/relatedDiagram/RelatedDiagramSubmissionViewer";
import { buildRelatedDiagramAiCitationIndex } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiCitation";
import { buildBlindRelatedDiagramAiPackage } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiBlindPackage";
import {
  validateRelatedDiagramAiResult,
  type RelatedDiagramAiDimensionFinding,
  type RelatedDiagramAiRequestSnapshot,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiResultValidate";
import type { RelatedDiagramAiPackageIdentity } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiPackage";

export default function RelatedDiagramAiExchangePanel({
  identity,
  diagramSnapshot,
  form3Snapshot,
  knowledgeSnapshot,
  sourceVersions,
  emphasizedCardIds,
  emphasizedConnectionIds,
  onEmphasize,
  showViewer = true,
}: {
  identity: RelatedDiagramAiPackageIdentity;
  diagramSnapshot: unknown;
  form3Snapshot: unknown;
  knowledgeSnapshot: unknown;
  sourceVersions: unknown;
  emphasizedCardIds?: ReadonlySet<string>;
  emphasizedConnectionIds?: ReadonlySet<string>;
  onEmphasize: (cardIds: string[], connectionIds: string[]) => void;
  showViewer?: boolean;
}) {
  const [imported, setImported] = useState<ReturnType<typeof validateRelatedDiagramAiResult> | null>(
    null,
  );
  const [message, setMessage] = useState<string | null>(null);
  const built = useMemo(
    () =>
      buildBlindRelatedDiagramAiPackage({
        identity,
        diagramSnapshot,
        form3Snapshot,
        knowledgeSnapshot,
        sourceVersions,
      }),
    [identity, diagramSnapshot, form3Snapshot, knowledgeSnapshot, sourceVersions],
  );
  const citationIndex = useMemo(
    () =>
      buildRelatedDiagramAiCitationIndex({
        diagramSnapshot,
        form3Snapshot,
        knowledgeSnapshot,
      }),
    [diagramSnapshot, form3Snapshot, knowledgeSnapshot],
  );

  function download() {
    if (!built.ok) {
      setMessage(built.message);
      return;
    }
    const blob = new Blob([JSON.stringify(built.package, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `rd-ai-eval-${identity.caseId}-${identity.submissionNumber}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage("評価用JSONを書き出しました。正解レベルは含めていません。");
  }

  function requestSnapshot(): RelatedDiagramAiRequestSnapshot {
    return {
      id: identity.evaluationRequestId,
      organizationId: "demo-local",
      relatedDiagramSubmissionId: identity.relatedDiagramSubmissionId,
      assessmentCycleId: "demo-cycle",
      assessmentMilestoneId: identity.assessmentMilestoneId,
      studentUserId: "demo-student",
      submissionNumber: identity.submissionNumber,
      evaluationRequestId: identity.evaluationRequestId,
      packageSchemaVersion: 1,
      resultSchemaVersion: 1,
      compassPolicyVersion: "rd.2026.1",
      rubricVersion: "rd-1",
      goldStandardVersion: null,
      caseVersion: null,
      exportSchemaVersion: 1,
      status: "generated",
      expiresAt: "2099-01-01T00:00:00.000Z",
      isVerificationAccount: true,
      evaluationChannel: "verification",
    };
  }

  async function onFile(file: File) {
    const text = await file.text();
    const validated = validateRelatedDiagramAiResult({
      source: text,
      actorOrganizationId: "demo-local",
      request: requestSnapshot(),
      requestLookup: "found",
      citationIndex,
    });
    setImported(validated);
    setMessage(
      validated.errors.length > 0
        ? "結果JSONを取り込めませんでした。"
        : "結果JSONを表示しました。教員の4軸には転記していません。",
    );
  }

  function emphasize(finding: RelatedDiagramAiDimensionFinding) {
    onEmphasize(finding.cardIds, finding.connectionIds);
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="min-h-11 rounded-lg bg-slate-900 px-3 text-sm text-white"
          onClick={download}
        >
          評価用JSONを書き出す
        </button>
        <label className="inline-flex min-h-11 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3 text-sm">
          評価結果JSONを取り込む
          <input
            type="file"
            accept="application/json,.json"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void onFile(file);
              event.target.value = "";
            }}
          />
        </label>
      </div>
      {message ? <p className="text-[13px] text-slate-700">{message}</p> : null}
      {!built.ok ? <p className="text-[13px] text-rose-800">{built.message}</p> : null}
      {imported && imported.errors.length > 0 ? (
        <ul className="space-y-1 text-[13px] text-rose-800">
          {imported.errors.map((error) => (
            <li key={`${error.code}-${error.path ?? ""}`}>{error.message}</li>
          ))}
        </ul>
      ) : null}
      {imported?.normalized ? (
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-[13px]">
          <p className="font-medium">
            取り込んだ判定：
            {imported.normalized.overallLevel == null
              ? "Levelは判定しない"
              : `Level ${imported.normalized.overallLevel}`}
            {" / "}
            {imported.normalized.aiReviewStatus}
          </p>
          <p className="mt-1 text-slate-700">{imported.normalized.teacherSummary}</p>
          <ul className="mt-2 space-y-1">
            {imported.normalized.dimensionFindings.map((finding) => (
              <li key={finding.key}>
                <button
                  type="button"
                  className="text-left text-[#0A5FCC] underline"
                  onClick={() => emphasize(finding)}
                >
                  {finding.key}：{finding.status}
                </button>
                <span className="ml-2 text-slate-600">{finding.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {showViewer ? (
        <RelatedDiagramSubmissionViewer
          diagramSnapshot={diagramSnapshot}
          knowledgeSnapshot={knowledgeSnapshot}
          emphasizedCardIds={emphasizedCardIds}
          emphasizedConnectionIds={emphasizedConnectionIds}
        />
      ) : null}
    </div>
  );
}
