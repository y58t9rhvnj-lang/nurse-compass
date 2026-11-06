import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isRelatedDiagramAiMigrationPending,
  relatedDiagramAiMigrationPendingResult,
} from "./relatedDiagramAiDb";
import type { RelatedDiagramAiRequestSnapshot } from "./relatedDiagramAiResultValidate";
import type { RelatedDiagramAiChannel } from "./relatedDiagramAiVerification";

export type RelatedDiagramAiRequestInsert = {
  organizationId: string;
  relatedDiagramSubmissionId: string;
  assessmentCycleId: string;
  assessmentMilestoneId: string;
  studentUserId: string;
  submissionNumber: number;
  evaluationRequestId: string;
  packageSchemaVersion: number;
  resultSchemaVersion: number;
  compassPolicyVersion: string;
  rubricVersion: string;
  goldStandardVersion: string | null;
  caseVersion: string | null;
  exportSchemaVersion: number;
  packageHash: string;
  generatedAt: string;
  generatedBy: string;
  expiresAt: string;
  isVerificationAccount: boolean;
  evaluationChannel: RelatedDiagramAiChannel;
};

function mapRequest(r: Record<string, unknown>): RelatedDiagramAiRequestSnapshot {
  const statusRaw = String(r.status ?? "generated");
  const status =
    statusRaw === "used" || statusRaw === "expired" ? statusRaw : "generated";
  return {
    id: String(r.id),
    organizationId: String(r.organization_id),
    relatedDiagramSubmissionId: String(r.related_diagram_submission_id),
    assessmentCycleId: String(r.assessment_cycle_id),
    assessmentMilestoneId: String(r.assessment_milestone_id),
    studentUserId: String(r.student_user_id),
    submissionNumber: Number(r.submission_number),
    evaluationRequestId: String(r.evaluation_request_id),
    packageSchemaVersion: Number(r.package_schema_version),
    resultSchemaVersion: Number(r.result_schema_version),
    compassPolicyVersion: String(r.compass_policy_version),
    rubricVersion: String(r.rubric_version),
    goldStandardVersion:
      typeof r.gold_standard_version === "string" ? r.gold_standard_version : null,
    caseVersion: typeof r.case_version === "string" ? r.case_version : null,
    exportSchemaVersion: Number(r.export_schema_version),
    status,
    expiresAt: String(r.expires_at),
    isVerificationAccount: r.is_verification_account === true,
    evaluationChannel:
      r.evaluation_channel === "verification" ? "verification" : "production",
  };
}

export async function insertRelatedDiagramAiRequest(
  admin: SupabaseClient,
  input: RelatedDiagramAiRequestInsert,
): Promise<
  | { ok: true; row: RelatedDiagramAiRequestSnapshot }
  | { ok: false; kind: string; message: string }
> {
  const { data, error } = await admin
    .from("related_diagram_ai_evaluation_requests")
    .insert({
      organization_id: input.organizationId,
      related_diagram_submission_id: input.relatedDiagramSubmissionId,
      assessment_cycle_id: input.assessmentCycleId,
      assessment_milestone_id: input.assessmentMilestoneId,
      student_user_id: input.studentUserId,
      submission_number: input.submissionNumber,
      evaluation_request_id: input.evaluationRequestId,
      package_schema_version: input.packageSchemaVersion,
      result_schema_version: input.resultSchemaVersion,
      compass_policy_version: input.compassPolicyVersion,
      rubric_version: input.rubricVersion,
      gold_standard_version: input.goldStandardVersion,
      case_version: input.caseVersion,
      export_schema_version: input.exportSchemaVersion,
      package_hash: input.packageHash,
      generated_at: input.generatedAt,
      generated_by: input.generatedBy,
      expires_at: input.expiresAt,
      status: "generated",
      used_at: null,
      is_verification_account: input.isVerificationAccount,
      evaluation_channel: input.evaluationChannel,
    })
    .select("*")
    .maybeSingle();
  if (error) {
    if (isRelatedDiagramAiMigrationPending(error)) {
      return relatedDiagramAiMigrationPendingResult();
    }
    if (error.code === "23505") {
      return {
        ok: false,
        kind: "conflict",
        message: "評価リクエストの記録が競合しました。",
      };
    }
    return {
      ok: false,
      kind: "db_error",
      message: "評価リクエストを記録できませんでした。",
    };
  }
  if (!data) {
    return {
      ok: false,
      kind: "db_error",
      message: "評価リクエストを記録できませんでした。",
    };
  }
  return { ok: true, row: mapRequest(data as Record<string, unknown>) };
}

export async function getRelatedDiagramAiRequestByEvalId(
  supabase: SupabaseClient,
  evaluationRequestId: string,
  organizationId: string,
): Promise<
  | { ok: true; row: RelatedDiagramAiRequestSnapshot | null }
  | { ok: false; kind: string; message: string }
> {
  const { data, error } = await supabase
    .from("related_diagram_ai_evaluation_requests")
    .select("*")
    .eq("evaluation_request_id", evaluationRequestId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (error) {
    if (isRelatedDiagramAiMigrationPending(error)) {
      return relatedDiagramAiMigrationPendingResult();
    }
    return {
      ok: false,
      kind: "db_error",
      message: "評価リクエストを読み込めませんでした。",
    };
  }
  if (!data) return { ok: true, row: null };
  return { ok: true, row: mapRequest(data as Record<string, unknown>) };
}

export async function markRelatedDiagramAiRequestUsed(
  admin: SupabaseClient,
  input: { requestId: string; usedAt: string },
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { error } = await admin
    .from("related_diagram_ai_evaluation_requests")
    .update({ status: "used", used_at: input.usedAt })
    .eq("id", input.requestId)
    .eq("status", "generated");
  if (error) {
    return { ok: false, message: "リクエスト状態を更新できませんでした。" };
  }
  return { ok: true };
}
