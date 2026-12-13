import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isRelatedDiagramAiMigrationPending,
  relatedDiagramAiMigrationPendingResult,
} from "./relatedDiagramAiDb";
import type { RelatedDiagramAiNormalizedResult } from "./relatedDiagramAiResultValidate";
import type { RelatedDiagramAiChannel } from "./relatedDiagramAiVerification";

export type RelatedDiagramAiStagingRow = {
  id: string;
  organizationId: string;
  requestId: string;
  evaluationRequestId: string;
  relatedDiagramSubmissionId: string;
  assessmentMilestoneId: string;
  studentUserId: string;
  submissionNumber: number;
  reviewStatus: string;
  validationStatus: string;
  resultHash: string;
  importedAt: string;
  normalized: RelatedDiagramAiNormalizedResult | null;
  rawResultJson: unknown;
  isVerificationAccount: boolean;
  evaluationChannel: RelatedDiagramAiChannel;
  goldStandardVersion: string | null;
  rubricVersion: string;
  compassPolicyVersion: string;
  teacherDisposition: "adopted" | "revised" | "dismissed" | null;
};

function mapStaging(r: Record<string, unknown>): RelatedDiagramAiStagingRow {
  return {
    id: String(r.id),
    organizationId: String(r.organization_id),
    requestId: String(r.request_id),
    evaluationRequestId: String(r.evaluation_request_id),
    relatedDiagramSubmissionId: String(r.related_diagram_submission_id),
    assessmentMilestoneId: String(r.assessment_milestone_id),
    studentUserId: String(r.student_user_id),
    submissionNumber: Number(r.submission_number),
    reviewStatus: String(r.review_status),
    validationStatus: String(r.validation_status),
    resultHash: String(r.result_hash),
    importedAt: String(r.imported_at),
    normalized: (r.normalized_result_json ?? null) as RelatedDiagramAiNormalizedResult | null,
    rawResultJson: r.raw_result_json,
    isVerificationAccount: r.is_verification_account === true,
    evaluationChannel:
      r.evaluation_channel === "verification" ? "verification" : "production",
    goldStandardVersion:
      typeof r.gold_standard_version === "string" ? r.gold_standard_version : null,
    rubricVersion: String(r.rubric_version),
    compassPolicyVersion: String(r.compass_policy_version),
    teacherDisposition:
      r.teacher_disposition === "adopted" ||
      r.teacher_disposition === "revised" ||
      r.teacher_disposition === "dismissed"
        ? r.teacher_disposition
        : null,
  };
}

export async function findActiveRelatedDiagramAiStaging(
  supabase: SupabaseClient,
  organizationId: string,
  submissionId: string,
): Promise<
  | { ok: true; row: RelatedDiagramAiStagingRow | null }
  | { ok: false; kind: string; message: string }
> {
  const { data, error } = await supabase
    .from("related_diagram_ai_evaluation_staging")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("related_diagram_submission_id", submissionId)
    .eq("review_status", "needs_review")
    .maybeSingle();
  if (error) {
    if (isRelatedDiagramAiMigrationPending(error)) {
      return relatedDiagramAiMigrationPendingResult();
    }
    return {
      ok: false,
      kind: "db_error",
      message: "AI評価候補を読み込めませんでした。",
    };
  }
  if (!data) return { ok: true, row: null };
  return { ok: true, row: mapStaging(data as Record<string, unknown>) };
}

export async function getRelatedDiagramAiStagingById(
  supabase: SupabaseClient,
  organizationId: string,
  stagingId: string,
): Promise<
  | { ok: true; row: RelatedDiagramAiStagingRow | null }
  | { ok: false; kind: string; message: string }
> {
  const { data, error } = await supabase
    .from("related_diagram_ai_evaluation_staging")
    .select("*")
    .eq("organization_id", organizationId)
    .eq("id", stagingId)
    .maybeSingle();
  if (error) {
    if (isRelatedDiagramAiMigrationPending(error)) {
      return relatedDiagramAiMigrationPendingResult();
    }
    return {
      ok: false,
      kind: "db_error",
      message: "AI評価候補を読み込めませんでした。",
    };
  }
  if (!data) return { ok: true, row: null };
  return { ok: true, row: mapStaging(data as Record<string, unknown>) };
}

const IMPORT_ERROR_MESSAGES: Record<string, string> = {
  unauthorized: "ログインが必要です。",
  validation: "取込内容の形式が正しくありません。",
  request_not_found: "対応する評価リクエストが見つかりません。",
  request_expired: "評価リクエストの有効期限が切れています。",
  channel_mismatch: "取込経路が評価リクエストと一致しません。",
  verification_channel_mismatch: "通常経路と検証用経路を混ぜられません。",
  submission_not_found: "対象の関連図提出が見つかりません。",
  duplicate_result: "同じAI評価結果は既に取り込まれています。",
  one_active_conflict: "この提出のAI評価候補が競合しました。再読み込みしてください。",
  submission_mismatch: "提出と評価リクエストの対応が一致しません。",
  evidence_not_in_snapshot: "根拠IDが、その提出時点の関連図または様式3にありません。",
  staging_not_active: "この提出のAI評価候補は、いま扱える状態ではありません。",
  overall_level_gate:
    "総合到達レベル4以上にするには、RD-3とRD-4がともに3以上である必要があります。",
  db_error: "AI評価結果を保存できませんでした。",
};

export async function rpcImportRelatedDiagramAiResult(
  supabase: SupabaseClient,
  input: {
    evaluationRequestId: string;
    channel: RelatedDiagramAiChannel;
    rawResultJson: unknown;
    normalizedResultJson: unknown;
    resultHash: string;
    validationStatus: string;
    validationErrors: unknown;
    validationWarnings: unknown;
  },
): Promise<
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
  const { data, error } = await supabase.rpc("import_related_diagram_ai_judgment", {
    p_evaluation_request_id: input.evaluationRequestId,
    p_channel: input.channel,
    p_raw_result_json: input.rawResultJson,
    p_normalized_result_json: input.normalizedResultJson,
    p_result_hash: input.resultHash,
    p_validation_status: input.validationStatus,
    p_validation_errors: input.validationErrors,
    p_validation_warnings: input.validationWarnings,
  });
  if (error) {
    if (isRelatedDiagramAiMigrationPending(error)) {
      return relatedDiagramAiMigrationPendingResult();
    }
    return {
      ok: false,
      kind: "db_error",
      message: IMPORT_ERROR_MESSAGES.db_error,
    };
  }
  const row = data as Record<string, unknown> | null;
  if (!row || row.ok !== true) {
    const err = typeof row?.error === "string" ? row.error : "db_error";
    return {
      ok: false,
      kind: err,
      message: IMPORT_ERROR_MESSAGES[err] ?? IMPORT_ERROR_MESSAGES.db_error,
    };
  }
  return {
    ok: true,
    replayed: row.replayed === true,
    stagingId: String(row.stagingId),
    reviewStatus: String(row.reviewStatus),
    validationStatus: String(row.validationStatus),
    evaluationRequestId: String(row.evaluationRequestId),
    relatedDiagramSubmissionId: String(row.relatedDiagramSubmissionId),
    supersededCount: Number(row.supersededCount ?? 0),
    isVerificationAccount: row.isVerificationAccount === true,
    channel: row.channel === "verification" ? "verification" : "production",
  };
}

export async function rpcSetRelatedDiagramAiDisposition(
  supabase: SupabaseClient,
  input: {
    stagingId: string;
    submissionId: string;
    disposition: "adopted" | "revised" | "dismissed";
    channel: RelatedDiagramAiChannel;
  },
): Promise<
  | { ok: true; stagingId: string; teacherDisposition: string }
  | { ok: false; kind: string; message: string }
> {
  const { data, error } = await supabase.rpc(
    "set_related_diagram_ai_teacher_disposition",
    {
      p_staging_id: input.stagingId,
      p_related_diagram_submission_id: input.submissionId,
      p_disposition: input.disposition,
      p_channel: input.channel,
    },
  );
  if (error) {
    if (isRelatedDiagramAiMigrationPending(error)) {
      return relatedDiagramAiMigrationPendingResult();
    }
    return { ok: false, kind: "db_error", message: IMPORT_ERROR_MESSAGES.db_error };
  }
  const row = data as Record<string, unknown> | null;
  if (!row || row.ok !== true) {
    const err = typeof row?.error === "string" ? row.error : "db_error";
    return {
      ok: false,
      kind: err,
      message: IMPORT_ERROR_MESSAGES[err] ?? IMPORT_ERROR_MESSAGES.db_error,
    };
  }
  return {
    ok: true,
    stagingId: String(row.stagingId),
    teacherDisposition: String(row.teacherDisposition),
  };
}
