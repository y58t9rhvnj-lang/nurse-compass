/**
 * Display-only mapping of teacher-captured unsubmitted materials.
 * Does not create a submission or change stored snapshots.
 */

import { sanitizeForm3PayloadAsV2 } from "@/lib/form3/v2/form3V2Mapper";
import type { Form2Data } from "@/lib/form2/form2Types";
import type { Form3DataV2 } from "@/lib/form3/v2/form3V2Types";
import { classifyUnsubmittedCapturedReflections } from "@/lib/v2/assessment/finalCombinedFieldReflections";
import { sanitizeForm2Payload } from "@/lib/v2/notebook/form2Mapper";

export type UnsubmittedArtifactStatus = Record<string, unknown>;

export type UnsubmittedMaterialDisplay = {
  captured: boolean;
  capturedAt: string | null;
  artifactStatus: UnsubmittedArtifactStatus | null;
  form2: Form2Data | null;
  form3: Form3DataV2 | null;
  informationCards: Array<Record<string, unknown>>;
  evidenceLinks: Array<Record<string, unknown>>;
  fieldReflections: Array<Record<string, unknown>>;
  fieldReflectionsAvailability: "present" | "empty" | "unavailable";
  fieldReflectionsReason: string | null;
  patientUnderstanding: {
    patientId: string;
    overviewText: string;
    updatedAt: string | null;
  } | null;
  diagramSnapshot: unknown;
  knowledgeSnapshot: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function recordsOf(value: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(value)) return [];
  return value.filter(isRecord);
}

export function emptyUnsubmittedMaterialDisplay(): UnsubmittedMaterialDisplay {
  return {
    captured: false,
    capturedAt: null,
    artifactStatus: null,
    form2: null,
    form3: null,
    informationCards: [],
    evidenceLinks: [],
    fieldReflections: [],
    fieldReflectionsAvailability: "unavailable",
    fieldReflectionsReason: "評価資料はまだ取得していません。",
    patientUnderstanding: null,
    diagramSnapshot: null,
    knowledgeSnapshot: null,
  };
}

export function buildUnsubmittedMaterialDisplay(input: {
  capturedAt?: unknown;
  caseId?: unknown;
  artifactStatus?: unknown;
  form2Snapshot?: unknown;
  form3Snapshot?: unknown;
  informationCards?: unknown;
  evidenceLinks?: unknown;
  patientUnderstanding?: unknown;
  patientUnderstandingSavedAt?: unknown;
  diagramSnapshot?: unknown;
  knowledgeSnapshot?: unknown;
  capturedReflections?: unknown;
  addonReflections?: unknown;
  captureHasReflectionColumn: boolean;
}): UnsubmittedMaterialDisplay {
  const patientId =
    typeof input.caseId === "string" && input.caseId.trim() ? input.caseId : "A";
  let form2: Form2Data | null = null;
  if (input.form2Snapshot != null) {
    try {
      form2 = sanitizeForm2Payload(input.form2Snapshot, patientId);
    } catch {
      form2 = null;
    }
  }
  let form3: Form3DataV2 | null = null;
  if (input.form3Snapshot != null) {
    try {
      form3 = sanitizeForm3PayloadAsV2(input.form3Snapshot, patientId).payload;
    } catch {
      form3 = null;
    }
  }
  const classified = classifyUnsubmittedCapturedReflections({
    captureHasColumn: input.captureHasReflectionColumn,
    capturedRows: input.capturedReflections,
    addonRows: input.addonReflections,
  });
  const reflections =
    classified.availability === "present" || classified.availability === "empty"
      ? recordsOf(classified.body)
      : [];
  let patientUnderstanding: UnsubmittedMaterialDisplay["patientUnderstanding"] = null;
  if (isRecord(input.patientUnderstanding)) {
    patientUnderstanding = {
      patientId:
        typeof input.patientUnderstanding.patientId === "string"
          ? input.patientUnderstanding.patientId
          : patientId,
      overviewText:
        typeof input.patientUnderstanding.overviewText === "string"
          ? input.patientUnderstanding.overviewText
          : "",
      updatedAt:
        typeof input.patientUnderstandingSavedAt === "string"
          ? input.patientUnderstandingSavedAt
          : typeof input.patientUnderstanding.updatedAt === "string"
            ? input.patientUnderstanding.updatedAt
            : null,
    };
  }
  return {
    captured: true,
    capturedAt: typeof input.capturedAt === "string" ? input.capturedAt : null,
    artifactStatus: isRecord(input.artifactStatus) ? input.artifactStatus : null,
    form2,
    form3,
    informationCards: recordsOf(input.informationCards),
    evidenceLinks: recordsOf(input.evidenceLinks),
    fieldReflections: reflections,
    fieldReflectionsAvailability:
      classified.availability === "present" || classified.availability === "empty"
        ? classified.availability
        : "unavailable",
    fieldReflectionsReason: classified.reason,
    patientUnderstanding,
    diagramSnapshot: input.diagramSnapshot ?? null,
    knowledgeSnapshot: input.knowledgeSnapshot ?? null,
  };
}

export function unsubmittedArtifactSaved(
  status: UnsubmittedArtifactStatus | null,
  key: string,
): boolean {
  return status?.[key] === "saved";
}

export function unsubmittedUnevaluableReason(
  status: UnsubmittedArtifactStatus | null,
  key: string,
  label: string,
): string {
  if (!status) return `${label}の評価資料は取得していません。`;
  if (status[key] === "saved") return "";
  if (status[key] === "cycle_conflict") {
    return `${label}は提出期間の紐付け確認が必要なため、評価できません。`;
  }
  return `${label}は保存されていないため、評価できません。`;
}
