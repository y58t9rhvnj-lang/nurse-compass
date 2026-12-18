/**
 * Read-only preparation of the 67-person anonymized package.
 * Does not write to the database. The ID map is kept outside the ChatGPT folder.
 * Run: node scripts/v2/runWithAlias.mjs scripts/v2/prepareFinalCombinedAiReadonly.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import {
  anonymousEvalId,
  buildFinalCombinedAiDocument,
  scanAnonymizedText,
  type CombinedEvaluationMaterial,
} from "@/lib/v2/assessment/finalCombinedEvaluation";

const MILESTONE = "2b03f0ab-850a-4ff9-a104-4fd57f71e43a";
const OUT = "/Users/taishifukushima/Desktop/最終評価67名_匿名評価資料_外部提出禁止";
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split("\n")
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => {
      const index = line.indexOf("=");
      return [line.slice(0, index), line.slice(index + 1)];
    }),
);
const base = env.NEXT_PUBLIC_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;

async function get(path: string): Promise<unknown> {
  const response = await fetch(`${base}/rest/v1/${path}`, {
    method: "GET",
    headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" },
  });
  const text = await response.text();
  if (!response.ok) {
    const error = new Error(`read_failed_${response.status}`) as Error & { status: number };
    error.status = response.status;
    throw error;
  }
  return JSON.parse(text) as unknown;
}

function asRows(value: unknown): Array<Record<string, unknown>> {
  return Array.isArray(value) ? value.filter((row) => row && typeof row === "object") as Array<Record<string, unknown>> : [];
}

function textCount(value: unknown, key: string): number {
  if (!value || typeof value !== "object") return 0;
  const field = (value as Record<string, unknown>)[key];
  return typeof field === "string" && field.trim().length > 0 ? 1 : 0;
}

function patientName(form2: unknown): string {
  if (!form2 || typeof form2 !== "object") return "";
  const basic = (form2 as { basicInformation?: { patientName?: unknown } }).basicInformation;
  return typeof basic?.patientName === "string" ? basic.patientName.trim() : "";
}

function isCaseLabel(value: string): boolean {
  return value === "" || value === "A" || value === "患者A" || value === "患者Ａ" || value === "SP-001";
}

async function main() {
  const milestoneRows = asRows(await get(
    `assessment_milestones?id=eq.${MILESTONE}&select=organization_id,assessment_cycle_id`,
  ));
  const organizationId = String(milestoneRows[0]?.organization_id ?? "");
  const candidates = asRows(await get(
    `assessment_evaluation_candidates?assessment_milestone_id=eq.${MILESTONE}&select=submission_id,student_user_id`,
  ));
  const profiles = asRows(await get(
    `profiles?organization_id=eq.${organizationId}&role=eq.student&select=id,display_name,student_number,login_id,is_active,exclude_from_assessment`,
  ));
  const profileById = new Map(profiles.map((row) => [String(row.id), row]));
  const eligible = candidates.filter((row) => {
    const profile = profileById.get(String(row.student_user_id));
    return profile?.is_active === true && profile.exclude_from_assessment !== true;
  });
  const unsubmitted = profiles.find((row) => row.student_number === "12515023");
  const overlap = eligible.some((row) => String(row.student_user_id) === String(unsubmitted?.id));

  const submissionIds = eligible.map((row) => String(row.submission_id));
  const snapshots = new Map<string, Record<string, unknown>>();
  for (let index = 0; index < submissionIds.length; index += 10) {
    const chunk = submissionIds.slice(index, index + 10);
    const rows = asRows(await get(
      `assessment_submissions?id=in.(${chunk.join(",")})&select=id,snapshot`,
    ));
    for (const row of rows) snapshots.set(String(row.id), (row.snapshot ?? {}) as Record<string, unknown>);
  }

  let frozenDiagramReadable = false;
  const captures = new Map<string, unknown>();
  try {
    const rows = asRows(await get(
      `assessment_final_related_diagram_captures?assessment_submission_id=in.(${submissionIds.slice(0, 1).join(",")})&select=assessment_submission_id,diagram_snapshot`,
    ));
    frozenDiagramReadable = true;
    for (const row of rows) captures.set(String(row.assessment_submission_id), row.diagram_snapshot);
    if (submissionIds.length > 1) {
      for (let index = 1; index < submissionIds.length; index += 10) {
        const chunk = submissionIds.slice(index, index + 10);
        const more = asRows(await get(
          `assessment_final_related_diagram_captures?assessment_submission_id=in.(${chunk.join(",")})&select=assessment_submission_id,diagram_snapshot`,
        ));
        for (const row of more) captures.set(String(row.assessment_submission_id), row.diagram_snapshot);
      }
    }
  } catch (error) {
    frozenDiagramReadable = false;
    if (!(error instanceof Error) || !("status" in error) || (error as { status?: number }).status !== 403) {
      throw error;
    }
  }

  const form2Rows = unsubmitted
    ? asRows(await get(
      `form2_records?user_id=eq.${unsubmitted.id}&organization_id=eq.${organizationId}&select=version,updated_at,payload`,
    ))
    : [];
  const form3Count = unsubmitted
    ? asRows(await get(`form3_records?user_id=eq.${unsubmitted.id}&select=id`)).length
    : -1;

  const secrets: string[] = [];
  for (const profile of profiles) {
    for (const value of [profile.display_name, profile.student_number, profile.login_id]) {
      if (typeof value === "string" && value.trim().length >= 2) {
        secrets.push(value.trim());
        secrets.push(value.replace(/\s+/g, ""));
      }
    }
  }
  const sectionCounts = {
    familyBackground: 0,
    schoolHistory: 0,
    employmentHistory: 0,
    patientNameBeyondCaseLabel: 0,
  };
  for (const snapshot of snapshots.values()) {
    const history = (snapshot.form2 as { history?: unknown } | undefined)?.history;
    sectionCounts.familyBackground += textCount(history, "familyBackground");
    sectionCounts.schoolHistory += textCount(history, "schoolHistory");
    sectionCounts.employmentHistory += textCount(history, "employmentHistory");
    const name = patientName(snapshot.form2);
    if (!isCaseLabel(name)) {
      sectionCounts.patientNameBeyondCaseLabel += 1;
      secrets.push(name);
    }
  }
  const unsubmittedForm2 = form2Rows[0]?.payload ?? null;
  const unsubmittedName = patientName(unsubmittedForm2);
  if (!isCaseLabel(unsubmittedName)) secrets.push(unsubmittedName);

  const secret = randomUUID();
  const materials: CombinedEvaluationMaterial[] = [];
  const mapping: Array<Record<string, string | null>> = [];
  for (const row of eligible) {
    const snapshot = snapshots.get(String(row.submission_id)) ?? {};
    const anon = anonymousEvalId(secret, `submission:${row.submission_id}`);
    materials.push({
      anonymousEvalId: anon,
      source: "submitted",
      form2: snapshot.form2 ?? null,
      form3: snapshot.form3 ?? null,
      informationCards: Array.isArray(snapshot.informationCards) ? snapshot.informationCards : [],
      evidenceLinks: Array.isArray(snapshot.form2EvidenceLinks) ? snapshot.form2EvidenceLinks : [],
      patientUnderstanding: snapshot.patientUnderstanding ?? null,
      relatedDiagram: captures.get(String(row.submission_id)) ?? null,
      redact: secrets,
    });
    mapping.push({
      anonymousEvalId: anon,
      submissionId: String(row.submission_id),
      materialId: null,
    });
  }
  if (unsubmitted && !overlap) {
    const anon = anonymousEvalId(secret, `student:${unsubmitted.id}`);
    materials.push({
      anonymousEvalId: anon,
      source: "unsubmitted_teacher_capture",
      form2: unsubmittedForm2,
      form3: null,
      informationCards: [],
      evidenceLinks: [],
      patientUnderstanding: null,
      relatedDiagram: null,
      redact: secrets,
    });
    mapping.push({ anonymousEvalId: anon, submissionId: null, materialId: null, localOnly: "unsubmitted" });
  }

  const document = buildFinalCombinedAiDocument(materials);
  const scan = scanAnonymizedText(JSON.stringify(document), secrets);
  const unsubmittedStudent = document.students.find((student) => student.source === "unsubmitted_teacher_capture");
  const summary = {
    candidates: candidates.length,
    eligibleSubmitted: eligible.length,
    excludedCandidates: candidates.length - eligible.length,
    unsubmittedIncluded: unsubmitted && !overlap ? 1 : 0,
    overlap,
    unsubmittedForm2Saved: form2Rows.length === 1,
    unsubmittedForm3Rows: form3Count,
    unsubmittedForm3Status: unsubmittedStudent?.form3.status ?? null,
    unsubmittedDiagramStatus: unsubmittedStudent?.relatedDiagram.status ?? null,
    frozenDiagramReadable,
    frozenDiagramsAttached: captures.size,
    packageWritten: false,
    identityScan: scan,
    freeTextSectionsPresent: sectionCounts,
  };

  const identityClean = scan.knownIdentity === 0 && scan.email === 0 && scan.phone === 0 && scan.labeledStudentId === 0;
  const complete = frozenDiagramReadable && captures.size === eligible.length && summary.unsubmittedIncluded === 1 && identityClean && !overlap;
  mkdirSync(OUT, { recursive: true });
  if (complete) {
    writeFileSync(`${OUT}/匿名評価資料.json`, JSON.stringify({ ...document, externalSend: false }, null, 2));
    writeFileSync(`${OUT}/対応表.json`, JSON.stringify(mapping, null, 2));
    summary.packageWritten = true;
  }
  writeFileSync(`${OUT}/作成状況.json`, JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : "read_failed");
  process.exit(1);
});
