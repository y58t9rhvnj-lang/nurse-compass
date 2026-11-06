import { sanitizeForm3PayloadAsV2 } from "@/lib/form3/v2/form3V2Mapper";
import type { Form3DataV2 } from "@/lib/form3/v2/form3V2Types";
import { restoreRouteScene } from "./routeScene";
import type { RelatedDiagramSemanticGraph } from "./types";
import { validateSemanticGraph } from "./semanticGraph";

export type RelatedDiagramFrozenScene = {
  graph: RelatedDiagramSemanticGraph;
  routeScene: unknown | null;
  knowledgeTitle: string | null;
  knowledgeVersion: string | null;
  relatedDiagramVersion: number | null;
  submittedAt: string | null;
};

export function parseRelatedDiagramDiagramSnapshot(
  raw: unknown,
): RelatedDiagramFrozenScene | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  const graph = o.graph as RelatedDiagramSemanticGraph;
  if (!graph || typeof graph !== "object") return null;
  const validated = validateSemanticGraph(graph);
  if (!validated.ok) return null;
  return {
    graph,
    routeScene: o.routeScene ?? null,
    knowledgeTitle:
      typeof o.knowledgeTitle === "string" ? o.knowledgeTitle : null,
    knowledgeVersion:
      typeof o.knowledgeVersion === "string" ? o.knowledgeVersion : null,
    relatedDiagramVersion:
      typeof o.relatedDiagramVersion === "number"
        ? o.relatedDiagramVersion
        : null,
    submittedAt: typeof o.submittedAt === "string" ? o.submittedAt : null,
  };
}

export function form3DataFromRelatedDiagramSnapshot(
  raw: unknown,
  patientId = "A",
): Form3DataV2 | null {
  if (raw == null) return null;
  try {
    return sanitizeForm3PayloadAsV2(raw, patientId).payload;
  } catch {
    return null;
  }
}

export function restoreFrozenRelatedDiagramScene(
  raw: unknown,
  knowledgeSnapshot?: unknown,
): {
  graph: RelatedDiagramSemanticGraph;
  topology: ReturnType<typeof restoreRouteScene>["topology"];
  routeState: ReturnType<typeof restoreRouteScene>["routeState"];
  knowledgeLabel: string | null;
} | null {
  const parsed = parseRelatedDiagramDiagramSnapshot(raw);
  if (!parsed) return null;
  const restored = restoreRouteScene({
    graph: parsed.graph,
    routeScene: parsed.routeScene,
  });
  let knowledgeLabel = parsed.knowledgeTitle;
  if (!knowledgeLabel && knowledgeSnapshot && typeof knowledgeSnapshot === "object") {
    const k = knowledgeSnapshot as Record<string, unknown>;
    if (typeof k.title === "string" && k.title.trim()) knowledgeLabel = k.title;
  }
  return {
    graph: parsed.graph,
    topology: restored.topology,
    routeState: restored.routeState,
    knowledgeLabel,
  };
}
