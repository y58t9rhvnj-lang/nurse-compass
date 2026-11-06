/**
 * Client-safe submit snapshot shape (matches RPC-written diagram_snapshot).
 */

import { buildRelatedDiagramKnowledgeSnapshot } from "./relatedDiagramKnowledgeSnapshot";
import {
  RELATED_DIAGRAM_SEMANTIC_SCHEMA_VERSION,
  type RelatedDiagramSemanticGraph,
  type RelatedDiagramSourceVersions,
  type RelatedDiagramStatus,
  type RelatedDiagramSubmissionSnapshot,
} from "./types";
import { validateSemanticGraph } from "./semanticGraph";

export function buildRelatedDiagramSubmitDiagramSnapshot(input: {
  relatedDiagramId: string;
  caseId: string;
  studentRef: string;
  submittedAt: string;
  assessmentCycleId: string | null;
  assessmentMilestoneId: string | null;
  knowledgeGroupId: string | null;
  knowledgeVersion: string | null;
  statusAtSubmit: RelatedDiagramStatus;
  relatedDiagramVersion: number;
  canvasSchemaVersion: string;
  graph: RelatedDiagramSemanticGraph;
  routeScene: unknown | null;
}):
  | { ok: true; snapshot: RelatedDiagramSubmissionSnapshot }
  | { ok: false; code: string; message: string } {
  const validated = validateSemanticGraph(input.graph);
  if (!validated.ok) return validated;
  return {
    ok: true,
    snapshot: {
      semanticSchemaVersion: RELATED_DIAGRAM_SEMANTIC_SCHEMA_VERSION,
      relatedDiagramId: input.relatedDiagramId,
      caseId: input.caseId,
      studentRef: input.studentRef,
      submittedAt: input.submittedAt,
      assessmentCycleId: input.assessmentCycleId,
      assessmentMilestoneId: input.assessmentMilestoneId,
      knowledgeGroupId: input.knowledgeGroupId,
      knowledgeVersion: input.knowledgeVersion,
      statusAtSubmit: input.statusAtSubmit,
      relatedDiagramVersion: input.relatedDiagramVersion,
      canvasSchemaVersion: input.canvasSchemaVersion,
      graph: structuredClone(input.graph),
      routeScene:
        input.routeScene == null ? null : structuredClone(input.routeScene),
    },
  };
}

export function buildRelatedDiagramSubmitArtifacts(input: {
  graph: RelatedDiagramSemanticGraph;
  routeScene: unknown | null;
  knowledgeGroupId: string | null;
  knowledgeVersion: string | null;
  groupMeta?: { title: string | null; topicKey: string | null } | null;
  form3: { id: string; version: number; payload: unknown } | null;
  relatedDiagramVersion: number;
}): {
  knowledgeSnapshot: ReturnType<typeof buildRelatedDiagramKnowledgeSnapshot>;
  form3Snapshot: unknown | null;
  form3SnapshotRef: string | null;
  sourceVersions: RelatedDiagramSourceVersions;
  routeScene: unknown | null;
} {
  return {
    knowledgeSnapshot: buildRelatedDiagramKnowledgeSnapshot({
      graph: input.graph,
      knowledgeGroupId: input.knowledgeGroupId,
      knowledgeVersion: input.knowledgeVersion,
      groupMeta: input.groupMeta ?? null,
    }),
    form3Snapshot:
      input.form3 == null ? null : structuredClone(input.form3.payload),
    form3SnapshotRef: input.form3
      ? `${input.form3.id}:v${input.form3.version}`
      : null,
    sourceVersions: {
      relatedDiagram: input.relatedDiagramVersion,
      form3: input.form3?.version ?? null,
      knowledgeVersion: input.knowledgeVersion,
    },
    routeScene: input.routeScene,
  };
}
