"use server";

import { randomUUID } from "crypto";
import { getCurrentProfile } from "@/lib/v2/auth/currentUser";
import { isSupabaseConfigured } from "@/lib/v2/env";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import {
  anonymousEvalId,
  buildFinalCombinedAiDocument,
  validateFinalCombinedAiResults,
  type CombinedEvaluationMaterial,
} from "@/lib/v2/assessment/finalCombinedEvaluation";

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

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function identityStrings(profile: {
  display_name?: string | null;
  student_number?: string | null;
  login_id?: string | null;
}, form2: unknown): string[] {
  const values = [profile.display_name, profile.student_number, profile.login_id];
  const basic = asRecord(asRecord(form2)?.basicInformation);
  if (typeof basic?.patientName === "string") values.push(basic.patientName);
  return values.filter((value): value is string => typeof value === "string" && value.trim().length >= 2);
}

export async function getUnsubmittedEvaluationMaterialAction(milestoneId: string, studentId: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const { data, error } = await ctx.supabase
    .from("assessment_unsubmitted_evaluation_materials")
    .select("id, captured_at, form2_saved_at, form3_saved_at, diagram_saved_at, patient_understanding_saved_at, artifact_status")
    .eq("assessment_milestone_id", milestoneId)
    .eq("student_user_id", studentId)
    .eq("organization_id", ctx.profile.organizationId)
    .maybeSingle();
  if (error) return { ok: false as const, message: "評価資料を読み込めませんでした。" };
  if (!data) return { ok: true as const, captured: false as const };
  return { ok: true as const, captured: true as const, material: data };
}

export async function captureUnsubmittedEvaluationMaterialAction(milestoneId: string, studentId: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const { data, error } = await ctx.supabase.rpc("capture_unsubmitted_evaluation_material", {
    p_milestone_id: milestoneId,
    p_student_id: studentId,
  });
  if (error) return { ok: false as const, message: "評価資料を取得できませんでした。" };
  const row = data as { ok?: boolean; error?: string; alreadyCaptured?: boolean; artifactStatus?: Record<string, unknown> } | null;
  if (!row?.ok) {
    const message = row?.error === "already_submitted"
      ? "この学生には提出があります。未提出者の資料としては取得しません。"
      : row?.error === "excluded"
        ? "評価除外の学生は対象外です。"
        : "この学生の資料は取得できません。";
    return { ok: false as const, message };
  }
  return {
    ok: true as const,
    alreadyCaptured: row.alreadyCaptured === true,
    artifactStatus: row.artifactStatus ?? null,
  };
}

export async function exportFinalCombinedAiAction(milestoneId: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const { data: candidates, error: candidateError } = await ctx.supabase
    .from("assessment_evaluation_candidates")
    .select("submission_id, student_user_id")
    .eq("assessment_milestone_id", milestoneId)
    .eq("organization_id", ctx.profile.organizationId);
  if (candidateError) return { ok: false as const, message: "提出済みの評価対象を読み込めませんでした。" };
  const candidateRows = (candidates ?? []) as Array<{ submission_id: string; student_user_id: string }>;
  const studentIds = [...new Set(candidateRows.map((row) => row.student_user_id))];
  const { data: profiles, error: profileError } = studentIds.length === 0
    ? { data: [], error: null }
    : await ctx.supabase
      .from("profiles")
      .select("id, display_name, student_number, login_id, exclude_from_assessment, role, is_active")
      .in("id", studentIds);
  if (profileError) return { ok: false as const, message: "学生の所属を確認できませんでした。" };
  const profileById = new Map<string, {
    display_name?: string | null;
    student_number?: string | null;
    login_id?: string | null;
    role?: string;
    is_active?: boolean;
    exclude_from_assessment?: boolean;
  }>();
  for (const row of profiles ?? []) {
    profileById.set(row.id as string, row);
  }
  const eligible = candidateRows.filter((row) => {
    const profile = profileById.get(row.student_user_id);
    return profile?.role === "student" && profile.is_active === true && profile.exclude_from_assessment !== true;
  });

  const submissionIds = eligible.map((row) => row.submission_id);
  const { data: submissions, error: submissionError } = submissionIds.length === 0
    ? { data: [], error: null }
    : await ctx.supabase
      .from("assessment_submissions")
      .select("id, snapshot")
      .in("id", submissionIds);
  if (submissionError) return { ok: false as const, message: "提出資料を読み込めませんでした。" };
  const snapshotById = new Map((submissions ?? []).map((row) => [row.id as string, row.snapshot]));

  const captureResult = await ctx.supabase
    .from("assessment_final_related_diagram_captures")
    .select("assessment_submission_id, diagram_snapshot")
    .in("assessment_submission_id", submissionIds.length ? submissionIds : ["00000000-0000-0000-0000-000000000000"]);
  const captureBySubmission = new Map<string, unknown>();
  if (!captureResult.error) {
    for (const row of captureResult.data ?? []) {
      captureBySubmission.set(row.assessment_submission_id as string, row.diagram_snapshot);
    }
  }
  const missingDiagramStudents = eligible
    .filter((row) => !captureBySubmission.has(row.submission_id))
    .map((row) => row.student_user_id);
  const diagramResult = missingDiagramStudents.length === 0
    ? { data: [], error: null }
    : await ctx.supabase
      .from("related_diagram_records")
      .select("user_id, semantic_graph, route_scene, version, updated_at, assessment_cycle_id")
      .in("user_id", missingDiagramStudents)
      .eq("organization_id", ctx.profile.organizationId);
  if (diagramResult.error) return { ok: false as const, message: "関連図を読み込めませんでした。" };
  const diagramByStudent = new Map((diagramResult.data ?? []).map((row) => [row.user_id as string, row]));

  const { data: materials, error: materialError } = await ctx.supabase
    .from("assessment_unsubmitted_evaluation_materials")
    .select("id, student_user_id, form2_snapshot, form3_snapshot, information_cards, evidence_links, patient_understanding, diagram_snapshot")
    .eq("assessment_milestone_id", milestoneId)
    .eq("organization_id", ctx.profile.organizationId);
  if (materialError) return { ok: false as const, message: "未提出者の評価資料を読み込めませんでした。" };
  const materialRows = (materials ?? []) as Array<Record<string, unknown>>;
  const candidateStudentIds = new Set(eligible.map((row) => row.student_user_id));
  if (materialRows.some((row) => candidateStudentIds.has(row.student_user_id as string))) {
    return { ok: false as const, message: "提出済みの学生と未提出者の資料が重複しています。書き出しを止めました。" };
  }
  const materialStudentIds = materialRows.map((row) => row.student_user_id as string);
  const { data: materialProfiles, error: materialProfileError } = materialStudentIds.length === 0
    ? { data: [], error: null }
    : await ctx.supabase
      .from("profiles")
      .select("id, display_name, student_number, login_id")
      .in("id", materialStudentIds);
  if (materialProfileError) return { ok: false as const, message: "未提出者の所属を確認できませんでした。" };
  for (const row of materialProfiles ?? []) profileById.set(row.id as string, row);

  const secret = randomUUID();
  const manifest: Array<{ anonymousEvalId: string; submissionId: string | null; materialId: string | null }> = [];
  const packed: CombinedEvaluationMaterial[] = [];

  for (const row of eligible) {
    const snapshot = asRecord(snapshotById.get(row.submission_id));
    const profile = profileById.get(row.student_user_id) ?? {};
    const anon = anonymousEvalId(secret, `submission:${row.submission_id}`);
    const frozen = captureBySubmission.get(row.submission_id);
    const live = diagramByStudent.get(row.student_user_id);
    const diagram = frozen ?? (live ? {
      graph: live.semantic_graph,
      routeScene: live.route_scene,
      relatedDiagramVersion: live.version,
      savedAt: live.updated_at,
    } : null);
    manifest.push({ anonymousEvalId: anon, submissionId: row.submission_id, materialId: null });
    packed.push({
      anonymousEvalId: anon,
      source: "submitted",
      form2: snapshot?.form2 ?? null,
      form3: snapshot?.form3 ?? null,
      informationCards: Array.isArray(snapshot?.informationCards) ? snapshot.informationCards : [],
      evidenceLinks: Array.isArray(snapshot?.form2EvidenceLinks) ? snapshot.form2EvidenceLinks : [],
      patientUnderstanding: snapshot?.patientUnderstanding ?? null,
      relatedDiagram: diagram,
      redact: identityStrings(profile, snapshot?.form2),
    });
  }

  for (const row of materialRows) {
    const profile = profileById.get(row.student_user_id as string) ?? {};
    const anon = anonymousEvalId(secret, `material:${row.id as string}`);
    manifest.push({ anonymousEvalId: anon, submissionId: null, materialId: row.id as string });
    packed.push({
      anonymousEvalId: anon,
      source: "unsubmitted_teacher_capture",
      form2: row.form2_snapshot,
      form3: row.form3_snapshot,
      informationCards: Array.isArray(row.information_cards) ? row.information_cards : [],
      evidenceLinks: Array.isArray(row.evidence_links) ? row.evidence_links : [],
      patientUnderstanding: row.patient_understanding,
      relatedDiagram: row.diagram_snapshot,
      redact: identityStrings(profile, row.form2_snapshot),
    });
  }

  if (packed.length === 0) {
    return { ok: false as const, message: "書き出す評価資料がありません。" };
  }
  const recorded = await ctx.supabase.rpc("record_final_combined_ai_export", {
    p_milestone_id: milestoneId,
    p_manifest: manifest,
    p_target_count: packed.length,
  });
  const recordedRow = recorded.data as { ok?: boolean; exportId?: string } | null;
  if (recorded.error || !recordedRow?.ok || !recordedRow.exportId) {
    return { ok: false as const, message: "書き出しの対応表を保存できませんでした。ファイルは作成していません。" };
  }
  const document = buildFinalCombinedAiDocument(packed);
  return {
    ok: true as const,
    exportId: recordedRow.exportId,
    count: packed.length,
    document: { exportId: recordedRow.exportId, ...document },
  };
}

export async function importFinalCombinedAiAction(exportId: string, results: unknown, coverage: "complete" | "partial") {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const { data: exportRow, error } = await ctx.supabase
    .from("assessment_final_combined_ai_exports")
    .select("manifest, target_count, assessment_milestone_id")
    .eq("id", exportId)
    .eq("organization_id", ctx.profile.organizationId)
    .maybeSingle();
  if (error || !exportRow) return { ok: false as const, message: "書き出しの対応表が見つかりません。" };
  const manifest = Array.isArray(exportRow.manifest) ? exportRow.manifest as Array<{ anonymousEvalId?: string }> : [];
  const expectedIds = manifest.map((item) => item.anonymousEvalId).filter((id): id is string => typeof id === "string");
  const validated = validateFinalCombinedAiResults({ results, expectedIds, coverage });
  if (!validated.ok) {
    return { ok: false as const, message: validated.issues[0]?.message ?? "結果を確認してください。", issues: validated.issues };
  }
  const imported = await ctx.supabase.rpc("import_final_combined_ai_results", {
    p_export_id: exportId,
    p_results: validated.results,
  });
  const row = imported.data as { ok?: boolean; imported?: number; missing?: number } | null;
  if (imported.error || !row?.ok) {
    return { ok: false as const, message: "結果を保存できませんでした。候補は増えていません。" };
  }
  return { ok: true as const, imported: row.imported ?? 0, missing: row.missing ?? 0, milestoneId: exportRow.assessment_milestone_id as string };
}

export async function listFinalCombinedAiCandidatesAction(milestoneId: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const { data, error } = await ctx.supabase
    .from("assessment_final_combined_ai_staging")
    .select("id, anonymous_eval_id, assessment_submission_id, unsubmitted_material_id, normalized_result, disposition, teacher_note, status")
    .eq("assessment_milestone_id", milestoneId)
    .eq("organization_id", ctx.profile.organizationId)
    .order("imported_at", { ascending: false });
  if (error) return { ok: false as const, message: "評価候補を読み込めませんでした。" };
  return { ok: true as const, rows: data ?? [] };
}

export async function disposeFinalCombinedAiCandidateAction(stagingId: string, disposition: "accepted" | "declined" | "pending", note: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  if (ctx.profile.role !== "teacher") {
    return { ok: false as const, message: "採用と見送りは教員が行います。" };
  }
  const { data, error } = await ctx.supabase.rpc("dispose_final_combined_ai_candidate", {
    p_staging_id: stagingId,
    p_disposition: disposition,
    p_note: note,
  });
  const row = data as { ok?: boolean } | null;
  if (error || !row?.ok) return { ok: false as const, message: "確認結果を保存できませんでした。" };
  return { ok: true as const };
}
