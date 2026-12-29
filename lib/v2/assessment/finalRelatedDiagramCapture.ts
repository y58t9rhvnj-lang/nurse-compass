/**
 * How a saved related-diagram head may be attached to an existing final
 * submission. The head is not a history log: version is only an optimistic
 * lock. A later save cannot be rewound to the submission instant.
 */

export type FinalRelatedDiagramState = "empty" | "initial" | "student_edited";

export type FinalRelatedDiagramFidelity =
  | "persisted_head_not_after_submission"
  | "latest_head_after_submission"
  | "latest_head_after_deadline";

export type FinalRelatedDiagramLinkStatus =
  | "captured"
  | "ready"
  | "not_saved"
  | "ambiguous"
  | "cycle_conflict"
  | "not_final";

const STUDENT_CARD_ORIGINS = new Set([
  "patient_information",
  "form3_information",
  "form3_assessment",
  "diagram_integration",
  "direct_insight",
]);

export function classifyFinalRelatedDiagramState(graph: {
  cards?: Array<{ origin?: string | null }>;
  connections?: Array<{ origin?: string | null }>;
  nursingProblems?: unknown[];
} | null): FinalRelatedDiagramState {
  const cards = graph?.cards ?? [];
  const connections = graph?.connections ?? [];
  const problems = graph?.nursingProblems ?? [];
  if (cards.length === 0 && connections.length === 0) return "empty";
  const cardsAreKnowledge = cards.every((c) => c.origin === "knowledge_library");
  const connectionsAreKnowledge = connections.every(
    (c) => c.origin === "knowledge_library",
  );
  const hasStudentCard = cards.some((c) => STUDENT_CARD_ORIGINS.has(c.origin ?? ""));
  if (
    cardsAreKnowledge &&
    connectionsAreKnowledge &&
    !hasStudentCard &&
    problems.length === 0
  ) {
    return "initial";
  }
  return "student_edited";
}

/**
 * Deadline updates are never treated as the figure at submission time,
 * even when the student submitted again afterwards. There is no older row
 * to restore.
 */
export function finalRelatedDiagramTimingFlags(input: {
  diagramSavedAt: string;
  submittedAt: string;
  deadlineAt: string;
}): { savedAfterSubmission: boolean; savedAfterDeadline: boolean } {
  const saved = Date.parse(input.diagramSavedAt);
  const submitted = Date.parse(input.submittedAt);
  const deadline = Date.parse(input.deadlineAt);
  if (Number.isNaN(saved) || Number.isNaN(submitted) || Number.isNaN(deadline)) {
    return { savedAfterSubmission: true, savedAfterDeadline: true };
  }
  return {
    savedAfterSubmission: saved > submitted,
    savedAfterDeadline: saved >= deadline,
  };
}

export function classifyFinalRelatedDiagramFidelity(input: {
  diagramSavedAt: string;
  submittedAt: string;
  deadlineAt: string;
}): FinalRelatedDiagramFidelity {
  const flags = finalRelatedDiagramTimingFlags(input);
  if (flags.savedAfterDeadline) return "latest_head_after_deadline";
  if (flags.savedAfterSubmission) return "latest_head_after_submission";
  return "persisted_head_not_after_submission";
}

export function finalRelatedDiagramFidelityIsSubmissionTime(
  fidelity: FinalRelatedDiagramFidelity,
): boolean {
  switch (fidelity) {
    case "persisted_head_not_after_submission":
    case "latest_head_after_submission":
    case "latest_head_after_deadline":
      return false;
  }
}

export const FINAL_RELATED_DIAGRAM_STATE_LABEL: Record<
  FinalRelatedDiagramState,
  string
> = {
  empty: "空の関連図",
  initial: "初期状態",
  student_edited: "関連図あり",
};

export const FINAL_RELATED_DIAGRAM_FIDELITY_LABEL: Record<
  FinalRelatedDiagramFidelity,
  string
> = {
  persisted_head_not_after_submission:
    "最新保存版です。提出時点の図ではありません。評価対象提出より後の保存はなく、期限より前の保存です。",
  latest_head_after_submission:
    "最新保存版です。提出後に更新されており、提出時点の図ではありません。",
  latest_head_after_deadline:
    "最新保存版です。期限後に更新されており、提出時点の図ではありません。",
};

function collectEvidenceIds(
  rows: unknown,
  cardIds: string[],
  connectionIds: string[],
  seenCards: Set<string>,
  seenConnections: Set<string>,
) {
  if (!Array.isArray(rows)) return;
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    const source =
      record.evidence && typeof record.evidence === "object"
        ? (record.evidence as Record<string, unknown>)
        : record;
    const cards = Array.isArray(source.cardIds) ? source.cardIds : [];
    const connections = Array.isArray(source.connectionIds)
      ? source.connectionIds
      : [];
    for (const id of cards) {
      if (typeof id !== "string" || !id || seenCards.has(id)) continue;
      seenCards.add(id);
      cardIds.push(id);
    }
    for (const id of connections) {
      if (typeof id !== "string" || !id || seenConnections.has(id)) continue;
      seenConnections.add(id);
      connectionIds.push(id);
    }
  }
}

export function finalRelatedDiagramEvidenceEmphasis(ai: unknown): {
  cardIds: string[];
  connectionIds: string[];
} {
  const cardIds: string[] = [];
  const connectionIds: string[] = [];
  const seenCards = new Set<string>();
  const seenConnections = new Set<string>();
  const root =
    ai && typeof ai === "object" ? (ai as Record<string, unknown>) : null;
  collectEvidenceIds(
    root?.dimensionFindings,
    cardIds,
    connectionIds,
    seenCards,
    seenConnections,
  );
  collectEvidenceIds(
    root?.reviewPoints,
    cardIds,
    connectionIds,
    seenCards,
    seenConnections,
  );
  collectEvidenceIds(
    root?.teacherCheckItems,
    cardIds,
    connectionIds,
    seenCards,
    seenConnections,
  );
  return { cardIds, connectionIds };
}

export const FINAL_RELATED_DIAGRAM_LINK_LABEL: Record<
  FinalRelatedDiagramLinkStatus,
  string
> = {
  captured: "固定済み",
  ready: "固定できます",
  not_saved: "関連図未保存",
  ambiguous: "紐付け要確認",
  cycle_conflict: "紐付け要確認",
  not_final: "最終提出ではありません",
};
