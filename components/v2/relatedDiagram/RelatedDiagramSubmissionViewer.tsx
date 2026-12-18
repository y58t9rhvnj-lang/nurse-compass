"use client";

import { useEffect } from "react";
import RelatedDiagramA3Surface from "./RelatedDiagramA3Surface";
import { useA3Viewport } from "./useA3Viewport";
import { restoreFrozenRelatedDiagramScene } from "@/lib/v2/relatedDiagram/relatedDiagramSnapshotRead";

export default function RelatedDiagramSubmissionViewer({
  diagramSnapshot,
  knowledgeSnapshot,
  emphasizedCardIds,
  emphasizedConnectionIds,
  caption = "提出時点の図（閲覧のみ。カード・線の編集と保存はできません）",
  emptyMessage = "提出時点の関連図を表示できません。",
}: {
  diagramSnapshot: unknown;
  knowledgeSnapshot?: unknown;
  emphasizedCardIds?: ReadonlySet<string>;
  emphasizedConnectionIds?: ReadonlySet<string>;
  caption?: string;
  emptyMessage?: string;
}) {
  const scene = restoreFrozenRelatedDiagramScene(
    diagramSnapshot,
    knowledgeSnapshot,
  );
  const { viewportRef, transform, fitToView, resetTo100, percent } =
    useA3Viewport({ singleFingerPan: true });

  useEffect(() => {
    const id = requestAnimationFrame(() => fitToView());
    return () => cancelAnimationFrame(id);
  }, [fitToView, diagramSnapshot]);

  if (!scene) {
    return (
      <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-4 text-sm text-slate-600">
        {emptyMessage}
      </p>
    );
  }

  return (
    <div
      data-rd-submission-viewer
      className="flex h-[min(58dvh,36rem)] max-h-[calc(100dvh-11rem)] flex-col overflow-hidden rounded-xl border border-slate-200 bg-[#EDEDF0]"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 py-2">
        <p className="text-xs text-slate-600">
          {caption}
          {scene.knowledgeLabel ? ` · ${scene.knowledgeLabel}` : ""}
        </p>
        <div className="flex items-center gap-1">
          <span className="tabular-nums text-xs text-slate-700">{percent}%</span>
          <button
            type="button"
            className="min-h-11 rounded-lg px-3 text-xs text-slate-800"
            onClick={resetTo100}
          >
            100%
          </button>
          <button
            type="button"
            className="min-h-11 rounded-lg bg-[#0A5FCC] px-3 text-xs font-medium text-white"
            onClick={fitToView}
          >
            全体表示
          </button>
        </div>
      </div>
      <div
        ref={viewportRef}
        className="relative min-h-0 flex-1 overflow-hidden bg-[#D1D1D6]/55"
        style={{ touchAction: "none" }}
      >
        <div
          className="origin-top-left will-change-transform"
          style={{
            transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          }}
        >
          <RelatedDiagramA3Surface
            graph={scene.graph}
            knowledgeLabel={scene.knowledgeLabel}
            routeTopology={scene.topology}
            stableRouteState={
              Object.keys(scene.routeState.byId).length > 0
                ? scene.routeState
                : undefined
            }
            interactive={false}
            emphasizedCardIds={emphasizedCardIds}
            emphasizedConnectionIds={emphasizedConnectionIds}
          />
        </div>
      </div>
    </div>
  );
}
