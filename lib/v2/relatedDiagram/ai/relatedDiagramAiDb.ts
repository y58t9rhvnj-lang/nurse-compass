export function isRelatedDiagramAiMigrationPending(error: {
  message?: string;
  code?: string;
} | null): boolean {
  const raw = `${error?.message ?? ""} ${error?.code ?? ""}`.toLowerCase();
  return (
    raw.includes("does not exist") ||
    raw.includes("related_diagram_ai_evaluation") ||
    raw.includes("import_related_diagram_ai_judgment") ||
    raw.includes("set_related_diagram_ai_teacher_disposition")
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
      "関連図AI評価の保存先が未適用です。0037 と 0038 を適用すると、取込と採用が使えます。",
  };
}
