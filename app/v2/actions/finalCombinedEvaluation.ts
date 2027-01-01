"use server";

import { randomUUID } from "crypto";
import { getCurrentProfile } from "@/lib/v2/auth/currentUser";
import { isSupabaseConfigured } from "@/lib/v2/env";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import {
  anonymousEvalId,
  buildFinalCombinedAiDocument,
  expectedCombinedAiImportIdentity,
  readFinalCombinedAiImport,
  validateCombinedAiImportParts,
  validateFinalCombinedAiImportEnvelope,
  validateFinalCombinedAiResults,
  type CombinedEvaluationMaterial,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import {
  NORMAL_REUSE_REFUSAL,
  assignAnonymousIdsFromManifest,
  type CombinedExportManifestRow,
} from "@/lib/v2/assessment/finalCombinedVerifiedRegen";
import {
  classifySubmittedSnapshotReflections,
  classifyUnsubmittedCapturedReflections,
} from "@/lib/v2/assessment/finalCombinedFieldReflections";
import { buildCombinedAiStudentView } from "@/lib/v2/assessment/finalCombinedAiStudentView";
import {
  buildUnsubmittedMaterialDisplay,
  emptyUnsubmittedMaterialDisplay,
} from "@/lib/v2/assessment/unsubmittedMaterialDisplay";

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
}): string[] {
  const values = [profile.display_name, profile.student_number, profile.login_id];
  if (typeof profile.display_name === "string") values.push(profile.display_name.replace(/\s+/g, ""));
  return values.filter((value): value is string => typeof value === "string" && value.trim().length >= 2);
}

function patientNameOf(form2: unknown): string | null {
  const basic = asRecord(asRecord(form2)?.basicInformation);
  return typeof basic?.patientName === "string" ? basic.patientName : null;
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

export async function captureUnsubmittedFieldReflectionAddonAction(materialId: string) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const { data, error } = await ctx.supabase.rpc("capture_unsubmitted_field_reflection_addon", {
    p_material_id: materialId,
  });
  if (error) return { ok: false as const, message: "考察の追加取得ができませんでした。既存の取得資料は変更していません。" };
  const row = data as {
    ok?: boolean;
    error?: string;
    alreadyCaptured?: boolean;
    captureSucceeded?: boolean;
    reflectionCount?: number;
    emptyMeansNoSavedRows?: boolean;
    capturedAt?: string;
    originalMaterialCapturedAt?: string;
    sourceSavedAt?: string | null;
    source?: string;
    timingKind?: string;
  } | null;
  if (!row?.ok) {
    return { ok: false as const, message: "考察の追加取得ができませんでした。既存の取得資料は変更していません。" };
  }
  return {
    ok: true as const,
    alreadyCaptured: row.alreadyCaptured === true,
    captureSucceeded: row.alreadyCaptured === true || row.captureSucceeded === true,
    reflectionCount: typeof row.reflectionCount === "number" ? row.reflectionCount : null,
    emptyMeansNoSavedRows: row.emptyMeansNoSavedRows === true,
    capturedAt: row.capturedAt ?? null,
    originalMaterialCapturedAt: row.originalMaterialCapturedAt ?? null,
    sourceSavedAt: row.sourceSavedAt ?? null,
    source: row.source ?? "form2_field_reflections",
    timingKind: row.timingKind ?? "addon_after_original_capture",
  };
}

type PackedTarget = CombinedEvaluationMaterial & {
  submissionId: string | null;
  materialId: string | null;
};

async function loadPackedFinalCombinedMaterials(milestoneId: string) {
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
  if (eligible.some((row) => !snapshotById.has(row.submission_id))) {
    return { ok: false as const, message: "提出snapshotを取得できませんでした。現在の下書きでは代わりにしません。" };
  }

  const captureResult = submissionIds.length === 0
    ? { data: [], error: null }
    : await ctx.supabase
      .from("assessment_final_related_diagram_captures")
      .select("assessment_submission_id, diagram_snapshot")
      .in("assessment_submission_id", submissionIds);
  if (captureResult.error) {
    return { ok: false as const, message: "固定済み関連図を教員の権限で読み込めませんでした。下書きでは代わりにしません。" };
  }
  const captureBySubmission = new Map<string, unknown>();
  for (const row of captureResult.data ?? []) {
    captureBySubmission.set(row.assessment_submission_id as string, row.diagram_snapshot);
  }

  const materialSelectWithReflections = "id, student_user_id, form2_snapshot, form3_snapshot, information_cards, evidence_links, patient_understanding, diagram_snapshot, field_reflections, field_reflections_saved_at, academic_year, case_id";
  const materialSelectLegacy = "id, student_user_id, form2_snapshot, form3_snapshot, information_cards, evidence_links, patient_understanding, diagram_snapshot, academic_year, case_id";
  const withReflectionsQuery = await ctx.supabase
    .from("assessment_unsubmitted_evaluation_materials")
    .select(materialSelectWithReflections)
    .eq("assessment_milestone_id", milestoneId)
    .eq("organization_id", ctx.profile.organizationId);
  let captureHasReflectionColumn = true;
  let materialRows: Array<Record<string, unknown>> = [];
  if (withReflectionsQuery.error) {
    captureHasReflectionColumn = false;
    const legacyQuery = await ctx.supabase
      .from("assessment_unsubmitted_evaluation_materials")
      .select(materialSelectLegacy)
      .eq("assessment_milestone_id", milestoneId)
      .eq("organization_id", ctx.profile.organizationId);
    if (legacyQuery.error) return { ok: false as const, message: "未提出者の評価資料を読み込めませんでした。" };
    materialRows = (legacyQuery.data ?? []) as Array<Record<string, unknown>>;
  } else {
    materialRows = (withReflectionsQuery.data ?? []) as Array<Record<string, unknown>>;
  }
  const addonByMaterial = new Map<string, unknown>();
  if (materialRows.length > 0) {
    const addonQuery = await ctx.supabase
      .from("assessment_unsubmitted_field_reflection_addons")
      .select("material_id, field_reflections")
      .in("material_id", materialRows.map((row) => row.id as string));
    if (!addonQuery.error) {
      for (const addon of addonQuery.data ?? []) {
        addonByMaterial.set(addon.material_id as string, addon.field_reflections);
      }
    }
  }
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

  const packed: PackedTarget[] = [];
  for (const row of eligible) {
    const snapshot = asRecord(snapshotById.get(row.submission_id));
    const profile = profileById.get(row.student_user_id) ?? {};
    packed.push({
      anonymousEvalId: "",
      submissionId: row.submission_id,
      materialId: null,
      source: "submitted",
      form2: snapshot?.form2 ?? null,
      form3: snapshot?.form3 ?? null,
      informationCards: Array.isArray(snapshot?.informationCards) ? snapshot.informationCards : [],
      evidenceLinks: Array.isArray(snapshot?.form2EvidenceLinks) ? snapshot.form2EvidenceLinks : [],
      fieldReflections: classifySubmittedSnapshotReflections(snapshot),
      patientUnderstanding: snapshot?.patientUnderstanding ?? null,
      relatedDiagram: captureBySubmission.get(row.submission_id) ?? null,
      redact: identityStrings(profile),
      patientName: patientNameOf(snapshot?.form2),
    });
  }

  for (const row of materialRows) {
    const profile = profileById.get(row.student_user_id as string) ?? {};
    packed.push({
      anonymousEvalId: "",
      submissionId: null,
      materialId: row.id as string,
      source: "unsubmitted_teacher_capture",
      form2: row.form2_snapshot,
      form3: row.form3_snapshot,
      informationCards: Array.isArray(row.information_cards) ? row.information_cards : [],
      evidenceLinks: Array.isArray(row.evidence_links) ? row.evidence_links : [],
      fieldReflections: classifyUnsubmittedCapturedReflections({
        capturedRows: row.field_reflections,
        addonRows: addonByMaterial.get(row.id as string),
        captureHasColumn: captureHasReflectionColumn,
      }),
      patientUnderstanding: row.patient_understanding,
      relatedDiagram: row.diagram_snapshot,
      redact: identityStrings(profile),
      patientName: patientNameOf(row.form2_snapshot),
    });
  }

  if (packed.length === 0) {
    return { ok: false as const, message: "書き出す評価資料がありません。" };
  }
  return { ok: true as const, ctx, packed };
}

export async function exportFinalCombinedAiAction(milestoneId: string) {
  const loaded = await loadPackedFinalCombinedMaterials(milestoneId);
  if (!loaded.ok) return loaded;
  const secret = randomUUID();
  const manifest: Array<{ anonymousEvalId: string; submissionId: string | null; materialId: string | null }> = [];
  const packed: CombinedEvaluationMaterial[] = loaded.packed.map((row) => {
    const anon = row.submissionId
      ? anonymousEvalId(secret, `submission:${row.submissionId}`)
      : anonymousEvalId(secret, `material:${row.materialId}`);
    manifest.push({ anonymousEvalId: anon, submissionId: row.submissionId, materialId: row.materialId });
    return { ...row, anonymousEvalId: anon };
  });
  const recorded = await loaded.ctx.supabase.rpc("record_final_combined_ai_export", {
    p_milestone_id: milestoneId,
    p_manifest: manifest,
    p_target_count: packed.length,
  });
  const recordedRow = recorded.data as { ok?: boolean; exportId?: string } | null;
  if (recorded.error || !recordedRow?.ok || !recordedRow.exportId) {
    return { ok: false as const, message: "書き出しの対応表を保存できませんでした。ファイルは作成していません。" };
  }
  const document = buildFinalCombinedAiDocument(packed, recordedRow.exportId);
  return {
    ok: true as const,
    exportId: recordedRow.exportId,
    count: packed.length,
    document,
  };
}

export async function rebuildFinalCombinedAiReadOnlyAction(milestoneId: string) {
  const loaded = await loadPackedFinalCombinedMaterials(milestoneId);
  if (!loaded.ok) return loaded;
  const { data: exports, error } = await loaded.ctx.supabase
    .from("assessment_final_combined_ai_exports")
    .select("id, manifest, target_count, exported_at")
    .eq("assessment_milestone_id", milestoneId)
    .eq("organization_id", loaded.ctx.profile.organizationId)
    .order("exported_at", { ascending: false })
    .limit(1);
  if (error) return { ok: false as const, message: "既存の書き出し記録を読めませんでした。" };
  const latest = (exports ?? [])[0] as { id?: string; manifest?: unknown; target_count?: number } | undefined;
  if (!latest?.id || !Array.isArray(latest.manifest)) {
    return { ok: false as const, message: "再利用できる書き出し記録がありません。新しい記録が必要です。" };
  }
  return {
    ok: false as const,
    message: NORMAL_REUSE_REFUSAL,
  };
}

export async function regenerateFinalCombinedAiVerifiedLocallyAction(milestoneId: string, exportId: string) {
  if (process.env.NODE_ENV !== "development") {
    return { ok: false as const, message: "この再生成は開発環境だけで使います。" };
  }
  const loaded = await loadPackedFinalCombinedMaterials(milestoneId);
  if (!loaded.ok) return loaded;
  const { data: exportRow, error } = await loaded.ctx.supabase
    .from("assessment_final_combined_ai_exports")
    .select("id, manifest, target_count")
    .eq("id", exportId)
    .eq("assessment_milestone_id", milestoneId)
    .eq("organization_id", loaded.ctx.profile.organizationId)
    .maybeSingle();
  if (error || !exportRow || !Array.isArray(exportRow.manifest)) {
    return { ok: false as const, message: "既存の書き出し記録を読めませんでした。" };
  }
  const assigned = assignAnonymousIdsFromManifest(
    loaded.packed,
    exportRow.manifest as CombinedExportManifestRow[],
  );
  if (!assigned.ok) {
    return { ok: false as const, message: assigned.issues[0]?.message ?? "匿名IDの対応を確認できませんでした。" };
  }
  const document = buildFinalCombinedAiDocument(assigned.materials, exportId);
  return {
    ok: true as const,
    exportId,
    count: document.students.length,
    promptVersion: document.promptVersion,
    materialVersion: document.materialVersion,
    materialFingerprint: document.materialFingerprint,
    productionWrite: false as const,
    document,
  };
}

export async function storeFinalCombinedAiRebuildLocallyAction(milestoneId: string) {
  if (process.env.NODE_ENV !== "development") {
    return { ok: false as const, message: "この再生成は開発環境だけで使います。" };
  }
  return rebuildFinalCombinedAiReadOnlyAction(milestoneId);
}

export async function importFinalCombinedAiAction(file: unknown, coverage: "complete" | "partial") {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const parts = file && typeof file === "object" && !Array.isArray(file) && Array.isArray((file as { parts?: unknown }).parts)
    ? (file as { parts: unknown[] }).parts
    : null;
  const envelope = readFinalCombinedAiImport(parts ? parts[0] : file);
  if ("ok" in envelope) return { ok: false as const, message: envelope.issues[0]?.message ?? "結果の形式を確認してください。", issues: envelope.issues };
  const exportId = envelope.exportId;
  const { data: exportRow, error } = await ctx.supabase
    .from("assessment_final_combined_ai_exports")
    .select("manifest, target_count, assessment_milestone_id")
    .eq("id", exportId)
    .eq("organization_id", ctx.profile.organizationId)
    .maybeSingle();
  if (error || !exportRow) return { ok: false as const, message: "書き出しの対応表が見つかりません。" };
  const manifest = Array.isArray(exportRow.manifest) ? exportRow.manifest as Array<{ anonymousEvalId?: string }> : [];
  const expectedIds = manifest.map((item) => item.anonymousEvalId).filter((id): id is string => typeof id === "string");
  const loaded = await loadPackedFinalCombinedMaterials(exportRow.assessment_milestone_id as string);
  if (!loaded.ok) return loaded;
  const manifestRows = Array.isArray(exportRow.manifest)
    ? exportRow.manifest as Array<{ anonymousEvalId?: string; submissionId?: string | null; materialId?: string | null }>
    : [];
  const materialsByAnonymousId: Record<string, {
    form2?: unknown;
    form3?: unknown;
    relatedDiagram?: unknown;
    fieldReflections?: unknown;
    patientUnderstanding?: unknown;
    informationCards?: unknown;
  }> = {};
  const reflectionIdsByAnonymousId: Record<string, string[]> = {};
  for (const row of loaded.packed) {
    const mapped = manifestRows.find((item) =>
      (row.submissionId && item.submissionId === row.submissionId) ||
      (row.materialId && item.materialId === row.materialId),
    );
    if (!mapped?.anonymousEvalId) {
      return { ok: false as const, message: "書き出しの対応表と現在の資料が一致しません。" };
    }
    materialsByAnonymousId[mapped.anonymousEvalId] = {
      form2: row.form2,
      form3: row.form3,
      relatedDiagram: row.relatedDiagram,
      fieldReflections: row.fieldReflections,
      patientUnderstanding: row.patientUnderstanding,
      informationCards: row.informationCards,
    };
    const reflections = row.fieldReflections;
    const body = reflections && typeof reflections === "object" && "body" in reflections
      ? (reflections as { body?: unknown }).body
      : reflections;
    reflectionIdsByAnonymousId[mapped.anonymousEvalId] = Array.isArray(body)
      ? body.flatMap((item) => {
        if (!item || typeof item !== "object") return [];
        const record = item as { id?: unknown };
        return typeof record.id === "string" && record.id.length > 0 ? [record.id] : [];
      })
      : [];
  }
  const otherStudentReflectionIds: Record<string, string[]> = {};
  for (const id of Object.keys(reflectionIdsByAnonymousId)) {
    otherStudentReflectionIds[id] = Object.entries(reflectionIdsByAnonymousId)
      .filter(([otherId]) => otherId !== id)
      .flatMap(([, ids]) => ids);
  }
  const assignedMaterials = loaded.packed.flatMap((row) => {
    const mapped = manifestRows.find((item) =>
      (row.submissionId && item.submissionId === row.submissionId) ||
      (row.materialId && item.materialId === row.materialId),
    );
    if (!mapped?.anonymousEvalId) return [];
    return [{ ...row, anonymousEvalId: mapped.anonymousEvalId }];
  });
  const expectedIdentity = expectedCombinedAiImportIdentity({
    exportId,
    materials: assignedMaterials,
  });
  if (parts) {
    const mixed = validateCombinedAiImportParts(parts, expectedIdentity);
    if (!mixed.ok) {
      return { ok: false as const, message: mixed.issues[0]?.message ?? "分割ファイルの版を確認してください。", issues: mixed.issues };
    }
  }
  const identified = validateFinalCombinedAiImportEnvelope(parts ? parts[0] : file, expectedIdentity);
  if (!identified.ok) {
    return { ok: false as const, message: identified.issues[0]?.message ?? "評価結果の版を確認してください。", issues: identified.issues };
  }
  const results = parts
    ? parts.flatMap((part) => {
      const read = readFinalCombinedAiImport(part);
      return "ok" in read || !Array.isArray(read.results) ? [] : read.results;
    })
    : identified.results;
  const validated = validateFinalCombinedAiResults({
    results,
    expectedIds,
    coverage,
    materialsByAnonymousId,
    otherStudentReflectionIds,
  });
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

export async function getFinalCombinedAiCandidateForStudentAction(
  milestoneId: string,
  studentId: string,
) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;

  const candidateQuery = await ctx.supabase
    .from("assessment_evaluation_candidates")
    .select("submission_id")
    .eq("organization_id", ctx.profile.organizationId)
    .eq("assessment_milestone_id", milestoneId)
    .eq("student_user_id", studentId)
    .maybeSingle();
  if (candidateQuery.error) {
    return { ok: false as const, message: "評価対象を確認できませんでした。" };
  }

  const submissionId =
    typeof candidateQuery.data?.submission_id === "string"
      ? candidateQuery.data.submission_id
      : null;

  let materialId: string | null = null;
  if (!submissionId) {
    const materialQuery = await ctx.supabase
      .from("assessment_unsubmitted_evaluation_materials")
      .select("id")
      .eq("organization_id", ctx.profile.organizationId)
      .eq("assessment_milestone_id", milestoneId)
      .eq("student_user_id", studentId)
      .maybeSingle();
    if (materialQuery.error) {
      return { ok: false as const, message: "未提出者の評価資料を確認できませんでした。" };
    }
    materialId = typeof materialQuery.data?.id === "string" ? materialQuery.data.id : null;
  }

  if (!submissionId && !materialId) {
    return { ok: true as const, found: false as const, source: null, candidate: null };
  }

  let stagingQuery = ctx.supabase
    .from("assessment_final_combined_ai_staging")
    .select("id, anonymous_eval_id, assessment_submission_id, unsubmitted_material_id, normalized_result, disposition, teacher_note, status, imported_at")
    .eq("assessment_milestone_id", milestoneId)
    .eq("organization_id", ctx.profile.organizationId)
    .order("imported_at", { ascending: false })
    .limit(1);
  stagingQuery = submissionId
    ? stagingQuery.eq("assessment_submission_id", submissionId)
    : stagingQuery.eq("unsubmitted_material_id", materialId as string);
  const { data, error } = await stagingQuery.maybeSingle();
  if (error) return { ok: false as const, message: "評価候補を読み込めませんでした。" };
  if (!data) {
    return {
      ok: true as const,
      found: false as const,
      source: submissionId ? ("submission" as const) : ("unsubmitted_material" as const),
      candidate: null,
    };
  }
  return {
    ok: true as const,
    found: true as const,
    source: submissionId ? ("submission" as const) : ("unsubmitted_material" as const),
    candidate: {
      id: data.id as string,
      anonymousEvalId: data.anonymous_eval_id as string,
      disposition: data.disposition as string,
      teacherNote: typeof data.teacher_note === "string" ? data.teacher_note : "",
      view: buildCombinedAiStudentView(data.normalized_result),
      result: data.normalized_result,
    },
  };
}

export async function getUnsubmittedEvaluationMaterialViewAction(
  milestoneId: string,
  studentId: string,
) {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;

  const withReflections = await ctx.supabase
    .from("assessment_unsubmitted_evaluation_materials")
    .select("id, captured_at, case_id, artifact_status, form2_snapshot, form3_snapshot, information_cards, evidence_links, patient_understanding, patient_understanding_saved_at, diagram_snapshot, knowledge_snapshot, field_reflections")
    .eq("assessment_milestone_id", milestoneId)
    .eq("student_user_id", studentId)
    .eq("organization_id", ctx.profile.organizationId)
    .maybeSingle();

  let captureHasReflectionColumn = true;
  let row: Record<string, unknown> | null = null;
  if (withReflections.error) {
    captureHasReflectionColumn = false;
    const legacy = await ctx.supabase
      .from("assessment_unsubmitted_evaluation_materials")
      .select("id, captured_at, case_id, artifact_status, form2_snapshot, form3_snapshot, information_cards, evidence_links, patient_understanding, patient_understanding_saved_at, diagram_snapshot, knowledge_snapshot")
      .eq("assessment_milestone_id", milestoneId)
      .eq("student_user_id", studentId)
      .eq("organization_id", ctx.profile.organizationId)
      .maybeSingle();
    if (legacy.error) {
      return { ok: false as const, message: "評価資料を読み込めませんでした。" };
    }
    row = (legacy.data ?? null) as Record<string, unknown> | null;
  } else {
    row = (withReflections.data ?? null) as Record<string, unknown> | null;
  }

  if (!row) {
    return {
      ok: true as const,
      captured: false as const,
      materialId: null,
      view: emptyUnsubmittedMaterialDisplay(),
    };
  }

  let addonReflections: unknown = undefined;
  const addonQuery = await ctx.supabase
    .from("assessment_unsubmitted_field_reflection_addons")
    .select("field_reflections")
    .eq("material_id", row.id as string)
    .maybeSingle();
  if (!addonQuery.error && addonQuery.data) {
    addonReflections = addonQuery.data.field_reflections;
  }

  return {
    ok: true as const,
    captured: true as const,
    materialId: row.id as string,
    view: buildUnsubmittedMaterialDisplay({
      capturedAt: row.captured_at,
      caseId: row.case_id,
      artifactStatus: row.artifact_status,
      form2Snapshot: row.form2_snapshot,
      form3Snapshot: row.form3_snapshot,
      informationCards: row.information_cards,
      evidenceLinks: row.evidence_links,
      patientUnderstanding: row.patient_understanding,
      patientUnderstandingSavedAt: row.patient_understanding_saved_at,
      diagramSnapshot: row.diagram_snapshot,
      knowledgeSnapshot: row.knowledge_snapshot,
      capturedReflections: captureHasReflectionColumn ? row.field_reflections : undefined,
      addonReflections,
      captureHasReflectionColumn,
    }),
  };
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
