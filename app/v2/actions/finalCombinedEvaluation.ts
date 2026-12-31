"use server";

import { randomUUID } from "crypto";
import { getCurrentProfile } from "@/lib/v2/auth/currentUser";
import { isSupabaseConfigured } from "@/lib/v2/env";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import {
  anonymousEvalId,
  buildFinalCombinedAiDocument,
  readFinalCombinedAiImport,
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
  const document = buildFinalCombinedAiDocument(packed);
  return {
    ok: true as const,
    exportId: recordedRow.exportId,
    count: packed.length,
    document: { exportId: recordedRow.exportId, ...document },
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
  const manifest = latest.manifest as Array<{ anonymousEvalId?: string; submissionId?: string | null; materialId?: string | null }>;
  const bySubmission = new Map(manifest.filter((row) => row.submissionId).map((row) => [row.submissionId as string, row.anonymousEvalId]));
  const byMaterial = new Map(manifest.filter((row) => row.materialId).map((row) => [row.materialId as string, row.anonymousEvalId]));
  const packed: CombinedEvaluationMaterial[] = [];
  for (const row of loaded.packed) {
    const anon = row.submissionId ? bySubmission.get(row.submissionId) : byMaterial.get(row.materialId ?? "");
    if (!anon) {
      return { ok: false as const, message: "既存の対応表と現在の対象が一致しません。新しい書き出し記録が必要です。" };
    }
    packed.push({ ...row, anonymousEvalId: anon });
  }
  if (packed.length !== latest.target_count || packed.length !== manifest.length) {
    return { ok: false as const, message: "既存の書き出し件数と現在の対象件数が一致しません。新しい書き出し記録が必要です。" };
  }
  const document = buildFinalCombinedAiDocument(packed);
  return {
    ok: true as const,
    reusedExport: true as const,
    exportId: latest.id,
    count: packed.length,
    packed,
    document: { exportId: latest.id, ...document },
  };
}

export async function storeFinalCombinedAiRebuildLocallyAction(milestoneId: string) {
  if (process.env.NODE_ENV !== "development") {
    return { ok: false as const, message: "この再生成は開発環境だけで使います。" };
  }
  const rebuilt = await rebuildFinalCombinedAiReadOnlyAction(milestoneId);
  if (!rebuilt.ok) return rebuilt;
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const { inspectCombinedEvaluationDocument } = await import("@/lib/v2/assessment/finalCombinedAiIntegrity");
  const { cohortPatientNames, scanAnonymizedDocument } = await import("@/lib/v2/assessment/finalCombinedEvaluation");
  const dir = "/Users/taishifukushima/Desktop/最終評価67名_匿名評価資料_外部提出禁止/再生成";
  mkdirSync(dir, { recursive: true });
  const students = rebuilt.document.students;
  const size = 10;
  const parts = [];
  for (let index = 0; index < students.length; index += size) {
    parts.push({ ...rebuilt.document, part: parts.length + 1, students: students.slice(index, index + size) });
  }
  writeFileSync(`${dir}/final-combined-ai-67.json`, JSON.stringify({ exportId: rebuilt.exportId, parts }, null, 2));
  for (const part of parts) {
    writeFileSync(`${dir}/part-${String(part.part).padStart(2, "0")}.json`, JSON.stringify(part, null, 2));
  }
  const integrity = inspectCombinedEvaluationDocument(rebuilt.packed, rebuilt.document);
  const secrets = [
    ...rebuilt.packed.flatMap((row) => row.redact),
    ...cohortPatientNames(rebuilt.packed),
    ...rebuilt.packed.map((row) => row.patientName ?? "").filter((name) => name.trim().length === 1),
  ];
  const scan = scanAnonymizedDocument(rebuilt.document, secrets);
  const remainingPatientNames = cohortPatientNames(rebuilt.packed)
    .filter((name) => JSON.stringify(rebuilt.document.students).includes(name)).length;
  const review = {
    shortPatientNameBareHitsNotReplaced: scan.shortPatientNameHits,
    remainingKnownIdentity: scan.knownIdentity,
    remainingPatientNameVariants: remainingPatientNames,
    remainingEmail: scan.email,
    remainingPhone: scan.phone,
    remainingLabeledStudentId: scan.labeledStudentId,
    remainingSchool: scan.school,
    remainingWorkplace: scan.workplace,
    remainingFamilyName: scan.familyName,
    visualReviewItems: remainingPatientNames + scan.knownIdentity + scan.email + scan.phone + scan.labeledStudentId + scan.school + scan.workplace + scan.familyName,
  };
  const report = {
    exportId: rebuilt.exportId,
    reusedExport: true,
    recordedNewExport: false,
    recaptured: false,
    externalSend: false,
    integrity,
    review,
    packageWritten: true,
  };
  writeFileSync(`${dir}/検証結果.json`, JSON.stringify(report, null, 2));
  writeFileSync(`${dir}/要確認.json`, JSON.stringify(review, null, 2));
  return { ok: true as const, ...report };
}

export async function importFinalCombinedAiAction(file: unknown, coverage: "complete" | "partial") {
  const ctx = await requireTeacher();
  if (!ctx.ok) return ctx;
  const envelope = readFinalCombinedAiImport(file);
  if ("ok" in envelope) return { ok: false as const, message: envelope.issues[0]?.message ?? "結果の形式を確認してください。", issues: envelope.issues };
  const exportId = envelope.exportId;
  const results = envelope.results;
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
  const materialsByAnonymousId: Record<string, { form3?: unknown; relatedDiagram?: unknown }> = {};
  for (const row of loaded.packed) {
    const mapped = manifestRows.find((item) =>
      (row.submissionId && item.submissionId === row.submissionId) ||
      (row.materialId && item.materialId === row.materialId),
    );
    if (!mapped?.anonymousEvalId) {
      return { ok: false as const, message: "書き出しの対応表と現在の資料が一致しません。" };
    }
    materialsByAnonymousId[mapped.anonymousEvalId] = { form3: row.form3, relatedDiagram: row.relatedDiagram };
  }
  const validated = validateFinalCombinedAiResults({ results, expectedIds, coverage, materialsByAnonymousId });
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
