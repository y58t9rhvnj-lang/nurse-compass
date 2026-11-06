"use server";

import { isSupabaseConfigured } from "@/lib/v2/env";
import { isServiceRoleConfigured } from "@/lib/v2/env.server";
import { getCurrentProfile } from "@/lib/v2/auth/currentUser";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import { createAdminSupabaseClient } from "@/lib/v2/supabase/adminClient";
import { getTeacherMilestoneMeta, getTeacherStudentProfile } from "@/lib/v2/assessment/teacherReviewRepository";
import { getPatientAGoldStandardV1OrNull } from "@/lib/gold/patientA/goldStandardV1";
import { patientIdForCaseId } from "@/lib/v2/notebook/caseId";
import { getRelatedDiagramSubmission } from "@/lib/v2/relatedDiagram/relatedDiagramSubmissionRepository";
import { writeRelatedDiagramAiAuditLog } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiAudit";
import { exportRelatedDiagramAiPackage } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiExport";
import { buildRelatedDiagramAiMaterials } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiMaterials";
import {
  assertRelatedDiagramAiChannelMatch,
  isRelatedDiagramAiChannel,
  relatedDiagramAiChannelForStudent,
  type RelatedDiagramAiChannel,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVerification";

async function loadExportTarget(
  ctx: Extract<Awaited<ReturnType<typeof requireStaff>>, { ok: true }>,
  input: {
    milestoneId: string;
    studentId: string;
    submissionId: string;
    channel: RelatedDiagramAiChannel;
  },
) {
  if (!isRelatedDiagramAiChannel(input.channel)) {
    return { ok: false as const, kind: "validation", message: "経路が不正です。" };
  }
  const meta = await getTeacherMilestoneMeta(
    ctx.supabase,
    ctx.profile.organizationId,
    input.milestoneId,
  );
  if (meta.error || !meta.row) {
    return { ok: false as const, kind: "not_found", message: "課題が見つかりません。" };
  }
  if (meta.row.milestoneType !== "related_diagram") {
    return {
      ok: false as const,
      kind: "validation",
      message: "関連図課題以外では関連図AIエクスポートは使えません。",
    };
  }
  const student = await getTeacherStudentProfile(
    ctx.supabase,
    ctx.profile.organizationId,
    input.studentId,
  );
  if (student.error || !student.row) {
    return { ok: false as const, kind: "not_found", message: "学生が見つかりません。" };
  }
  const isVerification =
    relatedDiagramAiChannelForStudent({
      excludeFromAssessment: student.row.excludeFromAssessment,
      loginId: student.row.loginId,
    }) === "verification";
  const gate = assertRelatedDiagramAiChannelMatch({
    channel: input.channel,
    isVerificationAccount: isVerification,
  });
  if (!gate.ok) return gate;
  const sub = await getRelatedDiagramSubmission(
    ctx.supabase,
    ctx.profile.organizationId,
    input.submissionId,
  );
  if (sub.error || !sub.row) {
    return { ok: false as const, kind: "not_found", message: "提出が見つかりません。" };
  }
  if (
    sub.row.studentUserId !== input.studentId ||
    sub.row.assessmentMilestoneId !== input.milestoneId
  ) {
    return { ok: false as const, kind: "not_found", message: "提出が見つかりません。" };
  }
  return {
    ok: true as const,
    meta: meta.row,
    submission: sub.row,
    isVerification,
  };
}

async function requireStaff() {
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
  return { ok: true as const, supabase, profile };
}

export async function previewRelatedDiagramAiExportAction(input: {
  milestoneId: string;
  studentId: string;
  submissionId: string;
  channel: RelatedDiagramAiChannel;
}) {
  const ctx = await requireStaff();
  if (!ctx.ok) return ctx;
  const loaded = await loadExportTarget(ctx, input);
  if (!loaded.ok) return loaded;
  const materials = buildRelatedDiagramAiMaterials({
    diagramSnapshot: loaded.submission.diagramSnapshot,
    form3Snapshot: loaded.submission.form3Snapshot,
    knowledgeSnapshot: loaded.submission.knowledgeSnapshot,
    sourceVersions: loaded.submission.sourceVersions,
  });
  if (!materials.ok) return materials;
  const gold =
    patientIdForCaseId(loaded.submission.caseId) === "A"
      ? getPatientAGoldStandardV1OrNull()
      : null;
  return {
    ok: true as const,
    milestoneId: loaded.meta.milestoneId,
    milestoneTitle: loaded.meta.title,
    cycleTitle: loaded.meta.cycleTitle,
    submissionId: loaded.submission.id,
    submissionNumber: loaded.submission.submissionNumber,
    channel: input.channel,
    isVerificationAccount: loaded.isVerification,
    includedArtifacts: materials.materials.includedArtifacts,
    limitations: materials.materials.limitations,
    goldStandardVersion: gold ? "patient-a/1" : null,
    form3Missing: materials.materials.limitations.form3Missing,
  };
}

export async function exportRelatedDiagramAiPackageAction(input: {
  milestoneId: string;
  studentId: string;
  submissionId: string;
  channel: RelatedDiagramAiChannel;
}) {
  const ctx = await requireStaff();
  if (!ctx.ok) return ctx;
  if (!isServiceRoleConfigured()) {
    return {
      ok: false as const,
      kind: "not_configured",
      message: "service role が設定されていないためエクスポートできません。",
    };
  }
  const loaded = await loadExportTarget(ctx, input);
  if (!loaded.ok) return loaded;
  const gold =
    patientIdForCaseId(loaded.submission.caseId) === "A"
      ? getPatientAGoldStandardV1OrNull()
      : null;
  const admin = createAdminSupabaseClient();
  const exported = await exportRelatedDiagramAiPackage({
    admin,
    profile: ctx.profile,
    submission: loaded.submission,
    channel: input.channel,
    isVerificationAccount: loaded.isVerification,
    goldDocument: gold,
  });
  if (!exported.ok) return exported;

  const audit = await writeRelatedDiagramAiAuditLog(admin, {
    organizationId: ctx.profile.organizationId,
    actorUserId: ctx.profile.id,
    actorLoginId: ctx.profile.loginId,
    actorRole: ctx.profile.role === "admin" ? "admin" : "teacher",
    action: "related_diagram.ai_eval.export",
    relatedDiagramSubmissionId: loaded.submission.id,
    evaluationRequestId: exported.evaluationRequestId,
    isVerificationAccount: exported.isVerificationAccount,
    evaluationChannel: exported.channel,
    summary: `関連図AI Package 個別エクスポート（${exported.channel}）`,
    metadata: {
      included_artifacts: exported.includedArtifacts,
      gold_standard_version: exported.goldStandardVersion,
    },
  });

  return {
    ok: true as const,
    filename: exported.filename,
    contentType: exported.contentType,
    body: exported.body,
    evaluationRequestId: exported.evaluationRequestId,
    includedArtifacts: exported.includedArtifacts,
    channel: exported.channel,
    isVerificationAccount: exported.isVerificationAccount,
    auditLogged: audit.ok,
  };
}
