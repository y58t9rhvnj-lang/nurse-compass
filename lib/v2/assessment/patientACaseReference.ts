/**
 * Student-visible Patient A (SP-001) reference for combined evaluation.
 * Teacher-only materials, model answers, Gold, and coach prompts are omitted.
 * This reference is not part of the student-material fingerprint.
 */

import { getChartData } from "@/lib/chartData";
import { getCompassPatientFacts } from "@/lib/compassPatientData";
import { getConversationReference } from "@/lib/patientFacingData";
import { PATIENTS } from "@/lib/wardData";

export const PATIENT_A_CASE_REFERENCE_VERSION = "patient-a.sp-001.in-app.2026.07.15" as const;
export const PATIENT_A_CASE_ID = "SP-001" as const;
export const PATIENT_A_PATIENT_ID = "A" as const;

export type CaseReferenceCatalogEntry = {
  referenceId: string;
  fieldPath: string;
};

export type PatientACaseReference = {
  caseId: typeof PATIENT_A_CASE_ID;
  patientId: typeof PATIENT_A_PATIENT_ID;
  referenceVersion: typeof PATIENT_A_CASE_REFERENCE_VERSION;
  source: "nurse-compass-in-app";
  studentVisible: true;
  excluded: string[];
  lecturePeriodDiff: {
    firstLectureCommit: "63e2577";
    firstLectureDate: "2026-07-12";
    stableFromCommit: "786d1be";
    stableFromDate: "2026-07-15";
    currentMatchesStableRelease: true;
    chartChangedBetweenFirstLectureAndStableRelease: true;
    conversationChangedBetweenFirstLectureAndStableRelease: true;
    unchangedAfterStableRelease: true;
    note: string;
  };
  ward: Record<string, unknown>;
  compass: ReturnType<typeof getCompassPatientFacts>;
  chart: ReturnType<typeof getChartData>;
  conversation: ReturnType<typeof getConversationReference>;
  catalog: CaseReferenceCatalogEntry[];
};

function slug(value: string): string {
  return value.replace(/\s+/g, "_").replace(/[./]/g, "_");
}

function pushId(catalog: CaseReferenceCatalogEntry[], fieldPath: string) {
  catalog.push({ referenceId: fieldPath, fieldPath });
}

function catalogForReference(reference: Omit<PatientACaseReference, "catalog">): CaseReferenceCatalogEntry[] {
  const catalog: CaseReferenceCatalogEntry[] = [];
  pushId(catalog, "caseReference.ward");
  for (const key of Object.keys(reference.ward)) {
    pushId(catalog, `caseReference.ward.${key}`);
  }
  pushId(catalog, "caseReference.compass");
  pushId(catalog, "caseReference.chart.patientInfo");
  reference.chart.lifeHistory.forEach((item, index) => {
    pushId(catalog, `caseReference.chart.lifeHistory.${index}.${slug(item.title)}`);
  });
  reference.chart.episodes.forEach((item, index) => {
    pushId(catalog, `caseReference.chart.episodes.${index}.${slug(item.date)}`);
  });
  reference.chart.clinicalRecords.forEach((item, index) => {
    pushId(catalog, `caseReference.chart.clinicalRecords.${item.id ?? `index-${index}`}`);
  });
  reference.chart.nursingRecords.forEach((item, index) => {
    pushId(catalog, `caseReference.chart.nursingRecords.${item.id ?? item.nursingRecordId ?? `index-${index}`}`);
  });
  reference.chart.nursingPlanItems.forEach((item) => {
    pushId(catalog, `caseReference.chart.nursingPlanItems.${slug(item.problemNumber)}`);
  });
  reference.chart.nursingSummaries.forEach((item) => {
    pushId(catalog, `caseReference.chart.nursingSummaries.${item.id}`);
  });
  reference.chart.otRecords.forEach((item, index) => {
    pushId(catalog, `caseReference.chart.otRecords.${index}.${slug(item.date)}`);
  });
  reference.chart.pswRecords.forEach((item, index) => {
    pushId(catalog, `caseReference.chart.pswRecords.${index}.${slug(item.date)}`);
  });
  reference.chart.flowsheet.forEach((item) => {
    pushId(catalog, `caseReference.chart.flowsheet.${slug(item.date)}`);
  });
  reference.chart.exams.forEach((item, index) => {
    pushId(catalog, `caseReference.chart.exams.${index}.${slug(item.date)}.${slug(item.category)}`);
  });
  reference.chart.prescriptionOrders.forEach((item, index) => {
    pushId(catalog, `caseReference.chart.prescriptionOrders.${index}.${slug(item.datetime)}`);
  });
  reference.chart.prescriptionHistory.forEach((item, index) => {
    pushId(catalog, `caseReference.chart.prescriptionHistory.${index}.${slug(item.date)}`);
  });
  reference.chart.summaries.forEach((item) => {
    pushId(catalog, `caseReference.chart.summaries.${item.id}`);
  });
  reference.chart.clinicalDocuments.forEach((item) => {
    pushId(catalog, `caseReference.chart.clinicalDocuments.${item.id}`);
  });
  reference.chart.formDocuments.forEach((item) => {
    pushId(catalog, `caseReference.chart.formDocuments.${item.id}`);
  });
  pushId(catalog, "caseReference.conversation.observation");
  reference.conversation.topics.forEach((topic, topicIndex) => {
    topic.replies.forEach((_, replyIndex) => {
      pushId(catalog, `caseReference.conversation.topics.${topicIndex}.${slug(topic.topic)}.${replyIndex}`);
    });
  });
  return catalog;
}

export function buildPatientACaseReference(): PatientACaseReference {
  const patient = PATIENTS.A;
  const profile = patient.profile
    ? {
        lifeHistory: patient.profile.lifeHistory ?? null,
        story: patient.profile.story ?? null,
        values: patient.profile.values ?? [],
        worries: patient.profile.worries ?? [],
        dischargeHope: patient.profile.dischargeHope ?? null,
        personality: patient.profile.personality ?? null,
        family: patient.profile.family ?? null,
        hobbies: patient.profile.hobbies ?? [],
        dailyRhythm: patient.profile.dailyRhythm ?? null,
        strengths: patient.profile.strengths ?? [],
      }
    : null;
  const reference = {
    caseId: PATIENT_A_CASE_ID,
    patientId: PATIENT_A_PATIENT_ID,
    referenceVersion: PATIENT_A_CASE_REFERENCE_VERSION,
    source: "nurse-compass-in-app" as const,
    studentVisible: true as const,
    excluded: [
      "coachQuestions",
      "coachPrompt",
      "conversationCoachDirections",
      "Gold",
      "teacherInsights",
      "modelAnswers",
      "teacherEvaluations",
    ],
    lecturePeriodDiff: {
      firstLectureCommit: "63e2577" as const,
      firstLectureDate: "2026-07-12" as const,
      stableFromCommit: "786d1be" as const,
      stableFromDate: "2026-07-15" as const,
      currentMatchesStableRelease: true as const,
      chartChangedBetweenFirstLectureAndStableRelease: true as const,
      conversationChangedBetweenFirstLectureAndStableRelease: true as const,
      unchangedAfterStableRelease: true as const,
      note: "初回講義時点（2026-07-12）と 2026-07-15 の公開内容では、カルテ記録と会話開示に差がある。2026-07-15 以降の現行アプリ内患者Aは変わっていない。評価参照には現行の学生閲覧情報を使う。",
    },
    ward: {
      id: patient.id,
      name: patient.name,
      room: patient.room,
      age: patient.age,
      sex: patient.sex,
      diagnosis: patient.diagnosis,
      admit: patient.admit,
      doctor: patient.doctor,
      nurse: patient.nurse ?? null,
      loc: patient.loc,
      locNote: patient.locNote ?? null,
      goal: patient.goal,
      observations: patient.observations,
      risks: patient.risks,
      schedule: patient.schedule,
      profile,
    },
    compass: getCompassPatientFacts("A"),
    chart: getChartData("A"),
    conversation: getConversationReference("A"),
  };
  return { ...reference, catalog: catalogForReference(reference) };
}

function collectKeys(value: unknown, keys: Set<string>) {
  if (Array.isArray(value)) {
    for (const item of value) collectKeys(item, keys);
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    keys.add(key);
    collectKeys(child, keys);
  }
}

export function caseReferenceContainsForbiddenKeys(reference: unknown): string[] {
  const payload = reference && typeof reference === "object"
    ? { ...(reference as Record<string, unknown>), excluded: undefined }
    : reference;
  const keys = new Set<string>();
  collectKeys(payload, keys);
  const text = JSON.stringify(payload);
  const hits: string[] = [];
  if (keys.has("coachQuestions") || text.includes("ここにいる方が安心」という言葉の背景")) hits.push("coachQuestions");
  if (keys.has("coachPrompt") || text.includes("最初にどんなことが気になりましたか")) hits.push("coachPrompt");
  if (keys.has("goldStandard") || text.includes("Gold Standard")) hits.push("Gold");
  if (text.includes("模範解答")) hits.push("modelAnswers");
  return hits;
}

export function caseReferenceCatalogIssues(reference: PatientACaseReference): string[] {
  const issues: string[] = [];
  const ids = reference.catalog.map((entry) => entry.referenceId);
  if (ids.length === 0) issues.push("catalog_empty");
  if (new Set(ids).size !== ids.length) issues.push("catalog_duplicate");
  if (reference.catalog.some((entry) => entry.referenceId !== entry.fieldPath)) issues.push("catalog_path_mismatch");
  if (!ids.some((id) => id.startsWith("caseReference.chart.lifeHistory."))) issues.push("lifeHistory_missing");
  if (!ids.some((id) => id.startsWith("caseReference.chart.clinicalRecords."))) issues.push("clinicalRecords_missing");
  if (!ids.some((id) => id.startsWith("caseReference.conversation.topics."))) issues.push("conversation_missing");
  return issues;
}
