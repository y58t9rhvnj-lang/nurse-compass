"use server";

import { isSupabaseConfigured } from "@/lib/v2/env";
import { getCurrentProfile } from "@/lib/v2/auth/currentUser";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import { getRelatedDiagramSubmission } from "@/lib/v2/relatedDiagram/relatedDiagramSubmissionRepository";
import { findActiveRelatedDiagramAiStaging } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiStagingRepository";
import { RELATED_DIAGRAM_AI_ADOPT_KEYS } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiAdoptionPlan";

export async function getRelatedDiagramAiCandidateAction(input: {
  submissionId: string;
}) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, kind: "not_configured", message: "backend not configured" };
  }
  const profile = await getCurrentProfile();
  if (
    !profile ||
    !profile.isActive ||
    (profile.role !== "teacher" && profile.role !== "admin")
  ) {
    return { ok: false as const, kind: "unauthorized", message: "teacher login required" };
  }
  const supabase = await createServerSupabaseClient();
  const sub = await getRelatedDiagramSubmission(
    supabase,
    profile.organizationId,
    input.submissionId,
  );
  if (sub.error || !sub.row) {
    return { ok: false as const, kind: "not_found", message: "提出が見つかりません。" };
  }
  const staging = await findActiveRelatedDiagramAiStaging(
    supabase,
    profile.organizationId,
    input.submissionId,
  );
  if (!staging.ok) return staging;
  if (!staging.row || !staging.row.normalized) {
    return { ok: true as const, candidate: null, actorRole: profile.role };
  }

  const result = staging.row.normalized;

  return {
    ok: true as const,
    actorRole: profile.role,
    candidate: {
      stagingId: staging.row.id,
      evaluationRequestId: staging.row.evaluationRequestId,
      relatedDiagramSubmissionId: staging.row.relatedDiagramSubmissionId,
      submissionNumber: staging.row.submissionNumber,
      importedAt: staging.row.importedAt,
      validationStatus: staging.row.validationStatus,
      isVerificationAccount: staging.row.isVerificationAccount,
      evaluationChannel: staging.row.evaluationChannel,
      rubricVersion: staging.row.rubricVersion,
      goldStandardVersion: staging.row.goldStandardVersion,
      items: result.items.map((item) => ({
        rubricKey: item.rubricKey,
        score: item.score,
        rationale: item.rationale,
        citations: item.citations,
        missingSource: item.missingSource,
      })),
      overallLevel: result.overallLevel,
      overallRationale: result.overallRationale,
      confidence: result.confidence,
      aiReviewStatus: result.aiReviewStatus,
      teacherSummary: result.teacherSummary,
      teacherDisposition: staging.row.teacherDisposition,
      dimensionFindings: result.dimensionFindings,
      reviewPoints: result.reviewPoints,
      diagnosticTotal: result.diagnosticTotal,
      studentFeedbackDraft: result.studentFeedbackDraft,
      teacherObservation: result.teacherObservation,
      uncertaintyNotes: result.uncertaintyNotes,
      inventedPatientFactsDeclared: result.inventedPatientFactsDeclared,
      scores: result.scores,
      adoptKeys: RELATED_DIAGRAM_AI_ADOPT_KEYS,
    },
  };
}
