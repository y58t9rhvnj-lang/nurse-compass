/**
 * Canonical citation references for combined final evaluation.
 * The catalog lists paths and IDs already present in that student's materials.
 * It does not invent IDs or repair missing references.
 */

import {
  fieldReflectionsFromUnknown,
  reflectionIdOf,
  reflectionKeyOf,
  reflectionTextOf,
  type CombinedFieldReflections,
} from "@/lib/v2/assessment/finalCombinedFieldReflections";
import { projectForm3EvaluationMaterials } from "@/lib/v2/assessment/form3EvaluationMaterials";

export type CombinedCitationKind =
  | "form2"
  | "patientUnderstanding"
  | "fieldReflection"
  | "form3Information"
  | "form3Assessment"
  | "relatedDiagramCard"
  | "relatedDiagramConnection";

export type CombinedCitationRef = {
  kind: CombinedCitationKind;
  fieldPath: string;
  anonymousObjectId: string | null;
};

const SKIP_FORM2_KEYS = new Set([
  "student",
  "studentName",
  "studentNumber",
  "patientId",
  "updatedAt",
]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function walkForm2(value: unknown, prefix: string, out: CombinedCitationRef[]) {
  if (typeof value === "string") {
    if (value.trim()) {
      out.push({ kind: "form2", fieldPath: prefix, anonymousObjectId: null });
    }
    return;
  }
  if (!isRecord(value)) return;
  for (const [key, child] of Object.entries(value)) {
    if (SKIP_FORM2_KEYS.has(key)) continue;
    walkForm2(child, prefix ? `${prefix}.${key}` : key, out);
  }
}

function diagramGraph(diagram: unknown): Record<string, unknown> | null {
  if (!isRecord(diagram)) return null;
  return isRecord(diagram.graph) ? diagram.graph : diagram;
}

export function reflectionFieldPath(fieldKey: string): string {
  return `fieldReflections.${fieldKey}`;
}

export function reflectionAnonymousObjectId(row: unknown): string | null {
  const id = reflectionIdOf(row);
  return id ? `reflection:${id}` : null;
}

export function reflectionKeyFromCitation(fieldPath: string, anonymousObjectId: string): string | null {
  const objectBare = anonymousObjectId.replace(/^reflection:/, "");
  const candidates = [
    fieldPath.match(/^fieldReflections\.([A-Za-z0-9_.]+)$/)?.[1],
    fieldPath.match(/^fieldReflections\.body\.([A-Za-z0-9_.]+)$/)?.[1],
    fieldPath.match(/fieldReflections\.body\[(?:form2_field_key=)?([A-Za-z0-9_.]+)\]/)?.[1],
    fieldPath.match(/students\[\d+\]\.fieldReflections\.body\[(?:form2_field_key=)?([A-Za-z0-9_.]+)\]/)?.[1],
  ].filter((value): value is string => Boolean(value));
  if (candidates[0]) return candidates[0];
  if (objectBare.includes(".")) return objectBare;
  return null;
}

export function buildCombinedCitationCatalog(input: {
  form2?: unknown;
  form3?: unknown;
  relatedDiagram?: unknown;
  fieldReflections?: CombinedFieldReflections | unknown;
  patientUnderstanding?: unknown;
}): CombinedCitationRef[] {
  const catalog: CombinedCitationRef[] = [];
  walkForm2(input.form2, "form2", catalog);

  const overview = isRecord(input.patientUnderstanding)
    ? (input.patientUnderstanding.overviewText ?? input.patientUnderstanding.overview_text)
    : null;
  if (typeof overview === "string" && overview.trim()) {
    catalog.push({
      kind: "patientUnderstanding",
      fieldPath: "patientUnderstanding.overviewText",
      anonymousObjectId: null,
    });
  }

  const reflections = fieldReflectionsFromUnknown(input.fieldReflections);
  if (reflections.availability === "present" && Array.isArray(reflections.body)) {
    for (const row of reflections.body) {
      const key = reflectionKeyOf(row);
      if (!key || !reflectionTextOf(row).trim()) continue;
      catalog.push({
        kind: "fieldReflection",
        fieldPath: reflectionFieldPath(key),
        anonymousObjectId: reflectionAnonymousObjectId(row),
      });
    }
  }

  if (input.form3 != null) {
    const projected = projectForm3EvaluationMaterials(input.form3, input.relatedDiagram);
    const lecture = projected.lectureEvidence;
    const information = [
      ...(lecture?.informationCards ?? []),
      ...(lecture?.archivedInformationCards ?? []),
    ];
    const assessment = [
      ...(lecture?.assessmentCards ?? []),
      ...(lecture?.archivedAssessmentCards ?? []),
    ];
    for (const card of information) {
      if (!card?.id) continue;
      catalog.push({
        kind: "form3Information",
        fieldPath: `form3.informationCards.${card.id}`,
        anonymousObjectId: card.id,
      });
    }
    for (const card of assessment) {
      if (!card?.id) continue;
      catalog.push({
        kind: "form3Assessment",
        fieldPath: `form3.assessmentCards.${card.id}`,
        anonymousObjectId: card.id,
      });
    }
  }

  const graph = diagramGraph(input.relatedDiagram);
  if (graph && Array.isArray(graph.cards)) {
    for (const card of graph.cards) {
      if (!isRecord(card) || typeof card.id !== "string" || !card.id) continue;
      catalog.push({
        kind: "relatedDiagramCard",
        fieldPath: `relatedDiagram.cards.${card.id}`,
        anonymousObjectId: card.id,
      });
    }
  }
  if (graph && Array.isArray(graph.connections)) {
    for (const connection of graph.connections) {
      if (!isRecord(connection) || typeof connection.id !== "string" || !connection.id) continue;
      catalog.push({
        kind: "relatedDiagramConnection",
        fieldPath: `relatedDiagram.connections.${connection.id}`,
        anonymousObjectId: connection.id,
      });
    }
  }
  return catalog;
}

export function catalogHasFieldPath(catalog: CombinedCitationRef[], fieldPath: string): boolean {
  return catalog.some((entry) => entry.fieldPath === fieldPath);
}

export function isCanonicalCitationPath(fieldPath: string): boolean {
  return /^(form2\.[A-Za-z0-9_.]+|patientUnderstanding\.overviewText|fieldReflections\.[A-Za-z0-9_.]+|form3\.(informationCards|assessmentCards)\.[A-Za-z0-9_-]+|relatedDiagram\.(cards|connections)\.[A-Za-z0-9_-]+)$/.test(fieldPath);
}

export function catalogCitationIssue(
  catalog: CombinedCitationRef[],
  citation: { fieldPath?: unknown; anonymousObjectId?: unknown },
): { code: "foreign_ref"; message: string } | null {
  const fieldPath = typeof citation.fieldPath === "string" ? citation.fieldPath : "";
  const objectId = typeof citation.anonymousObjectId === "string" ? citation.anonymousObjectId : "";
  if (fieldPath && isCanonicalCitationPath(fieldPath) && !catalogHasFieldPath(catalog, fieldPath)) {
    return { code: "foreign_ref", message: "この提出の資料にない引用パスがあります。" };
  }
  if (!objectId) return null;
  const allowedIds = new Set(catalog.map((entry) => entry.anonymousObjectId).filter((id): id is string => Boolean(id)));
  if (allowedIds.has(objectId)) return null;
  if (objectId.startsWith("reflection:")) {
    return { code: "foreign_ref", message: "この提出の考察にない根拠IDがあります。" };
  }
  return null;
}
