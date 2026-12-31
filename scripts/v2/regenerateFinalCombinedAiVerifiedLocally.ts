/**
 * Verified local regeneration of the 67-person pack.
 * Reuses exportId 3ebb7aa9-8b52-45c4-8f9e-6bf88c98c2e2.
 * Reads production. Does not write production. Does not disable reuse refusal.
 * Run: node scripts/v2/runWithAlias.mjs scripts/v2/regenerateFinalCombinedAiVerifiedLocally.ts
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { loginIdToAuthEmail, normalizeLoginId } from "@/lib/v2/auth/loginId";
import {
  scanAnonymizedDocument,
  splitFinalCombinedAiDocument,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import {
  classifySubmittedSnapshotReflections,
  classifyUnsubmittedCapturedReflections,
} from "@/lib/v2/assessment/finalCombinedFieldReflections";
import { inspectCombinedEvaluationDocument } from "@/lib/v2/assessment/finalCombinedAiIntegrity";
import {
  FINAL_COMBINED_AI_MATERIAL_VERSION,
  FINAL_COMBINED_AI_PROMPT_VERSION,
} from "@/lib/v2/assessment/finalCombinedAiPrompt";
import {
  buildVerifiedLocalRegeneration,
  type CombinedExportManifestRow,
  type CombinedPackedTarget,
} from "@/lib/v2/assessment/finalCombinedVerifiedRegen";

const MILESTONE = "2b03f0ab-850a-4ff9-a104-4fd57f71e43a";
const EXPORT_ID = "3ebb7aa9-8b52-45c4-8f9e-6bf88c98c2e2";
const PRESERVED = "/Users/taishifukushima/Desktop/最終評価67名_考察反映版_外部提出禁止";
const OUT = "/Users/taishifukushima/Desktop/最終評価67名_判定改善_外部提出禁止";
const MAP_IN = "/Users/taishifukushima/Documents/NurseCompass/nurse-compass/tmp/0041-pack/regen-mapping.local.json";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function identityStrings(profile: Record<string, unknown>): string[] {
  const values = [profile.display_name, profile.student_number, profile.login_id];
  if (typeof profile.display_name === "string") values.push(profile.display_name.replace(/\s+/g, ""));
  return values.filter((value): value is string => typeof value === "string" && value.trim().length >= 2);
}

function patientNameOf(form2: unknown): string | null {
  const basic = asRecord(asRecord(form2)?.basicInformation);
  return typeof basic?.patientName === "string" ? basic.patientName : null;
}

function preservedStudents() {
  const pack = JSON.parse(readFileSync(`${PRESERVED}/final-combined-ai-67.json`, "utf8")) as {
    exportId: string;
    parts: Array<{
      promptVersion?: string;
      materialFingerprint?: string;
      students: Array<{ anonymousEvalId: string }>;
    }>;
  };
  const students = pack.parts.flatMap((part) => part.students);
  const fingerprints = [...new Set(pack.parts.map((part) => part.materialFingerprint))];
  const promptVersions = [...new Set(pack.parts.map((part) => part.promptVersion))];
  return { pack, students, fingerprints, promptVersions };
}

async function main() {
  if (!existsSync(PRESERVED)) throw new Error("preserved_pack_missing");
  if (existsSync(OUT)) throw new Error("output_folder_already_exists");
  if (FINAL_COMBINED_AI_PROMPT_VERSION !== "final-combined.2026.12.31.4") {
    throw new Error("prompt_version_mismatch");
  }
  if (FINAL_COMBINED_AI_MATERIAL_VERSION !== "final-combined.material.2026.12.31.4") {
    throw new Error("material_version_mismatch");
  }

  const preserved = preservedStudents();
  if (preserved.pack.exportId !== EXPORT_ID) throw new Error("preserved_export_mismatch");
  if (preserved.students.length !== 67) throw new Error("preserved_count_mismatch");
  if (preserved.fingerprints.length !== 1 || !preserved.fingerprints[0]) throw new Error("preserved_fingerprint_mismatch");
  if (preserved.promptVersions.length !== 1 || preserved.promptVersions[0] !== "final-combined.2026.12.31") {
    throw new Error("preserved_prompt_mismatch");
  }

  const mapping = JSON.parse(readFileSync(MAP_IN, "utf8")) as {
    exportId: string;
    manifest: CombinedExportManifestRow[];
    trial: Array<{ anonymousEvalId: string; role: string }>;
  };
  if (mapping.exportId !== EXPORT_ID || mapping.manifest.length !== 67) throw new Error("mapping_mismatch");

  const env = Object.fromEntries(
    readFileSync(".env.local", "utf8")
      .split("\n")
      .filter((line) => line && !line.startsWith("#") && line.includes("="))
      .map((line) => {
        const index = line.indexOf("=");
        return [line.slice(0, index), line.slice(index + 1).replace(/^"|"$/g, "")];
      }),
  );
  const seeds = JSON.parse(readFileSync("scripts/v2/seed-users.local.json", "utf8")) as Array<{
    loginId: string;
    password: string;
  }>;
  const teacherSeed = seeds.find((row) => row.loginId === "teacher01");
  if (!teacherSeed) throw new Error("teacher_seed_missing");
  const client = createClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const email = loginIdToAuthEmail(normalizeLoginId(teacherSeed.loginId), env.V2_AUTH_EMAIL_DOMAIN);
  const signed = await client.auth.signInWithPassword({ email, password: teacherSeed.password });
  if (signed.error || !signed.data.session) throw new Error("teacher_login_failed");

  const { data: teacherProfile, error: teacherError } = await client
    .from("profiles")
    .select("id, role, organization_id, is_active")
    .eq("id", signed.data.session.user.id)
    .maybeSingle();
  if (teacherError || !teacherProfile || (teacherProfile.role !== "teacher" && teacherProfile.role !== "admin")) {
    throw new Error("teacher_profile_missing");
  }

  const { data: exportsBefore, error: exportReadError } = await client
    .from("assessment_final_combined_ai_exports")
    .select("id, manifest, target_count, exported_at")
    .eq("assessment_milestone_id", MILESTONE)
    .order("exported_at", { ascending: false });
  if (exportReadError) throw new Error("exports_unreadable");
  if ((exportsBefore ?? []).length !== 2) throw new Error("unexpected_export_count");
  const currentExport = (exportsBefore ?? []).find((row) => row.id === EXPORT_ID);
  if (!currentExport || !Array.isArray(currentExport.manifest) || currentExport.target_count !== 67) {
    throw new Error("current_export_unreadable");
  }
  const dbManifest = currentExport.manifest as CombinedExportManifestRow[];
  const mappingIds = mapping.manifest.map((row) => row.anonymousEvalId).slice().sort().join(",");
  const dbIds = dbManifest.map((row) => row.anonymousEvalId).slice().sort().join(",");
  const preservedIds = preserved.students.map((student) => student.anonymousEvalId).slice().sort().join(",");
  if (mappingIds !== dbIds || mappingIds !== preservedIds) throw new Error("anonymous_id_mapping_mismatch");

  const { data: candidates, error: candidateError } = await client
    .from("assessment_evaluation_candidates")
    .select("submission_id, student_user_id")
    .eq("assessment_milestone_id", MILESTONE);
  if (candidateError) throw new Error("candidates_unreadable");
  const candidateRows = candidates ?? [];
  const candidateStudentIds = [...new Set(candidateRows.map((row) => row.student_user_id as string))];
  const { data: candidateProfiles, error: candidateProfileError } = await client
    .from("profiles")
    .select("id, display_name, student_number, login_id, exclude_from_assessment, role, is_active")
    .in("id", candidateStudentIds);
  if (candidateProfileError) throw new Error("profiles_unreadable");
  const profileById = new Map((candidateProfiles ?? []).map((row) => [row.id as string, row as Record<string, unknown>]));
  const eligible = candidateRows.filter((row) => {
    const profile = profileById.get(row.student_user_id as string);
    return profile?.role === "student" && profile.is_active === true && profile.exclude_from_assessment !== true;
  });
  if (eligible.length !== 66) throw new Error("eligible_count_mismatch");

  const submissionIds = eligible.map((row) => row.submission_id as string);
  const snapshotById = new Map<string, Record<string, unknown>>();
  for (let index = 0; index < submissionIds.length; index += 8) {
    const chunk = submissionIds.slice(index, index + 8);
    const { data, error } = await client.from("assessment_submissions").select("id, snapshot").in("id", chunk);
    if (error) throw new Error("snapshots_unreadable");
    for (const row of data ?? []) snapshotById.set(row.id as string, (row.snapshot ?? {}) as Record<string, unknown>);
  }
  if (snapshotById.size !== 66) throw new Error("snapshot_count_mismatch");

  const captureBySubmission = new Map<string, unknown>();
  for (let index = 0; index < submissionIds.length; index += 8) {
    const chunk = submissionIds.slice(index, index + 8);
    const { data, error } = await client
      .from("assessment_final_related_diagram_captures")
      .select("assessment_submission_id, diagram_snapshot")
      .in("assessment_submission_id", chunk);
    if (error) throw new Error("captures_unreadable");
    for (const row of data ?? []) captureBySubmission.set(row.assessment_submission_id as string, row.diagram_snapshot);
  }
  if (captureBySubmission.size !== 66) throw new Error("capture_count_mismatch");

  const { data: materials, error: materialError } = await client
    .from("assessment_unsubmitted_evaluation_materials")
    .select("id, student_user_id, form2_snapshot, form3_snapshot, information_cards, evidence_links, patient_understanding, diagram_snapshot, field_reflections, academic_year, case_id")
    .eq("assessment_milestone_id", MILESTONE);
  if (materialError) throw new Error("materials_unreadable");
  if ((materials ?? []).length !== 1) throw new Error("material_count_mismatch");
  const material = materials![0] as Record<string, unknown>;

  const { data: addons, error: addonError } = await client
    .from("assessment_unsubmitted_field_reflection_addons")
    .select("material_id, field_reflections, audit")
    .eq("material_id", material.id as string);
  if (addonError) throw new Error("addon_unreadable");
  if ((addons ?? []).length !== 1) throw new Error("addon_count_mismatch");
  const addon = addons![0] as Record<string, unknown>;

  const { data: orgProfiles, error: orgProfileError } = await client
    .from("profiles")
    .select("id, display_name, student_number, login_id")
    .eq("organization_id", teacherProfile.organization_id)
    .eq("role", "student");
  if (orgProfileError) throw new Error("org_profiles_unreadable");
  const { data: materialProfile } = await client
    .from("profiles")
    .select("id, display_name, student_number, login_id")
    .eq("id", material.student_user_id as string)
    .maybeSingle();
  if (materialProfile) profileById.set(materialProfile.id as string, materialProfile as Record<string, unknown>);

  const secrets: string[] = [];
  for (const profile of orgProfiles ?? []) secrets.push(...identityStrings(profile as Record<string, unknown>));

  const packed: CombinedPackedTarget[] = [];
  for (const row of eligible) {
    const snapshot = snapshotById.get(row.submission_id as string) ?? {};
    const profile = profileById.get(row.student_user_id as string) ?? {};
    const patientName = patientNameOf(snapshot.form2);
    if (patientName) secrets.push(patientName);
    packed.push({
      anonymousEvalId: "",
      submissionId: row.submission_id as string,
      materialId: null,
      source: "submitted",
      form2: snapshot.form2 ?? null,
      form3: snapshot.form3 ?? null,
      informationCards: Array.isArray(snapshot.informationCards) ? snapshot.informationCards : [],
      evidenceLinks: Array.isArray(snapshot.form2EvidenceLinks) ? snapshot.form2EvidenceLinks : [],
      fieldReflections: classifySubmittedSnapshotReflections(snapshot),
      patientUnderstanding: snapshot.patientUnderstanding ?? null,
      relatedDiagram: captureBySubmission.get(row.submission_id as string) ?? null,
      redact: identityStrings(profile),
      patientName,
    });
  }

  const unsubmittedProfile = profileById.get(material.student_user_id as string) ?? {};
  const unsubmittedPatient = patientNameOf(material.form2_snapshot);
  if (unsubmittedPatient) secrets.push(unsubmittedPatient);
  packed.push({
    anonymousEvalId: "",
    submissionId: null,
    materialId: material.id as string,
    source: "unsubmitted_teacher_capture",
    form2: material.form2_snapshot ?? null,
    form3: material.form3_snapshot ?? null,
    informationCards: Array.isArray(material.information_cards) ? material.information_cards : [],
    evidenceLinks: Array.isArray(material.evidence_links) ? material.evidence_links : [],
    fieldReflections: classifyUnsubmittedCapturedReflections({
      capturedRows: material.field_reflections,
      addonRows: addon.field_reflections,
      captureHasColumn: true,
    }),
    patientUnderstanding: material.patient_understanding ?? null,
    relatedDiagram: material.diagram_snapshot ?? null,
    redact: identityStrings(unsubmittedProfile),
    patientName: unsubmittedPatient,
  });
  if (packed.length !== 67) throw new Error("packed_count_mismatch");

  const verified = buildVerifiedLocalRegeneration({
    exportId: EXPORT_ID,
    expectedExportId: EXPORT_ID,
    packed,
    manifest: mapping.manifest,
    preservedAnonymousIds: preserved.students.map((student) => student.anonymousEvalId),
    preservedFingerprint: preserved.fingerprints[0],
  });
  if (!verified.ok) throw new Error(verified.issues[0]?.message ?? "verified_regen_failed");

  const document = verified.document;
  const originals = document.students.map((student) => {
    const source = packed.find((row) => {
      const mapped = mapping.manifest.find((item) => item.anonymousEvalId === student.anonymousEvalId);
      return mapped && ((row.submissionId && row.submissionId === mapped.submissionId) || (row.materialId && row.materialId === mapped.materialId));
    });
    return {
      anonymousEvalId: student.anonymousEvalId,
      source: student.source,
      form2: source?.form2 ?? null,
      form3: source?.form3 ?? null,
      relatedDiagram: source?.relatedDiagram ?? null,
      informationCards: source?.informationCards ?? [],
      evidenceLinks: source?.evidenceLinks ?? [],
    };
  });
  const integrity = inspectCombinedEvaluationDocument(originals, document);
  const scan = scanAnonymizedDocument(document, secrets);
  if (
    integrity.students !== 67
    || integrity.duplicateAnonymousIds !== 0
    || integrity.form2Saved !== 67
    || integrity.form3Saved !== 66
    || integrity.diagramSaved !== 66
    || integrity.exportLostForm3Refs !== 0
    || integrity.exportChangedIds !== 0
    || scan.knownIdentity !== 0
  ) {
    throw new Error("integrity_failed");
  }

  const { data: exportsAfter } = await client
    .from("assessment_final_combined_ai_exports")
    .select("id")
    .eq("assessment_milestone_id", MILESTONE);
  if ((exportsAfter ?? []).length !== 2) throw new Error("production_export_changed");

  mkdirSync(OUT, { recursive: true });
  mkdirSync(`${OUT}/試行5名`, { recursive: true });
  writeFileSync(`${OUT}/00_外部提出禁止.txt`, "このフォルダの学生資料は外部へ出さないでください。対応表は置いていません。旧プロンプト資料とは別フォルダです。\n");
  const parts = splitFinalCombinedAiDocument(document, 10).map((part, index) => ({
    ...part,
    part: index + 1,
  }));
  writeFileSync(`${OUT}/final-combined-ai-67.json`, JSON.stringify({ exportId: EXPORT_ID, parts }, null, 2));
  for (const part of parts) {
    writeFileSync(`${OUT}/part-0${part.part}.json`, JSON.stringify(part, null, 2));
  }
  for (const trial of mapping.trial) {
    const student = document.students.find((row) => row.anonymousEvalId === trial.anonymousEvalId);
    if (!student) throw new Error("trial_student_missing");
    writeFileSync(
      `${OUT}/試行5名/${trial.anonymousEvalId}.json`,
      JSON.stringify({ ...document, students: [student] }, null, 2),
    );
  }
  writeFileSync(`${OUT}/試行5名選定.json`, JSON.stringify({
    selectionBasis: "same five anonymous IDs as the preserved reflection pack",
    students: mapping.trial.map((item) => ({ anonymousEvalId: item.anonymousEvalId, role: item.role })),
    mappingIncluded: false,
    realStudentBodiesSentExternally: false,
    realStudentEvaluationStarted: false,
  }, null, 2));

  const verification = {
    ...verified.verification,
    preservedFolder: PRESERVED,
    preservedPromptVersion: "final-combined.2026.12.31",
    preservedFingerprint: preserved.fingerprints[0],
    fingerprintMatched: document.materialFingerprint === preserved.fingerprints[0],
    anonymousIdsMatched: true,
    citationCatalogPresent: document.students.every((student) => Array.isArray(student.citationCatalog) && student.citationCatalog.length > 0),
    uniqueAnonymousIds: new Set(document.students.map((student) => student.anonymousEvalId)).size,
    integrity,
    anonymization: scan,
    exportRowsAfter: (exportsAfter ?? []).length,
    productionWrite: false,
    reuseRefusalDisabled: false,
    realStudentEvaluationStarted: false,
    externalSend: false,
    oldFolderUntouched: existsSync(`${PRESERVED}/final-combined-ai-67.json`),
    mappingIncludedInPack: false,
    caseOriginalAttached: false,
  };
  writeFileSync(`${OUT}/検証結果.json`, JSON.stringify(verification, null, 2));
  writeFileSync("tmp/0041-pack/verified-regen-record.local.json", JSON.stringify({
    exportId: EXPORT_ID,
    promptVersion: document.promptVersion,
    materialVersion: document.materialVersion,
    previousPromptVersion: "final-combined.2026.12.31",
    materialFingerprint: document.materialFingerprint,
    preservedFingerprint: preserved.fingerprints[0],
    fingerprintMatched: true,
    anonymousIdsMatched: true,
    productionWrite: false,
    outputFolder: OUT,
  }, null, 2));
  console.log(JSON.stringify({
    exportId: EXPORT_ID,
    promptVersion: document.promptVersion,
    materialVersion: document.materialVersion,
    materialFingerprint: document.materialFingerprint,
    fingerprintMatched: true,
    anonymousIdsMatched: true,
    studentCount: document.students.length,
    citationCatalogPresent: verification.citationCatalogPresent,
    productionWrite: false,
    outputFolder: OUT,
  }));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "verified_regen_failed");
  process.exit(1);
});
