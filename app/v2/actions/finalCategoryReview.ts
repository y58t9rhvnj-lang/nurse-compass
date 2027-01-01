"use server";

import { adoptionFeedback } from "@/lib/v2/assessment/adoptionFeedback";
import { isSupabaseConfigured } from "@/lib/v2/env";
import { getCurrentProfile, type AppProfile } from "@/lib/v2/auth/currentUser";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import {
  parseItemRationales,
  studentVisibleFormCategory,
  studentVisibleRelatedDiagramCategory,
  type FinalCategoryKey,
  type FinalFormCategoryKey,
} from "@/lib/v2/assessment/finalCategoryReview";
import {
  parseRubricScores,
  sanitizeComment,
  validateRubricScoresInput,
} from "@/lib/v2/assessment/assessmentRubric";
import {
  parseRelatedDiagramRubricScores,
  sanitizeRelatedDiagramComment,
  validateRelatedDiagramReviewComplete,
  validateRelatedDiagramRubricInput,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import {
  listFinalCategoryReviewsForMilestone,
  listFinalRelatedDiagramReviewsForOrg,
  loadStudentFinalCategoryBundle,
} from "@/lib/v2/assessment/finalCategoryReviewRepository";
import { buildCombinedAiStudentView } from "@/lib/v2/assessment/finalCombinedAiStudentView";
import {
  categoryProgressStatus,
  FINAL_CATEGORY_KEYS,
  type FinalCategoryProgressStatus,
} from "@/lib/v2/assessment/finalCategoryReview";
import type { AssessmentRubricKey } from "@/lib/v2/assessment/assessmentRubric";
import type { SupabaseClient } from "@supabase/supabase-js";

type TeacherContext =
  | { ok: true; supabase: SupabaseClient; profile: AppProfile }
  | { ok: false; kind: string; message: string };

async function requireTeacher(): Promise<TeacherContext> {
  if (!isSupabaseConfigured()) {
    return { ok: false, kind: "not_configured", message: "backend not configured" };
  }
  const profile = await getCurrentProfile();
  if (!profile || !profile.isActive || profile.role !== "teacher") {
    return { ok: false, kind: "teacher_only", message: "教員のみ操作できます。" };
  }
  return { ok: true, supabase: await createServerSupabaseClient(), profile };
}

async function requireStudent() {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, kind: "not_configured", message: "backend not configured" };
  }
  const profile = await getCurrentProfile();
  if (!profile || !profile.isActive || profile.role !== "student") {
    return { ok: false as const, kind: "unauthorized", message: "student login required" };
  }
  return { ok: true as const, supabase: await createServerSupabaseClient(), profile };
}

function rpcError(data: unknown, fallback: string): string | null {
  const row = data as { ok?: boolean; error?: string } | null;
  if (row?.ok === true) return null;
  return fallback;
}

export async function getFinalCategoryReviewBundleAction(input: {
  milestoneId: string;
  studentId: string;
  submissionId: string | null;
  materialId: string | null;
}) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;

  let captureId: string | null = null;
  if (input.submissionId) {
    const capture = await ctx.supabase
      .from("assessment_final_related_diagram_captures")
      .select("id")
      .eq("organization_id", ctx.profile.organizationId)
      .eq("assessment_submission_id", input.submissionId)
      .maybeSingle();
    captureId = typeof capture.data?.id === "string" ? capture.data.id : null;
  }

  const bundle = await loadStudentFinalCategoryBundle(ctx.supabase, {
    organizationId: ctx.profile.organizationId,
    milestoneId: input.milestoneId,
    studentId: input.studentId,
    submissionId: input.submissionId,
    materialId: input.materialId,
    captureId,
  });
  return { ok: true as const, captureId, ...bundle };
}

export async function saveFinalCategoryReviewAction(input: {
  milestoneId: string;
  studentId: string;
  category: FinalFormCategoryKey;
  submissionId: string | null;
  materialId: string | null;
  rubricScores: unknown;
  itemRationales: unknown;
  studentItemRationales?: unknown;
  overallComment: unknown;
  strengthsComment: unknown;
  nextStepsComment: unknown;
  missingInformationComment: unknown;
  privateNote: unknown;
  complete: boolean;
}) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const scores = validateRubricScoresInput(input.rubricScores);
  if (!scores.ok) return { ok: false as const, message: scores.message };
  const { data, error } = await ctx.supabase.rpc("save_final_category_review", {
    p_milestone_id: input.milestoneId,
    p_student_id: input.studentId,
    p_category: input.category,
    p_submission_id: input.submissionId,
    p_material_id: input.materialId,
    p_rubric_scores: scores.scores,
    p_item_rationales: parseItemRationales(input.itemRationales),
    p_student_item_rationales: parseItemRationales(input.studentItemRationales),
    p_overall_comment: sanitizeComment(input.overallComment),
    p_strengths_comment: sanitizeComment(input.strengthsComment),
    p_next_steps_comment: sanitizeComment(input.nextStepsComment),
    p_missing_information_comment: sanitizeComment(input.missingInformationComment),
    p_private_note: sanitizeComment(input.privateNote),
    p_status: input.complete ? "completed" : "draft",
  });
  if (error || rpcError(data, "保存できませんでした。")) {
    return { ok: false as const, message: "区分評価を保存できませんでした。" };
  }
  return { ok: true as const, reviewId: String((data as { reviewId?: string }).reviewId ?? "") };
}

export async function saveFinalRelatedDiagramCategoryAction(input: {
  captureId: string | null;
  materialId: string | null;
  scores: unknown;
  overallComment: unknown;
  strengthsComment: unknown;
  nextStepsComment: unknown;
  missingInformationComment: unknown;
  privateNote: unknown;
  complete: boolean;
  itemRationales?: unknown;
  studentItemRationales?: unknown;
}) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const parsed = validateRelatedDiagramRubricInput(input.scores);
  if (!parsed.ok) return { ok: false as const, message: parsed.message };
  if (input.complete) {
    const gate = validateRelatedDiagramReviewComplete(parsed.scores);
    if (!gate.ok) return { ok: false as const, message: gate.message };
  }
  const { parseRdItemRationales } = await import("@/lib/v2/assessment/finalRelatedDiagramRdAi");
  const { data, error } = await ctx.supabase.rpc("save_final_related_diagram_review_target", {
    p_capture_id: input.captureId,
    p_material_id: input.materialId,
    p_rubric_scores: parsed.scores,
    p_overall_comment: sanitizeRelatedDiagramComment(input.overallComment),
    p_strengths_comment: sanitizeRelatedDiagramComment(input.strengthsComment),
    p_next_steps_comment: sanitizeRelatedDiagramComment(input.nextStepsComment),
    p_missing_information_comment: sanitizeRelatedDiagramComment(input.missingInformationComment),
    p_private_note: sanitizeRelatedDiagramComment(input.privateNote),
    p_status: input.complete ? "completed" : "draft",
    p_item_rationales: parseRdItemRationales(input.itemRationales),
    p_student_item_rationales: parseRdItemRationales(input.studentItemRationales),
  });
  if (error || rpcError(data, "保存できませんでした。")) {
    return { ok: false as const, message: "関連図評価を保存できませんでした。" };
  }
  return { ok: true as const, reviewId: String((data as { reviewId?: string }).reviewId ?? "") };
}

export async function adoptFinalCombinedAiAction(input: {
  stagingId: string;
  scope: "item" | "category" | "student";
  category?: FinalCategoryKey | null;
  keys?: AssessmentRubricKey[];
  mode?: "fill_empty" | "replace";
  confirmReplace?: boolean;
  commentsOnly?: boolean;
  rdOnly?: boolean;
  relatedWhole?: boolean;
  rdKeys?: string[];
}) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const source = await ctx.supabase.from("assessment_final_combined_ai_staging")
    .select("normalized_result").eq("id",input.stagingId).eq("organization_id",ctx.profile.organizationId).single();
  if(source.error || !source.data) return {ok:false as const,message:"AI候補を取得できません。"};
  const feedback = adoptionFeedback(source.data.normalized_result);
  const { data, error } = await ctx.supabase.rpc("adopt_final_combined_ai_candidate", {
    p_staging_id: input.stagingId,
    p_scope: input.scope,
    p_category: input.category ?? null,
    p_keys: [...(input.keys ?? []), ...(input.rdKeys ?? [])],
    p_mode: input.mode ?? "fill_empty",
    p_confirm_replace: input.confirmReplace === true,
    p_feedback: {...feedback, commentsOnly: input.commentsOnly === true, rdOnly: input.rdOnly === true, relatedWhole: input.relatedWhole === true},
  });
  if (error || rpcError(data, "採用できませんでした。")) {
    if (data?.error === "no_changes") return {ok:false as const,message:"変更できる空欄がないか、既に同じ内容です。"};
    return { ok: false as const, message: "AI評価を採用できませんでした。" };
  }
  const row = data as { adoptionId?: string; before?: unknown; after?: unknown };
  return {
    ok: true as const,
    adoptionId: String(row.adoptionId ?? ""),
    before: row.before ?? {},
    after: row.after ?? {},
  };
}

export async function cancelFinalCombinedAiAdoptionAction(adoptionId: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const { data, error } = await ctx.supabase.rpc("cancel_final_combined_ai_adoption", {
    p_adoption_id: adoptionId,
  });
  if (error || rpcError(data, "取消できませんでした。")) {
    return { ok: false as const, message: "採用を取り消せませんでした。" };
  }
  return { ok: true as const };
}

export async function returnFinalCategoryReviewAction(input: {
  reviewId: string;
  category: FinalCategoryKey;
}) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const rpc =
    input.category === "related_diagram"
      ? "return_final_related_diagram_review"
      : "return_final_category_review";
  const { data, error } = await ctx.supabase.rpc(rpc, { p_review_id: input.reviewId });
  if (error || rpcError(data, "返却できませんでした。")) {
    return { ok: false as const, message: "学生へ返却できませんでした。" };
  }
  return { ok: true as const };
}

export async function previewFinalCategoryReturnAction(input: {
  category: FinalCategoryKey;
  rubricScores?: unknown;
  itemRationales?: unknown;
  studentItemRationales?: unknown;
  relatedScores?: unknown;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
}) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  if (input.category === "related_diagram") {
    return {
      ok: true as const,
      preview: studentVisibleRelatedDiagramCategory({
        scores: parseRelatedDiagramRubricScores(input.relatedScores),
        studentItemRationales: input.studentItemRationales,
        overallComment: input.overallComment,
        strengthsComment: input.strengthsComment,
        nextStepsComment: input.nextStepsComment,
        missingInformationComment: input.missingInformationComment,
      }),
    };
  }
  return {
    ok: true as const,
    preview: studentVisibleFormCategory({
      category: input.category,
      rubricScores: parseRubricScores(input.rubricScores),
      studentItemRationales: parseItemRationales(input.studentItemRationales),
      overallComment: input.overallComment,
      strengthsComment: input.strengthsComment,
      nextStepsComment: input.nextStepsComment,
      missingInformationComment: input.missingInformationComment,
    }),
  };
}

export async function listFinalCategoryProgressAction(milestoneId: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;

  const reviews = await listFinalCategoryReviewsForMilestone(
    ctx.supabase,
    ctx.profile.organizationId,
    milestoneId,
  );
  const related = await listFinalRelatedDiagramReviewsForOrg(
    ctx.supabase,
    ctx.profile.organizationId,
  );
  const staging = await ctx.supabase
    .from("assessment_final_combined_ai_staging")
    .select("assessment_submission_id, unsubmitted_material_id, normalized_result")
    .eq("organization_id", ctx.profile.organizationId)
    .eq("assessment_milestone_id", milestoneId);
  const captures = await ctx.supabase
    .from("assessment_final_related_diagram_captures")
    .select("id, assessment_submission_id, student_user_id")
    .eq("organization_id", ctx.profile.organizationId)
    .eq("assessment_milestone_id", milestoneId);
  const materials = await ctx.supabase
    .from("assessment_unsubmitted_evaluation_materials")
    .select("id, student_user_id, artifact_status")
    .eq("organization_id", ctx.profile.organizationId)
    .eq("assessment_milestone_id", milestoneId);
  const submissions = await ctx.supabase
    .from("assessment_submissions")
    .select("id, student_user_id")
    .eq("organization_id", ctx.profile.organizationId)
    .eq("assessment_milestone_id", milestoneId)
    .eq("is_withdrawn", false);

  const submissionByStudent = new Map<string, string>();
  const studentBySubmission = new Map<string, string>();
  for (const row of (submissions.data ?? []) as Array<{ id: string; student_user_id: string }>) {
    studentBySubmission.set(row.id, row.student_user_id);
    if (!submissionByStudent.has(row.student_user_id)) {
      submissionByStudent.set(row.student_user_id, row.id);
    }
  }
  const materialByStudent = new Map<string, { id: string; artifact: Record<string, unknown> }>();
  for (const row of (materials.data ?? []) as Array<{
    id: string;
    student_user_id: string;
    artifact_status: Record<string, unknown> | null;
  }>) {
    materialByStudent.set(row.student_user_id, {
      id: row.id,
      artifact: row.artifact_status ?? {},
    });
  }
  const captureBySubmission = new Map<string, string>();
  for (const row of (captures.data ?? []) as Array<{ id: string; assessment_submission_id: string }>) {
    captureBySubmission.set(row.assessment_submission_id, row.id);
  }
  const relatedByCapture = new Map(related.rows.filter((r) => r.captureId).map((r) => [r.captureId as string, r]));
  const relatedByMaterial = new Map(
    related.rows.filter((r) => r.unsubmittedMaterialId).map((r) => [r.unsubmittedMaterialId as string, r]),
  );
  const formByTarget = new Map<string, (typeof reviews.rows)[number]>();
  for (const row of reviews.rows) {
    const target = row.assessmentSubmissionId ?? row.unsubmittedMaterialId ?? "";
    formByTarget.set(`${target}:${row.category}`, row);
  }
  const aiByTarget = new Map<string, ReturnType<typeof buildCombinedAiStudentView>>();
  for (const row of (staging.data ?? []) as Array<{
    assessment_submission_id: string | null;
    unsubmitted_material_id: string | null;
    normalized_result: unknown;
  }>) {
    const target = row.assessment_submission_id ?? row.unsubmitted_material_id;
    if (target) aiByTarget.set(target, buildCombinedAiStudentView(row.normalized_result));
  }

  const studentIds = new Set<string>([
    ...submissionByStudent.keys(),
    ...materialByStudent.keys(),
    ...aiByTarget.size
      ? ((staging.data ?? []) as Array<{ assessment_submission_id: string | null; unsubmitted_material_id: string | null }>).flatMap(() => [])
      : [],
  ]);
  for (const row of reviews.rows) studentIds.add(row.studentUserId);

  const byStudent: Record<string, Record<FinalCategoryKey, FinalCategoryProgressStatus>> = {};
  const targetStudentIds = new Set<string>();
  for (const row of (staging.data ?? []) as Array<{
    assessment_submission_id: string | null;
    unsubmitted_material_id: string | null;
  }>) {
    if (row.assessment_submission_id) {
      const studentId = studentBySubmission.get(row.assessment_submission_id);
      if (studentId) {
        targetStudentIds.add(studentId);
        submissionByStudent.set(studentId, row.assessment_submission_id);
      }
    }
    if (row.unsubmitted_material_id) {
      const studentId = [...materialByStudent.entries()].find(([, m]) => m.id === row.unsubmitted_material_id)?.[0];
      if (studentId) targetStudentIds.add(studentId);
    }
  }

  const allStudents = new Set<string>([...submissionByStudent.keys(), ...materialByStudent.keys(), ...targetStudentIds]);
  for (const studentId of allStudents) {
    const submissionId = submissionByStudent.get(studentId) ?? null;
    const material = materialByStudent.get(studentId) ?? null;
    const target = submissionId ?? material?.id ?? null;
    const ai = target ? aiByTarget.get(target) : undefined;
    const captureId = submissionId ? captureBySubmission.get(submissionId) ?? null : null;
    const relatedReview = captureId
      ? relatedByCapture.get(captureId) ?? null
      : material
        ? relatedByMaterial.get(material.id) ?? null
        : null;
    const statuses = {} as Record<FinalCategoryKey, FinalCategoryProgressStatus>;
    for (const category of FINAL_CATEGORY_KEYS) {
      if (category === "related_diagram") {
        const unevaluable =
          (!submissionId && !material) ||
          ai?.relatedDiagram.status === "unevaluable" ||
          (!submissionId && material?.artifact.relatedDiagram === "not_saved");
        statuses[category] = categoryProgressStatus({
          unevaluable: Boolean(unevaluable),
          review: relatedReview
            ? {
                status: relatedReview.status,
                returnedAt: relatedReview.returnedAt,
                returnRevokedAt: relatedReview.returnRevokedAt,
              }
            : null,
        });
      } else {
        const review = target ? formByTarget.get(`${target}:${category}`) ?? null : null;
        const section = category === "form2" ? ai?.form2 : category === "form3" ? ai?.form3 : ai?.summative;
        const unevaluable =
          (!submissionId && !material) ||
          section?.status === "unevaluable" ||
          (!submissionId &&
            material &&
            ((category === "form2" && material.artifact.form2 === "not_saved") ||
              (category === "form3" && material.artifact.form3 === "not_saved")));
        statuses[category] = categoryProgressStatus({
          unevaluable: Boolean(unevaluable),
          review: review
            ? {
                status: review.status,
                returnedAt: review.returnedAt,
                returnRevokedAt: review.returnRevokedAt,
              }
            : null,
        });
      }
    }
    byStudent[studentId] = statuses;
  }

  const totals = {
    targetCount: targetStudentIds.size,
    byCategory: {} as Record<FinalCategoryKey, Record<FinalCategoryProgressStatus, number>>,
  };
  for (const category of FINAL_CATEGORY_KEYS) {
    totals.byCategory[category] = {
      unconfirmed: 0,
      draft: 0,
      completed: 0,
      returned: 0,
      unevaluable: 0,
    };
    for (const studentId of targetStudentIds) {
      const status = byStudent[studentId]?.[category] ?? "unconfirmed";
      totals.byCategory[category][status] += 1;
    }
  }

  return {
    ok: true as const,
    missingTable: reviews.missingTable,
    byStudent,
    totals,
  };
}

export async function listStudentReturnedFinalCategoryReviewsAction() {
  const ctx = await requireStudent();
  if (!ctx.ok) return ctx;
  const { data, error } = await ctx.supabase.rpc("list_my_returned_final_category_reviews");
  if (error) return { ok: false as const, kind: "db_error", message: "フィードバックを読み込めませんでした。" };
  const root = data as { ok?: boolean; items?: unknown } | null;
  if (!root || root.ok !== true) {
    return { ok: true as const, items: [] as Array<{ reviewId: string; category: string; milestoneTitle: string; returnedAt: string }> };
  }
  const items = Array.isArray(root.items)
    ? root.items.flatMap((raw) => {
        if (!raw || typeof raw !== "object") return [];
        const o = raw as Record<string, unknown>;
        if (typeof o.reviewId !== "string" || typeof o.category !== "string") return [];
        return [{
          reviewId: o.reviewId,
          category: o.category,
          milestoneTitle: String(o.milestoneTitle ?? ""),
          returnedAt: String(o.returnedAt ?? ""),
        }];
      })
    : [];
  return { ok: true as const, items };
}

export async function getStudentReturnedFinalCategoryReviewAction(input: {
  reviewId: string;
  category: string;
}) {
  const ctx = await requireStudent();
  if (!ctx.ok) return ctx;
  const { data, error } = await ctx.supabase.rpc("get_my_returned_final_category_review", {
    p_review_id: input.reviewId,
    p_category: input.category,
  });
  if (error) return { ok: false as const, message: "フィードバックを読み込めませんでした。" };
  const root = data as { ok?: boolean; review?: Record<string, unknown> } | null;
  if (!root || root.ok !== true || !root.review) {
    return { ok: false as const, message: "フィードバックが見つかりません。" };
  }
  const review = root.review;
  if (input.category === "related_diagram") {
    return {
      ok: true as const,
      review: studentVisibleRelatedDiagramCategory({
        scores: review.rubricScores,
        studentItemRationales: review.studentItemRationales,
        overallComment: String(review.overallComment ?? ""),
        strengthsComment: String(review.strengthsComment ?? ""),
        nextStepsComment: String(review.nextStepsComment ?? ""),
        missingInformationComment: String(review.missingInformationComment ?? ""),
      }),
    };
  }
  return {
    ok: true as const,
    review: studentVisibleFormCategory({
      category: input.category as FinalFormCategoryKey,
      rubricScores: review.rubricScores,
      studentItemRationales: review.studentItemRationales,
      overallComment: String(review.overallComment ?? ""),
      strengthsComment: String(review.strengthsComment ?? ""),
      nextStepsComment: String(review.nextStepsComment ?? ""),
      missingInformationComment: String(review.missingInformationComment ?? ""),
    }),
  };
}
