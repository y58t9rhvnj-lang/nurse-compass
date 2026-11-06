export function isRelatedDiagramAiMigrationPending(error: {
  message?: string;
  code?: string;
} | null): boolean {
  const raw = `${error?.message ?? ""} ${error?.code ?? ""}`.toLowerCase();
  return (
    raw.includes("does not exist") ||
    raw.includes("related_diagram_ai_evaluation")
  ) && (
    raw.includes("relation") ||
    raw.includes("42p01") ||
    raw.includes("could not find")
  );
}

export function relatedDiagramAiMigrationPendingResult(): {
  ok: false;
  kind: "migration_pending";
  message: string;
} {
  return {
    ok: false,
    kind: "migration_pending",
    message:
      "関連図AI評価の保存先（0037）が未適用です。取込・採用は migration 適用後に使えます。",
  };
}
