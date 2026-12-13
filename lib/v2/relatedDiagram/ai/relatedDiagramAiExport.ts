/**
 * Related-diagram individual AI package export.
 */

import { randomUUID } from "crypto";
import { sha256HexOfCanonicalJson } from "@/lib/v2/assessment/aiEvaluationResultHash";
import { patientIdForCaseId } from "@/lib/v2/notebook/caseId";
import type { AppProfile } from "@/lib/v2/auth/currentUser";
import type { GoldStandardDocument } from "@/lib/gold/types";
import type { RelatedDiagramSubmissionRow } from "@/lib/v2/relatedDiagram/relatedDiagramSubmissionRepository";
import { externalizeRelatedDiagramAiPackage } from "./relatedDiagramAiBlindPackage";
import { buildRelatedDiagramAiMaterials } from "./relatedDiagramAiMaterials";
import {
  buildRelatedDiagramAiPackage,
  resolveRelatedDiagramAiGoldRef,
} from "./relatedDiagramAiPackage";
import { insertRelatedDiagramAiRequest } from "./relatedDiagramAiRequestRepository";
import type { RelatedDiagramAiChannel } from "./relatedDiagramAiVerification";
import {
  RELATED_DIAGRAM_AI_EXPORT_SCHEMA_VERSION,
  RELATED_DIAGRAM_AI_PACKAGE_SCHEMA_VERSION,
  RELATED_DIAGRAM_AI_POLICY_VERSION,
  RELATED_DIAGRAM_AI_REQUEST_TTL_DAYS,
  RELATED_DIAGRAM_AI_RESULT_SCHEMA_VERSION,
  RELATED_DIAGRAM_AI_RUBRIC_VERSION,
} from "./relatedDiagramAiVersions";
import type { SupabaseClient } from "@supabase/supabase-js";

export function buildRelatedDiagramAiPackageForSubmission(input: {
  submission: RelatedDiagramSubmissionRow;
  evaluationRequestId: string;
  generatedAt: string;
  generatedByRole: "teacher" | "admin";
  channel: RelatedDiagramAiChannel;
  isVerificationAccount: boolean;
  goldDocument: GoldStandardDocument | null;
}) {
  const materials = buildRelatedDiagramAiMaterials({
    diagramSnapshot: input.submission.diagramSnapshot,
    form3Snapshot: input.submission.form3Snapshot,
    knowledgeSnapshot: input.submission.knowledgeSnapshot,
    sourceVersions: input.submission.sourceVersions,
  });
  if (!materials.ok) return materials;

  const patientId = patientIdForCaseId(input.submission.caseId);
  const gold = resolveRelatedDiagramAiGoldRef({
    patientId,
    goldDocument: input.goldDocument,
  });
  const pkg = externalizeRelatedDiagramAiPackage(
    buildRelatedDiagramAiPackage({
      identity: {
        evaluationRequestId: input.evaluationRequestId,
        assessmentMilestoneId: input.submission.assessmentMilestoneId ?? "",
        relatedDiagramSubmissionId: input.submission.id,
        submissionNumber: input.submission.submissionNumber,
        caseId: input.submission.caseId,
        patientId,
        channel: input.channel,
        isVerificationAccount: input.isVerificationAccount,
        generatedAt: input.generatedAt,
        generatedByRole: input.generatedByRole,
      },
      materials: materials.materials,
      gold,
    }),
  );
  return {
    ok: true as const,
    package: pkg,
    materials: materials.materials,
    gold: {
      available: false,
      version: null,
      caseVersion: null,
      document: null,
    },
    packageHash: sha256HexOfCanonicalJson(pkg),
  };
}

export async function exportRelatedDiagramAiPackage(input: {
  admin: SupabaseClient;
  profile: AppProfile;
  submission: RelatedDiagramSubmissionRow;
  channel: RelatedDiagramAiChannel;
  isVerificationAccount: boolean;
  goldDocument: GoldStandardDocument | null;
}): Promise<
  | {
      ok: true;
      filename: string;
      contentType: string;
      body: string;
      evaluationRequestId: string;
      includedArtifacts: string[];
      isVerificationAccount: boolean;
      channel: RelatedDiagramAiChannel;
      goldStandardVersion: string | null;
    }
  | { ok: false; kind: string; message: string }
> {
  if (!input.submission.assessmentMilestoneId || !input.submission.assessmentCycleId) {
    return {
      ok: false,
      kind: "validation",
      message: "この提出は課題に紐づいていないためエクスポートできません。",
    };
  }

  const evaluationRequestId = randomUUID();
  const generatedAt = new Date().toISOString();
  const built = buildRelatedDiagramAiPackageForSubmission({
    submission: input.submission,
    evaluationRequestId,
    generatedAt,
    generatedByRole: input.profile.role === "admin" ? "admin" : "teacher",
    channel: input.channel,
    isVerificationAccount: input.isVerificationAccount,
    goldDocument: input.goldDocument,
  });
  if (!built.ok) return built;

  const expires = new Date(generatedAt);
  expires.setUTCDate(expires.getUTCDate() + RELATED_DIAGRAM_AI_REQUEST_TTL_DAYS);

  const recorded = await insertRelatedDiagramAiRequest(input.admin, {
    organizationId: input.profile.organizationId,
    relatedDiagramSubmissionId: input.submission.id,
    assessmentCycleId: input.submission.assessmentCycleId,
    assessmentMilestoneId: input.submission.assessmentMilestoneId,
    studentUserId: input.submission.studentUserId,
    submissionNumber: input.submission.submissionNumber,
    evaluationRequestId,
    packageSchemaVersion: RELATED_DIAGRAM_AI_PACKAGE_SCHEMA_VERSION,
    resultSchemaVersion: RELATED_DIAGRAM_AI_RESULT_SCHEMA_VERSION,
    compassPolicyVersion: RELATED_DIAGRAM_AI_POLICY_VERSION,
    rubricVersion: RELATED_DIAGRAM_AI_RUBRIC_VERSION,
    goldStandardVersion: built.gold.version,
    caseVersion: built.gold.caseVersion,
    exportSchemaVersion: RELATED_DIAGRAM_AI_EXPORT_SCHEMA_VERSION,
    packageHash: built.packageHash,
    generatedAt,
    generatedBy: input.profile.id,
    expiresAt: expires.toISOString(),
    isVerificationAccount: input.isVerificationAccount,
    evaluationChannel: input.channel,
  });
  if (!recorded.ok) return recorded;

  const stamp = generatedAt.slice(0, 10);
  const suffix = input.channel === "verification" ? "verification" : "production";
  return {
    ok: true,
    filename: `rd-ai-eval-package-${suffix}-${stamp}.json`,
    contentType: "application/json; charset=utf-8",
    body: JSON.stringify(built.package, null, 2),
    evaluationRequestId,
    includedArtifacts: built.materials.includedArtifacts,
    isVerificationAccount: input.isVerificationAccount,
    channel: input.channel,
    goldStandardVersion: built.gold.version,
  };
}
