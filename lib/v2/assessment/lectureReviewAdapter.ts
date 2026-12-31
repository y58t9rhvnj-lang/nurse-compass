/**
 * Teacher-facing review notes for a combined AI candidate.
 * Does not mutate the imported result, scores, or stored materials.
 */

import { projectForm3EvaluationMaterials } from "@/lib/v2/assessment/form3EvaluationMaterials";
import { lectureForm3Ids } from "@/lib/v2/assessment/form3LectureEvidence";
import {
  diagramProblemPresence,
  lectureReviewChecks,
} from "@/lib/v2/assessment/lectureReviewChecks";

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function citationEvidence(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item)) return [];
    const ids: string[] = [];
    if (typeof item.anonymousObjectId === "string" && item.anonymousObjectId) ids.push(item.anonymousObjectId);
    else if (typeof item.fieldPath === "string" && item.fieldPath) ids.push(item.fieldPath);
    return ids;
  });
}

export function reviewCombinedAiCandidate(input: {
  result: Record<string, unknown>;
  form3?: unknown;
  relatedDiagram?: unknown;
}): string[] {
  const projected = input.form3 == null ? null : projectForm3EvaluationMaterials(input.form3, input.relatedDiagram);
  const valid = new Set<string>();
  if (projected?.lectureEvidence) {
    for (const id of lectureForm3Ids(projected.lectureEvidence)) valid.add(id);
  }
  const diagram = isRecord(input.relatedDiagram)
    ? (isRecord(input.relatedDiagram.graph) ? input.relatedDiagram.graph : input.relatedDiagram)
    : null;
  if (diagram && Array.isArray(diagram.cards)) {
    for (const card of diagram.cards) {
      if (isRecord(card) && typeof card.id === "string") valid.add(card.id);
    }
  }
  if (diagram && Array.isArray(diagram.connections)) {
    for (const connection of diagram.connections) {
      if (isRecord(connection) && typeof connection.id === "string") valid.add(connection.id);
    }
  }
  const items = [];
  for (const section of ["form2", "form3"] as const) {
    const block = input.result[section];
    if (!isRecord(block) || !Array.isArray(block.items)) continue;
    for (const item of block.items) {
      if (!isRecord(item) || typeof item.rubricKey !== "string") continue;
      const evidence = citationEvidence(item.citations);
      items.push({
        section,
        key: item.rubricKey,
        score: item.score === null || typeof item.score === "number" ? item.score as 1 | 2 | 3 | 4 | 5 | null : null,
        basis: item.score === null ? "insufficient" as const : "unchecked" as const,
        reason: typeof item.rationale === "string" ? item.rationale : "",
        evidence,
      });
    }
  }
  const related = isRecord(input.result.relatedDiagram) ? input.result.relatedDiagram : null;
  const findings = related && Array.isArray(related.dimensionFindings) ? related.dimensionFindings : [];
  const focus = findings.find((finding) => isRecord(finding) && finding.key === "nursing_focus");
  const update = findings.find((finding) => isRecord(finding) && finding.key === "understanding_update");
  return lectureReviewChecks(
    related && related.status === "saved"
      ? {
        problem: diagramProblemPresence(input.relatedDiagram),
        focus: isRecord(focus) && typeof focus.status === "string" ? focus.status : "weak",
        level: related.level === null || typeof related.level === "number" ? related.level as 1 | 2 | 3 | 4 | 5 | null : null,
        update: isRecord(update) && typeof update.status === "string" ? update.status : "not_observed",
        review: typeof related.reviewStatus === "string" ? related.reviewStatus : "REVIEW",
      }
      : null,
    items,
    valid,
  );
}
