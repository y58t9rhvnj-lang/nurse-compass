"use server";

import { createHash, randomUUID } from "crypto";
import { getCurrentProfile } from "@/lib/v2/auth/currentUser";
import { isSupabaseConfigured } from "@/lib/v2/env";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import {
  FINAL_RELATED_DIAGRAM_FIDELITY_LABEL,
  FINAL_RELATED_DIAGRAM_LINK_LABEL,
  FINAL_RELATED_DIAGRAM_STATE_LABEL,
  type FinalRelatedDiagramFidelity,
  type FinalRelatedDiagramLinkStatus,
  type FinalRelatedDiagramState,
} from "@/lib/v2/assessment/finalRelatedDiagramCapture";
import {
  sanitizeRelatedDiagramComment,
  validateRelatedDiagramReviewComplete,
  validateRelatedDiagramRubricInput,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import { buildRelatedDiagramAiCitationIndex } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiCitation";
import { validateRelatedDiagramAiResult } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiResultValidate";
import { buildRelatedDiagramAiMaterials } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiMaterials";
import { externalizeRelatedDiagramAiPackage } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiBlindPackage";
import {
  buildRelatedDiagramAiPackage,
  resolveRelatedDiagramAiGoldRef,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiPackage";
import {
  RELATED_DIAGRAM_AI_EXPORT_SCHEMA_VERSION,
  RELATED_DIAGRAM_AI_KNOWN_CASE_VERSION,
  RELATED_DIAGRAM_AI_KNOWN_GOLD_STANDARD_VERSION,
  RELATED_DIAGRAM_AI_PACKAGE_SCHEMA_VERSION,
  RELATED_DIAGRAM_AI_POLICY_VERSION,
  RELATED_DIAGRAM_AI_RESULT_SCHEMA_VERSION,
  RELATED_DIAGRAM_AI_RUBRIC_VERSION,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVersions";
import { getPatientAGoldStandardV1OrNull } from "@/lib/gold/patientA/goldStandardV1";
import { patientIdForCaseId } from "@/lib/v2/notebook/caseId";

async function requireTeacher() {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, message: "backend not configured" };
  }
  const profile = await getCurrentProfile();
  if (!profile || !profile.isActive || (profile.role !== "teacher" && profile.role !== "admin")) {
    return { ok: false as const, message: "教員としてログインしてください。" };
  }
  const supabase = await createServerSupabaseClient();
  return { ok: true as const, profile, supabase };
}

export async function previewFinalRelatedDiagramCaptureAction(milestoneId: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const { data, error } = await ctx.supabase.rpc(
    "preview_final_related_diagram_capture",
    { p_milestone_id: milestoneId },
  );
  if (error) return { ok: false as const, message: "集計を読み込めませんでした。" };
  const row = data as Record<string, unknown> | null;
  if (!row || row.ok !== true) {
    return { ok: false as const, message: "この課題の関連図は集計できません。" };
  }
  return { ok: true as const, preview: row };
}

export async function getFinalRelatedDiagramForSubmissionAction(submissionId: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const { data: capture, error } = await ctx.supabase
    .from("assessment_final_related_diagram_captures")
    .select(
      "id, assessment_submission_id, diagram_state, fidelity, cycle_match, saved_after_submission, saved_after_deadline, diagram_saved_at, captured_at, related_diagram_version, diagram_snapshot, knowledge_snapshot",
    )
    .eq("assessment_submission_id", submissionId)
    .eq("organization_id", ctx.profile.organizationId)
    .maybeSingle();
  if (error) return { ok: false as const, message: "関連図の固定を読み込めませんでした。" };
  if (!capture) {
    const classified = await ctx.supabase.rpc(
      "classify_final_related_diagram_for_submission",
      { p_submission_id: submissionId },
    );
    const row = classified.data as Record<string, unknown> | null;
    if (classified.error || !row || row.ok !== true) {
      return { ok: false as const, message: "関連図の状態を読み込めませんでした。" };
    }
    const link = String(row.link ?? "ambiguous") as FinalRelatedDiagramLinkStatus;
    const state =
      typeof row.diagramState === "string"
        ? (row.diagramState as FinalRelatedDiagramState)
        : null;
    const fidelity =
      typeof row.fidelity === "string"
        ? (row.fidelity as FinalRelatedDiagramFidelity)
        : null;
    return {
      ok: true as const,
      captured: false as const,
      link,
      state,
      stateLabel: state
        ? FINAL_RELATED_DIAGRAM_STATE_LABEL[state]
        : (FINAL_RELATED_DIAGRAM_LINK_LABEL[link] ?? "紐付け要確認"),
      fidelity,
      fidelityLabel: fidelity
        ? FINAL_RELATED_DIAGRAM_FIDELITY_LABEL[fidelity]
        : link === "not_saved"
          ? "保存済みの関連図はありません。点数は付けません。"
          : "紐付け先を一意に決められないため、固定していません。",
      cycleMatch: typeof row.cycleMatch === "string" ? row.cycleMatch : null,
      savedAfterSubmission: row.savedAfterSubmission === true,
      savedAfterDeadline: row.savedAfterDeadline === true,
    };
  }
  const state = capture.diagram_state as FinalRelatedDiagramState;
  const fidelity = capture.fidelity as FinalRelatedDiagramFidelity;
  const { data: review } = await ctx.supabase
    .from("assessment_final_related_diagram_reviews")
    .select(
      "rubric_scores, overall_comment, strengths_comment, next_steps_comment, missing_information_comment, private_note, status",
    )
    .eq("capture_id", capture.id)
    .maybeSingle();
  const { data: staging } = await ctx.supabase
    .from("assessment_final_related_diagram_ai_staging")
    .select("normalized_result_json, imported_at")
    .eq("capture_id", capture.id)
    .order("imported_at", { ascending: false })
    .limit(1);
  return {
    ok: true as const,
    captured: true as const,
    captureId: capture.id as string,
    state,
    stateLabel: FINAL_RELATED_DIAGRAM_STATE_LABEL[state] ?? state,
    fidelity,
    fidelityLabel: FINAL_RELATED_DIAGRAM_FIDELITY_LABEL[fidelity] ?? fidelity,
    cycleMatch: capture.cycle_match as string,
    savedAfterSubmission: capture.saved_after_submission === true,
    savedAfterDeadline: capture.saved_after_deadline === true,
    diagramSavedAt: capture.diagram_saved_at as string,
    capturedAt: capture.captured_at as string,
    relatedDiagramVersion: capture.related_diagram_version as number,
    diagramSnapshot: capture.diagram_snapshot,
    knowledgeSnapshot: capture.knowledge_snapshot,
    review: review ?? null,
    ai: staging?.[0] ?? null,
  };
}

export async function captureFinalRelatedDiagramAction(submissionId: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const { data, error } = await ctx.supabase.rpc(
    "capture_final_related_diagram_for_submission",
    {
      p_submission_id: submissionId,
      p_client_operation_id: randomUUID(),
    },
  );
  if (error) return { ok: false as const, message: "関連図を固定できませんでした。" };
  const row = data as Record<string, unknown> | null;
  if (!row || row.ok !== true) {
    const code = String(row?.error ?? "");
    if (code === "diagram_not_saved") {
      return { ok: false as const, message: "保存済みの関連図がありません。点数は付けません。" };
    }
    if (code === "ambiguous" || code === "cycle_conflict") {
      return { ok: false as const, message: "紐付け先を一意に決められないため、固定していません。" };
    }
    if (code === "not_final") {
      return { ok: false as const, message: "最終提出以外には固定しません。" };
    }
    return { ok: false as const, message: "関連図を固定できませんでした。" };
  }
  return { ok: true as const, alreadyCaptured: row.alreadyCaptured === true };
}

export async function saveFinalRelatedDiagramReviewAction(input: {
  captureId: string;
  scores: unknown;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
  complete: boolean;
}) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  if (ctx.profile.role !== "teacher") {
    return { ok: false as const, message: "評価の保存は教員のみです。" };
  }
  const parsed = validateRelatedDiagramRubricInput(input.scores);
  if (!parsed.ok) return { ok: false as const, message: parsed.message };
  if (input.complete) {
    const gate = validateRelatedDiagramReviewComplete(parsed.scores);
    if (!gate.ok) return { ok: false as const, message: gate.message };
  }
  const { data, error } = await ctx.supabase.rpc("save_final_related_diagram_review", {
    p_capture_id: input.captureId,
    p_rubric_scores: parsed.scores,
    p_overall_comment: sanitizeRelatedDiagramComment(input.overallComment),
    p_strengths_comment: sanitizeRelatedDiagramComment(input.strengthsComment),
    p_next_steps_comment: sanitizeRelatedDiagramComment(input.nextStepsComment),
    p_missing_information_comment: sanitizeRelatedDiagramComment(input.missingInformationComment),
    p_private_note: sanitizeRelatedDiagramComment(input.privateNote),
    p_status: input.complete ? "completed" : "draft",
  });
  if (error) return { ok: false as const, message: "評価を保存できませんでした。" };
  const row = data as Record<string, unknown> | null;
  if (!row || row.ok !== true) {
    return { ok: false as const, message: "評価を保存できませんでした。" };
  }
  return { ok: true as const };
}

export async function importFinalRelatedDiagramAiAction(input: {
  captureId: string;
  source: string;
}) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const captureRow = await ctx.supabase
    .from("assessment_final_related_diagram_captures")
    .select(
      "id, assessment_submission_id, assessment_milestone_id, assessment_cycle_id, organization_id, student_user_id, case_id, diagram_snapshot, knowledge_snapshot",
    )
    .eq("id", input.captureId)
    .eq("organization_id", ctx.profile.organizationId)
    .maybeSingle();
  const cap = captureRow.data;
  if (!cap) return { ok: false as const, message: "固定された関連図がありません。" };
  const sub = await ctx.supabase
    .from("assessment_submissions")
    .select("snapshot, submission_number")
    .eq("id", cap.assessment_submission_id)
    .maybeSingle();
  const form3 = (sub.data?.snapshot as { form3?: unknown } | null)?.form3 ?? null;
  const goldVersions = goldVersionsForCase(String(cap.case_id ?? ""));
  const validated = validateRelatedDiagramAiResult({
    source: input.source,
    actorOrganizationId: ctx.profile.organizationId,
    requestLookup: "found",
    request: {
      id: cap.id,
      organizationId: cap.organization_id,
      relatedDiagramSubmissionId: cap.id,
      assessmentCycleId: cap.assessment_cycle_id,
      assessmentMilestoneId: cap.assessment_milestone_id,
      studentUserId: cap.student_user_id,
      submissionNumber: Number(sub.data?.submission_number ?? 1),
      evaluationRequestId: cap.id,
      packageSchemaVersion: RELATED_DIAGRAM_AI_PACKAGE_SCHEMA_VERSION,
      resultSchemaVersion: RELATED_DIAGRAM_AI_RESULT_SCHEMA_VERSION,
      compassPolicyVersion: RELATED_DIAGRAM_AI_POLICY_VERSION,
      rubricVersion: RELATED_DIAGRAM_AI_RUBRIC_VERSION,
      goldStandardVersion: goldVersions.goldStandardVersion,
      caseVersion: goldVersions.caseVersion,
      exportSchemaVersion: RELATED_DIAGRAM_AI_EXPORT_SCHEMA_VERSION,
      status: "generated",
      expiresAt: new Date(Date.now() + 86400000).toISOString(),
      isVerificationAccount: false,
      evaluationChannel: "production",
    },
    citationIndex: buildRelatedDiagramAiCitationIndex({
      diagramSnapshot: cap.diagram_snapshot,
      form3Snapshot: form3,
      knowledgeSnapshot: cap.knowledge_snapshot,
    }),
  });
  if (!validated.normalized || validated.validationStatus === "invalid") {
    return {
      ok: false as const,
      message: validated.errors[0]?.message ?? "AI評価の形式を確認できませんでした。",
    };
  }
  const hash = createHash("sha256").update(input.source).digest("hex");
  const { data, error } = await ctx.supabase.rpc(
    "import_final_related_diagram_ai_judgment",
    {
      p_capture_id: input.captureId,
      p_raw: validated.raw,
      p_normalized: validated.normalized,
      p_result_hash: hash,
    },
  );
  if (error || !(data as { ok?: boolean } | null)?.ok) {
    return { ok: false as const, message: "AI評価を保存できませんでした。" };
  }
  return { ok: true as const };
}

function goldVersionsForCase(caseId: string): {
  goldStandardVersion: typeof RELATED_DIAGRAM_AI_KNOWN_GOLD_STANDARD_VERSION | null;
  caseVersion: typeof RELATED_DIAGRAM_AI_KNOWN_CASE_VERSION | null;
} {
  const patientId = patientIdForCaseId(caseId);
  const gold =
    patientId === "A" ? getPatientAGoldStandardV1OrNull() : null;
  const ref = resolveRelatedDiagramAiGoldRef({ patientId, goldDocument: gold });
  return {
    goldStandardVersion: ref.version,
    caseVersion: ref.caseVersion,
  };
}

export async function exportFinalRelatedDiagramAiPackageAction(captureId: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const captureRow = await ctx.supabase
    .from("assessment_final_related_diagram_captures")
    .select(
      "id, assessment_submission_id, assessment_milestone_id, assessment_cycle_id, student_user_id, case_id, diagram_snapshot, knowledge_snapshot",
    )
    .eq("id", captureId)
    .eq("organization_id", ctx.profile.organizationId)
    .maybeSingle();
  const cap = captureRow.data;
  if (!cap) return { ok: false as const, message: "固定された関連図がありません。" };
  const sub = await ctx.supabase
    .from("assessment_submissions")
    .select("snapshot, source_versions, submission_number")
    .eq("id", cap.assessment_submission_id)
    .maybeSingle();
  const snapshot = sub.data?.snapshot as { form3?: unknown } | null;
  const materials = buildRelatedDiagramAiMaterials({
    diagramSnapshot: cap.diagram_snapshot,
    form3Snapshot: snapshot?.form3 ?? null,
    knowledgeSnapshot: cap.knowledge_snapshot,
    sourceVersions: sub.data?.source_versions ?? null,
    diagramSource: "latest_saved",
  });
  if (!materials.ok) {
    return { ok: false as const, message: "固定した関連図から評価資料を作れませんでした。" };
  }
  const patientId = patientIdForCaseId(String(cap.case_id ?? ""));
  const goldDocument = patientId === "A" ? getPatientAGoldStandardV1OrNull() : null;
  const gold = resolveRelatedDiagramAiGoldRef({ patientId, goldDocument });
  const generatedAt = new Date().toISOString();
  const pkg = externalizeRelatedDiagramAiPackage(
    buildRelatedDiagramAiPackage({
      identity: {
        evaluationRequestId: cap.id,
        assessmentMilestoneId: String(cap.assessment_milestone_id),
        relatedDiagramSubmissionId: cap.id,
        submissionNumber: Number(sub.data?.submission_number ?? 1),
        caseId: String(cap.case_id ?? ""),
        patientId,
        channel: "production",
        isVerificationAccount: false,
        generatedAt,
        generatedByRole: ctx.profile.role === "admin" ? "admin" : "teacher",
      },
      materials: materials.materials,
      gold,
      diagramSource: "latest_saved",
    }),
  );
  const noted = await ctx.supabase.rpc("note_final_related_diagram_ai_export", {
    p_capture_id: captureId,
  });
  if (noted.error || !(noted.data as { ok?: boolean } | null)?.ok) {
    return { ok: false as const, message: "評価資料の記録を残せなかったため、書き出していません。" };
  }
  return {
    ok: true as const,
    filename: `final-rd-ai-package-${generatedAt.slice(0, 10)}.json`,
    body: JSON.stringify(pkg, null, 2),
  };
}
