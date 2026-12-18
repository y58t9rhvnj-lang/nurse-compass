/**
 * Evaluation materials from a frozen related-diagram submission.
 * Never reads the current draft head or live Form3.
 */

import { validateSemanticGraph } from "../semanticGraph";
import type {
  RelatedDiagramSemanticGraph,
  RelatedDiagramSourceVersions,
} from "../types";
import {
  buildRelatedDiagramAiCitationIndex,
  type RelatedDiagramAiCitationIndex,
} from "./relatedDiagramAiCitation";

export type RelatedDiagramAiMaterialLimitations = {
  form3Missing: boolean;
  knowledgeSnapshotMissing: boolean;
  originDoesNotProveStudentAuthorship: boolean;
  initialKnowledgeDiffUnavailable: boolean;
  routeSceneIsReproductionOnly: boolean;
  countsAndLayoutAreNotScoringEvidence: boolean;
};

export type RelatedDiagramAiMaterials = {
  graph: RelatedDiagramSemanticGraph;
  form3: Record<string, unknown> | null;
  form3RawPresent: boolean;
  knowledgeSnapshot: unknown | null;
  sourceVersions: RelatedDiagramSourceVersions | null;
  routeScene: unknown | null;
  citationIndex: RelatedDiagramAiCitationIndex;
  limitations: RelatedDiagramAiMaterialLimitations;
  includedArtifacts: string[];
};

function parseSourceVersions(raw: unknown): RelatedDiagramSourceVersions | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  return {
    relatedDiagram: typeof o.relatedDiagram === "number" ? o.relatedDiagram : null,
    form3: typeof o.form3 === "number" ? o.form3 : null,
    knowledgeVersion:
      typeof o.knowledgeVersion === "string" ? o.knowledgeVersion : null,
  };
}

function graphFromSnapshot(
  diagramSnapshot: unknown,
): RelatedDiagramSemanticGraph | null {
  if (!diagramSnapshot || typeof diagramSnapshot !== "object") return null;
  const graph = (diagramSnapshot as { graph?: unknown }).graph;
  if (!graph || typeof graph !== "object") return null;
  const validated = validateSemanticGraph(graph as RelatedDiagramSemanticGraph);
  return validated.ok ? (graph as RelatedDiagramSemanticGraph) : null;
}

function routeSceneFromSnapshot(diagramSnapshot: unknown): unknown | null {
  if (!diagramSnapshot || typeof diagramSnapshot !== "object") return null;
  const scene = (diagramSnapshot as { routeScene?: unknown }).routeScene;
  return scene == null ? null : scene;
}

export function buildRelatedDiagramAiMaterials(input: {
  diagramSnapshot: unknown;
  form3Snapshot: unknown;
  knowledgeSnapshot: unknown;
  sourceVersions: unknown;
  diagramSource?: "submission_snapshot" | "latest_saved";
}):
  | { ok: true; materials: RelatedDiagramAiMaterials }
  | { ok: false; kind: string; message: string } {
  const graph = graphFromSnapshot(input.diagramSnapshot);
  if (!graph) {
    return {
      ok: false,
      kind: "invalid_snapshot",
      message:
        input.diagramSource === "latest_saved"
          ? "固定した最新保存版の関連図グラフを読み取れません。"
          : "提出時点の関連図グラフを読み取れません。",
    };
  }

  const form3RawPresent = input.form3Snapshot != null;
  const form3 =
    form3RawPresent &&
    typeof input.form3Snapshot === "object" &&
    !Array.isArray(input.form3Snapshot)
      ? (input.form3Snapshot as Record<string, unknown>)
      : null;
  const knowledgePresent =
    input.knowledgeSnapshot != null &&
    typeof input.knowledgeSnapshot === "object";
  const routeScene = routeSceneFromSnapshot(input.diagramSnapshot);
  const sourceVersions = parseSourceVersions(input.sourceVersions);
  const citationIndex = buildRelatedDiagramAiCitationIndex({
    diagramSnapshot: input.diagramSnapshot,
    form3Snapshot: input.form3Snapshot,
    knowledgeSnapshot: input.knowledgeSnapshot,
  });

  const limitations: RelatedDiagramAiMaterialLimitations = {
    form3Missing: !form3RawPresent || !form3,
    knowledgeSnapshotMissing: !knowledgePresent,
    originDoesNotProveStudentAuthorship: true,
    initialKnowledgeDiffUnavailable: true,
    routeSceneIsReproductionOnly: true,
    countsAndLayoutAreNotScoringEvidence: true,
  };

  const includedArtifacts = [
    "related_diagram.graph",
    "related_diagram.card_sources",
    "related_diagram.connections",
  ];
  if (form3) includedArtifacts.push("form3_snapshot");
  if (knowledgePresent) includedArtifacts.push("knowledge_snapshot");
  if (sourceVersions) includedArtifacts.push("source_versions");
  if (routeScene != null) includedArtifacts.push("route_scene.reproduction_only");

  return {
    ok: true,
    materials: {
      graph,
      form3,
      form3RawPresent,
      knowledgeSnapshot: knowledgePresent ? input.knowledgeSnapshot : null,
      sourceVersions,
      routeScene,
      citationIndex,
      limitations,
      includedArtifacts,
    },
  };
}

export function relatedDiagramAiLimitationNotes(
  limitations: RelatedDiagramAiMaterialLimitations,
  diagramSource: "submission_snapshot" | "latest_saved" = "submission_snapshot",
): string[] {
  const notes: string[] = [];
  if (limitations.form3Missing) {
    notes.push(
      "提出時点の様式3がありません。様式3との連続性は資料不足として扱い、欠けた患者情報を補わないでください。",
    );
  }
  if (limitations.knowledgeSnapshotMissing) {
    notes.push(
      "提出時点のKnowledge使用記録がありません。初期Knowledgeとの差分は特定できません。",
    );
  }
  notes.push(
    "card.origin / connection.origin は出典ラベルです。学生の貢献や初期Knowledgeからの編集を、origin だけで断定しないでください。",
  );
  notes.push(
    diagramSource === "latest_saved"
      ? "knowledge_snapshot の座標と文言は、最終提出へ固定した最新保存版のものです。提出時点の関連図ではありません。初期seedの配置・原文との差分は、この資料からは特定できません。"
      : "knowledge_snapshot の座標と文言は提出時点のものです。初期seedの配置・原文との差分は、この提出資料からは特定できません。",
  );
  if (diagramSource === "latest_saved") {
    notes.unshift(
      "関連図グラフは提出時点の図ではありません。固定した時点の最新保存版です。様式3だけが提出時点のsnapshotです。",
    );
  }
  notes.push(
    "routeScene は線の再現用です。採点根拠にしないでください。",
  );
  notes.push(
    "カード数・線数・配置の美しさ・余白は点数の根拠にしないでください。",
  );
  return notes;
}
