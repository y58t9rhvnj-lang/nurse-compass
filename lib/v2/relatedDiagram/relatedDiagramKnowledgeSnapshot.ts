/**
 * Build knowledge_snapshot from the submitted graph.
 * Content comes from Knowledge-origin cards/connections actually present
 * in the figure, plus the draft-bound group id/version. Library live
 * rows are optional metadata only.
 */

import {
  RELATED_DIAGRAM_KNOWLEDGE_SNAPSHOT_SCHEMA,
  type RelatedDiagramKnowledgeSnapshot,
  type RelatedDiagramSemanticGraph,
} from "./types";

export function emptyRelatedDiagramKnowledgeSnapshot(): RelatedDiagramKnowledgeSnapshot {
  return {
    schema: RELATED_DIAGRAM_KNOWLEDGE_SNAPSHOT_SCHEMA,
    knowledgeGroupId: null,
    knowledgeVersion: null,
    topicKey: null,
    title: null,
    usedCardIds: [],
    cards: [],
    connections: [],
  };
}

export function buildRelatedDiagramKnowledgeSnapshot(input: {
  graph: RelatedDiagramSemanticGraph;
  knowledgeGroupId: string | null;
  knowledgeVersion: string | null;
  groupMeta?: { title: string | null; topicKey: string | null } | null;
}): RelatedDiagramKnowledgeSnapshot {
  const usedCards = input.graph.cards.filter(
    (c) => c.origin === "knowledge_library",
  );
  const usedIds = new Set(usedCards.map((c) => c.id));
  const usedConnections = input.graph.connections.filter(
    (c) =>
      c.origin === "knowledge_library" &&
      usedIds.has(c.sourceCardId) &&
      usedIds.has(c.targetCardId),
  );
  return {
    schema: RELATED_DIAGRAM_KNOWLEDGE_SNAPSHOT_SCHEMA,
    knowledgeGroupId: input.knowledgeGroupId,
    knowledgeVersion: input.knowledgeVersion,
    topicKey: input.groupMeta?.topicKey ?? null,
    title: input.groupMeta?.title ?? null,
    usedCardIds: usedCards.map((c) => c.id),
    cards: usedCards.map((c) => ({
      id: c.id,
      text: c.text,
      x: c.layout.x,
      y: c.layout.y,
      width: c.layout.width,
      height: c.layout.height,
      zIndex: c.layout.zIndex,
    })),
    connections: usedConnections.map((c) => ({
      id: c.id,
      sourceKnowledgeCardId: c.sourceCardId,
      targetKnowledgeCardId: c.targetCardId,
      relationType: c.relationType,
    })),
  };
}
