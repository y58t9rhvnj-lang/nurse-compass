import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  parseAdoptedSnapshot,
  parseItemRationales,
  type FinalCategoryKey,
  type FinalFormCategoryKey,
} from "./finalCategoryReview";
import { parseRubricScores } from "./assessmentRubric";
import { parseRelatedDiagramRubricScores } from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import { parseRdItemRationales } from "./finalRelatedDiagramRdAi";

export type FinalCategoryReviewRecord = {
  id: string;
  category: FinalFormCategoryKey;
  studentUserId: string;
  assessmentSubmissionId: string | null;
  unsubmittedMaterialId: string | null;
  rubricScores: ReturnType<typeof parseRubricScores>;
  itemRationales: ReturnType<typeof parseItemRationales>;
  studentItemRationales: ReturnType<typeof parseItemRationales>;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
  adoptedSnapshot: ReturnType<typeof parseAdoptedSnapshot>;
  status: "draft" | "completed";
  returnedAt: string | null;
  returnRevokedAt: string | null;
  updatedAt: string;
};

export type FinalRelatedDiagramReviewRecord = {
  id: string;
  captureId: string | null;
  unsubmittedMaterialId: string | null;
  scores: ReturnType<typeof parseRelatedDiagramRubricScores>;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
  adoptedComments: import("./adoptionFeedback").Comments;
  adoptedLevel: number | null;
  itemRationales: ReturnType<typeof parseRdItemRationales>;
  studentItemRationales: ReturnType<typeof parseRdItemRationales>;
  adoptedRdSnapshot: {
    rubricScores: ReturnType<typeof parseRelatedDiagramRubricScores>;
    itemRationales: ReturnType<typeof parseRdItemRationales>;
    studentItemRationales: ReturnType<typeof parseRdItemRationales>;
  } | null;
  status: "draft" | "completed";
  returnedAt: string | null;
  returnRevokedAt: string | null;
};

function asStatus(v: unknown): "draft" | "completed" {
  return v === "completed" ? "completed" : "draft";
}

export function mapCategoryReview(row: Record<string, unknown>): FinalCategoryReviewRecord {
  return {
    id: String(row.id),
    category: row.category as FinalFormCategoryKey,
    studentUserId: String(row.student_user_id),
    assessmentSubmissionId:
      typeof row.assessment_submission_id === "string" ? row.assessment_submission_id : null,
    unsubmittedMaterialId:
      typeof row.unsubmitted_material_id === "string" ? row.unsubmitted_material_id : null,
    rubricScores: parseRubricScores(row.rubric_scores),
    itemRationales: parseItemRationales(row.item_rationales),
    studentItemRationales: parseItemRationales(row.student_item_rationales),
    overallComment: String(row.overall_comment ?? ""),
    strengthsComment: String(row.strengths_comment ?? ""),
    nextStepsComment: String(row.next_steps_comment ?? ""),
    missingInformationComment: String(row.missing_information_comment ?? ""),
    privateNote: String(row.private_note ?? ""),
    adoptedSnapshot: parseAdoptedSnapshot(row.adopted_snapshot),
    status: asStatus(row.status),
    returnedAt: typeof row.returned_at === "string" ? row.returned_at : null,
    returnRevokedAt: typeof row.return_revoked_at === "string" ? row.return_revoked_at : null,
    updatedAt: String(row.updated_at ?? ""),
  };
}

export function mapRelatedReview(row: Record<string, unknown>): FinalRelatedDiagramReviewRecord {
  return {
    id: String(row.id),
    captureId: typeof row.capture_id === "string" ? row.capture_id : null,
    unsubmittedMaterialId:
      typeof row.unsubmitted_material_id === "string" ? row.unsubmitted_material_id : null,
    scores: parseRelatedDiagramRubricScores(row.rubric_scores),
    overallComment: String(row.overall_comment ?? ""),
    strengthsComment: String(row.strengths_comment ?? ""),
    nextStepsComment: String(row.next_steps_comment ?? ""),
    missingInformationComment: String(row.missing_information_comment ?? ""),
    privateNote: String(row.private_note ?? ""),
    adoptedComments: parseAdoptedSnapshot(row.adopted_snapshot)?.comments ?? {},
    adoptedLevel: typeof row.adopted_level === "number" ? row.adopted_level : null,
    itemRationales: parseRdItemRationales(row.item_rationales),
    studentItemRationales: parseRdItemRationales(row.student_item_rationales),
    adoptedRdSnapshot: row.adopted_snapshot && typeof row.adopted_snapshot === "object"
      ? {
          rubricScores: parseRelatedDiagramRubricScores((row.adopted_snapshot as Record<string, unknown>).rubricScores),
          itemRationales: parseRdItemRationales((row.adopted_snapshot as Record<string, unknown>).itemRationales),
          studentItemRationales: parseRdItemRationales((row.adopted_snapshot as Record<string, unknown>).studentItemRationales),
        }
      : null,
    status: asStatus(row.status),
    returnedAt: typeof row.returned_at === "string" ? row.returned_at : null,
    returnRevokedAt: typeof row.return_revoked_at === "string" ? row.return_revoked_at : null,
  };
}

export async function listFinalCategoryReviewsForMilestone(
  supabase: SupabaseClient,
  organizationId: string,
  milestoneId: string,
): Promise<{ rows: FinalCategoryReviewRecord[]; missingTable: boolean; error: string | null }> {
  const { data, error } = await supabase
    .from("assessment_final_category_reviews")
    .select(
      "id, category, student_user_id, assessment_submission_id, unsubmitted_material_id, rubric_scores, item_rationales, student_item_rationales, overall_comment, strengths_comment, next_steps_comment, missing_information_comment, private_note, adopted_snapshot, status, returned_at, return_revoked_at, updated_at",
    )
    .eq("organization_id", organizationId)
    .eq("assessment_milestone_id", milestoneId);
  if (error) {
    const missing = /does not exist|schema cache/i.test(error.message);
    return { rows: [], missingTable: missing, error: missing ? null : error.message };
  }
  return {
    rows: ((data ?? []) as Array<Record<string, unknown>>).map(mapCategoryReview),
    missingTable: false,
    error: null,
  };
}

export async function listFinalRelatedDiagramReviewsForOrg(
  supabase: SupabaseClient,
  organizationId: string,
): Promise<{ rows: FinalRelatedDiagramReviewRecord[]; error: string | null }> {
  const { data, error } = await supabase
    .from("assessment_final_related_diagram_reviews")
    .select(
      "id, capture_id, unsubmitted_material_id, rubric_scores, item_rationales, student_item_rationales, overall_comment, strengths_comment, next_steps_comment, missing_information_comment, private_note, adopted_level, adopted_snapshot, status, returned_at, return_revoked_at",
    )
    .eq("organization_id", organizationId);
  if (error) {
    const fallback = await supabase
      .from("assessment_final_related_diagram_reviews")
      .select(
        "id, capture_id, rubric_scores, overall_comment, strengths_comment, next_steps_comment, missing_information_comment, private_note, status",
      )
      .eq("organization_id", organizationId);
    if (fallback.error) return { rows: [], error: fallback.error.message };
    return {
      rows: ((fallback.data ?? []) as Array<Record<string, unknown>>).map(mapRelatedReview),
      error: null,
    };
  }
  return {
    rows: ((data ?? []) as Array<Record<string, unknown>>).map(mapRelatedReview),
    error: null,
  };
}

export async function loadStudentFinalCategoryBundle(
  supabase: SupabaseClient,
  input: {
    organizationId: string;
    milestoneId: string;
    studentId: string;
    submissionId: string | null;
    materialId: string | null;
    captureId: string | null;
  },
): Promise<{
  forms: Partial<Record<FinalFormCategoryKey, FinalCategoryReviewRecord>>;
  related: FinalRelatedDiagramReviewRecord | null;
  rdAi: unknown;
  latestAdoptionId: string | null;
  missingTable: boolean;
}> {
  const forms: Partial<Record<FinalFormCategoryKey, FinalCategoryReviewRecord>> = {};
  let query = supabase
    .from("assessment_final_category_reviews")
    .select(
      "id, category, student_user_id, assessment_submission_id, unsubmitted_material_id, rubric_scores, item_rationales, student_item_rationales, overall_comment, strengths_comment, next_steps_comment, missing_information_comment, private_note, adopted_snapshot, status, returned_at, return_revoked_at, updated_at",
    )
    .eq("organization_id", input.organizationId)
    .eq("assessment_milestone_id", input.milestoneId)
    .eq("student_user_id", input.studentId);
  if (input.submissionId) query = query.eq("assessment_submission_id", input.submissionId);
  else if (input.materialId) query = query.eq("unsubmitted_material_id", input.materialId);
  const listed = await query;
  if (listed.error) {
    return { forms, related: null, rdAi: null, latestAdoptionId: null, missingTable: true };
  }
  for (const row of (listed.data ?? []) as Array<Record<string, unknown>>) {
    const mapped = mapCategoryReview(row);
    forms[mapped.category] = mapped;
  }

  let related: FinalRelatedDiagramReviewRecord | null = null;
  if (input.captureId || input.materialId) {
    let rdQuery = supabase
      .from("assessment_final_related_diagram_reviews")
      .select(
        "id, capture_id, unsubmitted_material_id, rubric_scores, item_rationales, student_item_rationales, overall_comment, strengths_comment, next_steps_comment, missing_information_comment, private_note, adopted_level, adopted_snapshot, status, returned_at, return_revoked_at",
      )
      .eq("organization_id", input.organizationId);
    rdQuery = input.captureId
      ? rdQuery.eq("capture_id", input.captureId)
      : rdQuery.eq("unsubmitted_material_id", input.materialId as string);
    const rd = await rdQuery.maybeSingle();
    if (rd.data) related = mapRelatedReview(rd.data as Record<string, unknown>);
    else if (rd.error) {
      let fallbackQuery = supabase
        .from("assessment_final_related_diagram_reviews")
        .select(
          "id, capture_id, unsubmitted_material_id, rubric_scores, overall_comment, strengths_comment, next_steps_comment, missing_information_comment, private_note, adopted_level, adopted_snapshot, status, returned_at, return_revoked_at",
        )
        .eq("organization_id", input.organizationId);
      fallbackQuery = input.captureId
        ? fallbackQuery.eq("capture_id", input.captureId)
        : fallbackQuery.eq("unsubmitted_material_id", input.materialId as string);
      const fallback = await fallbackQuery.maybeSingle();
      if (fallback.data) related = mapRelatedReview(fallback.data as Record<string, unknown>);
    }
  }

  const adoption = await supabase
    .from("assessment_final_combined_ai_adoptions")
    .select("id")
    .eq("organization_id", input.organizationId)
    .eq("assessment_milestone_id", input.milestoneId)
    .eq("student_user_id", input.studentId)
    .is("canceled_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let rdAi: unknown = null;
  const staging = await supabase
    .from("assessment_final_combined_ai_staging")
    .select("id")
    .eq("organization_id", input.organizationId)
    .eq("assessment_milestone_id", input.milestoneId)
    .eq(input.submissionId ? "assessment_submission_id" : "unsubmitted_material_id", input.submissionId ?? input.materialId ?? "")
    .maybeSingle();
  if (typeof staging.data?.id === "string") {
    const rdAiRow = await supabase
      .from("assessment_final_related_diagram_rd_ai")
      .select("normalized_result")
      .eq("organization_id", input.organizationId)
      .eq("staging_id", staging.data.id)
      .maybeSingle();
    rdAi = rdAiRow.data?.normalized_result ?? null;
  }

  return {
    forms,
    related,
    rdAi,
    latestAdoptionId: typeof adoption.data?.id === "string" ? adoption.data.id : null,
    missingTable: false,
  };
}

export type { FinalCategoryKey };
