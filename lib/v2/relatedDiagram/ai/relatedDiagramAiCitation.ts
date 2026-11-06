/**
 * Citation IDs that exist on a related-diagram submission snapshot.
 * Used to reject result citations that are not in the submitted materials.
 */

import { validateSemanticGraph } from "../semanticGraph";
import type { RelatedDiagramSemanticGraph } from "../types";

export const RELATED_DIAGRAM_AI_CITATION_KINDS = [
  "card",
  "connection",
  "card_source",
  "nursing_problem",
  "knowledge_card",
  "knowledge_connection",
  "form3_information_card",
  "form3_assessment_card",
  "form3_pattern",
] as const;

export type RelatedDiagramAiCitationKind =
  (typeof RELATED_DIAGRAM_AI_CITATION_KINDS)[number];

export type RelatedDiagramAiCitation = {
  kind: RelatedDiagramAiCitationKind;
  id: string;
};

export type RelatedDiagramAiCitationIndex = {
  keys: Set<string>;
  byKind: Record<RelatedDiagramAiCitationKind, string[]>;
};

export function citationKey(
  kind: RelatedDiagramAiCitationKind,
  id: string,
): string {
  return `${kind}:${id}`;
}

function add(
  index: RelatedDiagramAiCitationIndex,
  kind: RelatedDiagramAiCitationKind,
  id: unknown,
) {
  if (typeof id !== "string" || !id.trim()) return;
  const trimmed = id.trim();
  const key = citationKey(kind, trimmed);
  if (index.keys.has(key)) return;
  index.keys.add(key);
  index.byKind[kind].push(trimmed);
}

function emptyIndex(): RelatedDiagramAiCitationIndex {
  const byKind = {} as Record<RelatedDiagramAiCitationKind, string[]>;
  for (const kind of RELATED_DIAGRAM_AI_CITATION_KINDS) {
    byKind[kind] = [];
  }
  return { keys: new Set<string>(), byKind };
}

function graphFromDiagramSnapshot(
  diagramSnapshot: unknown,
): RelatedDiagramSemanticGraph | null {
  if (!diagramSnapshot || typeof diagramSnapshot !== "object") return null;
  const graph = (diagramSnapshot as { graph?: unknown }).graph;
  if (!graph || typeof graph !== "object") return null;
  const validated = validateSemanticGraph(graph as RelatedDiagramSemanticGraph);
  return validated.ok ? (graph as RelatedDiagramSemanticGraph) : null;
}

export function buildRelatedDiagramAiCitationIndex(input: {
  diagramSnapshot: unknown;
  form3Snapshot: unknown;
  knowledgeSnapshot: unknown;
}): RelatedDiagramAiCitationIndex {
  const index = emptyIndex();
  const graph = graphFromDiagramSnapshot(input.diagramSnapshot);
  if (graph) {
    for (const card of graph.cards) add(index, "card", card.id);
    for (const conn of graph.connections) add(index, "connection", conn.id);
    for (const source of graph.cardSources) add(index, "card_source", source.id);
    for (const np of graph.nursingProblems) {
      add(index, "nursing_problem", np.cardId);
    }
  }

  if (input.knowledgeSnapshot && typeof input.knowledgeSnapshot === "object") {
    const k = input.knowledgeSnapshot as {
      cards?: Array<{ id?: unknown }>;
      connections?: Array<{ id?: unknown }>;
      usedCardIds?: unknown[];
    };
    for (const card of k.cards ?? []) add(index, "knowledge_card", card.id);
    for (const conn of k.connections ?? []) {
      add(index, "knowledge_connection", conn.id);
    }
    for (const id of k.usedCardIds ?? []) add(index, "knowledge_card", id);
  }

  collectForm3CitationIds(index, input.form3Snapshot);

  return index;
}

function collectForm3CitationIds(
  index: RelatedDiagramAiCitationIndex,
  raw: unknown,
) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
  const o = raw as Record<string, unknown>;
  const info = Array.isArray(o.informationCards) ? o.informationCards : [];
  const assessments = Array.isArray(o.assessmentCards) ? o.assessmentCards : [];
  for (const card of info) {
    if (card && typeof card === "object") {
      add(index, "form3_information_card", (card as { id?: unknown }).id);
    }
  }
  for (const card of assessments) {
    if (card && typeof card === "object") {
      add(index, "form3_assessment_card", (card as { id?: unknown }).id);
    }
  }
  if (o.finalForm && typeof o.finalForm === "object") {
    for (const pattern of Object.keys(o.finalForm as Record<string, unknown>)) {
      add(index, "form3_pattern", pattern);
    }
  }
}

export function isRelatedDiagramAiCitationKind(
  value: unknown,
): value is RelatedDiagramAiCitationKind {
  return (
    typeof value === "string" &&
    (RELATED_DIAGRAM_AI_CITATION_KINDS as readonly string[]).includes(value)
  );
}

export function citationExists(
  index: RelatedDiagramAiCitationIndex,
  citation: RelatedDiagramAiCitation,
): boolean {
  return index.keys.has(citationKey(citation.kind, citation.id));
}
