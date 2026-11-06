import { sha256HexOfCanonicalJson } from "@/lib/v2/assessment/aiEvaluationResultHash";
import { buildRelatedDiagramAiCitationIndex } from "./relatedDiagramAiCitation";
import {
  relatedDiagramAiImportPreview,
  validateRelatedDiagramAiResult,
} from "./relatedDiagramAiResultValidate";
import { getRelatedDiagramAiRequestByEvalId } from "./relatedDiagramAiRequestRepository";
import { rpcImportRelatedDiagramAiResult } from "./relatedDiagramAiStagingRepository";
import {
  assertRelatedDiagramAiChannelMatch,
  type RelatedDiagramAiChannel,
} from "./relatedDiagramAiVerification";
import type { RelatedDiagramSubmissionRow } from "@/lib/v2/relatedDiagram/relatedDiagramSubmissionRepository";
import type { SupabaseClient } from "@supabase/supabase-js";

export type RelatedDiagramAiImportActor = {
  userId: string;
  loginId: string;
  organizationId: string;
  role: "teacher" | "admin";
};

export async function previewRelatedDiagramAiImport(input: {
  supabase: SupabaseClient;
  organizationId: string;
  channel: RelatedDiagramAiChannel;
  fileName: string;
  jsonText: string;
  loadSubmission: (
    submissionId: string,
  ) => Promise<RelatedDiagramSubmissionRow | null>;
}) {
  if (!input.jsonText?.trim()) {
    return { ok: false as const, kind: "validation", message: "JSON が空です。" };
  }
  const preliminary = validateRelatedDiagramAiResult({
    source: input.jsonText,
    actorOrganizationId: input.organizationId,
    request: null,
    requestLookup: "skipped",
    citationIndex: null,
  });
  if (!preliminary.evaluationRequestId) {
    return {
      ok: true as const,
      preview: relatedDiagramAiImportPreview({
        fileName: input.fileName,
        validated: preliminary,
        requestFound: false,
        requestExpired: false,
        channel: input.channel,
        isVerificationAccount: null,
      }),
    };
  }
  const got = await getRelatedDiagramAiRequestByEvalId(
    input.supabase,
    preliminary.evaluationRequestId,
    input.organizationId,
  );
  if (!got.ok) return got;
  const request = got.row;
  let citationIndex = null;
  if (request) {
    const submission = await input.loadSubmission(request.relatedDiagramSubmissionId);
    if (submission) {
      citationIndex = buildRelatedDiagramAiCitationIndex({
        diagramSnapshot: submission.diagramSnapshot,
        form3Snapshot: submission.form3Snapshot,
        knowledgeSnapshot: submission.knowledgeSnapshot,
      });
    }
  }
  const validated = validateRelatedDiagramAiResult({
    source: preliminary.raw ?? input.jsonText,
    actorOrganizationId: input.organizationId,
    request,
    requestLookup: request ? "found" : "missing",
    citationIndex,
  });
  const requestExpired =
    !!request &&
    (request.status === "expired" ||
      new Date(request.expiresAt).getTime() <= Date.now());
  return {
    ok: true as const,
    preview: relatedDiagramAiImportPreview({
      fileName: input.fileName,
      validated,
      requestFound: !!request,
      requestExpired,
      channel: input.channel,
      isVerificationAccount: request?.isVerificationAccount ?? null,
    }),
  };
}

export async function importRelatedDiagramAiResult(input: {
  supabase: SupabaseClient;
  actor: RelatedDiagramAiImportActor;
  channel: RelatedDiagramAiChannel;
  fileName: string;
  jsonText: string;
  loadSubmission: (
    submissionId: string,
  ) => Promise<RelatedDiagramSubmissionRow | null>;
}): Promise<
  | {
      ok: true;
      replayed: boolean;
      stagingId: string;
      reviewStatus: string;
      validationStatus: string;
      evaluationRequestId: string;
      relatedDiagramSubmissionId: string;
      supersededCount: number;
      isVerificationAccount: boolean;
      channel: RelatedDiagramAiChannel;
    }
  | { ok: false; kind: string; message: string }
> {
  if (!input.jsonText?.trim()) {
    return { ok: false, kind: "validation", message: "JSON が空です。" };
  }
  const preliminary = validateRelatedDiagramAiResult({
    source: input.jsonText,
    actorOrganizationId: input.actor.organizationId,
    request: null,
    requestLookup: "skipped",
    citationIndex: null,
  });
  if (!preliminary.evaluationRequestId) {
    return {
      ok: false,
      kind: "validation",
      message: "evaluation_request_id を読み取れません。",
    };
  }
  const got = await getRelatedDiagramAiRequestByEvalId(
    input.supabase,
    preliminary.evaluationRequestId,
    input.actor.organizationId,
  );
  if (!got.ok) return got;
  if (!got.row) {
    return {
      ok: false,
      kind: "request_not_found",
      message: "対応する評価リクエストが見つかりません。",
    };
  }
  const req = got.row;
  const channelGate = assertRelatedDiagramAiChannelMatch({
    channel: input.channel,
    isVerificationAccount: req.isVerificationAccount,
  });
  if (!channelGate.ok) return channelGate;
  if (req.evaluationChannel !== input.channel) {
    return {
      ok: false,
      kind: "channel_mismatch",
      message:
        req.evaluationChannel === "verification"
          ? "この結果は検証用経路で取り込んでください。"
          : "この結果は通常経路で取り込んでください。検証用取込には混ぜられません。",
    };
  }

  const submission = await input.loadSubmission(req.relatedDiagramSubmissionId);
  if (!submission) {
    return {
      ok: false,
      kind: "submission_not_found",
      message: "対象の関連図提出が見つかりません。",
    };
  }
  const citationIndex = buildRelatedDiagramAiCitationIndex({
    diagramSnapshot: submission.diagramSnapshot,
    form3Snapshot: submission.form3Snapshot,
    knowledgeSnapshot: submission.knowledgeSnapshot,
  });
  const validated = validateRelatedDiagramAiResult({
    source: preliminary.raw ?? input.jsonText,
    actorOrganizationId: input.actor.organizationId,
    request: req,
    requestLookup: "found",
    citationIndex,
  });
  if (!validated.normalized || validated.reviewStatus === "invalid") {
    return {
      ok: false,
      kind: validated.errors[0]?.code ?? "validation",
      message:
        validated.errors[0]?.message ?? "評価結果を正規化できません。",
    };
  }

  return rpcImportRelatedDiagramAiResult(input.supabase, {
    evaluationRequestId: req.evaluationRequestId,
    channel: input.channel,
    rawResultJson: validated.raw,
    normalizedResultJson: validated.normalized,
    resultHash: sha256HexOfCanonicalJson(validated.normalized),
    validationStatus: validated.validationStatus,
    validationErrors: validated.errors,
    validationWarnings: validated.warnings,
  });
}
