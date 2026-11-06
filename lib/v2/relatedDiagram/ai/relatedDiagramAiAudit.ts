import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import type { RelatedDiagramAiChannel } from "./relatedDiagramAiVerification";

export async function writeRelatedDiagramAiAuditLog(
  admin: SupabaseClient,
  input: {
    organizationId: string;
    actorUserId: string;
    actorLoginId: string;
    actorRole: "teacher" | "admin" | "system";
    action: string;
    relatedDiagramSubmissionId?: string | null;
    stagingId?: string | null;
    requestId?: string | null;
    evaluationRequestId?: string | null;
    resultHash?: string | null;
    isVerificationAccount?: boolean | null;
    evaluationChannel?: RelatedDiagramAiChannel | null;
    summary: string;
    metadata?: Record<string, unknown>;
  },
): Promise<{ ok: true } | { ok: false }> {
  const { error } = await admin
    .from("related_diagram_ai_evaluation_audit_logs")
    .insert({
      organization_id: input.organizationId,
      actor_user_id: input.actorUserId,
      actor_login_id: input.actorLoginId,
      actor_role: input.actorRole,
      action: input.action,
      related_diagram_submission_id: input.relatedDiagramSubmissionId ?? null,
      staging_id: input.stagingId ?? null,
      request_id: input.requestId ?? null,
      evaluation_request_id: input.evaluationRequestId ?? null,
      result_hash: input.resultHash ?? null,
      is_verification_account: input.isVerificationAccount ?? null,
      evaluation_channel: input.evaluationChannel ?? null,
      summary: input.summary,
      metadata: input.metadata ?? {},
    });
  if (error) return { ok: false };
  return { ok: true };
}
