/**
 * Teacher-facing consistency checks after the existing result schema is validated.
 * Does not infer intent from keywords, assign points, or mutate an imported candidate.
 */

export type LectureReviewAxis = "not_applicable" | "weak" | "partial" | "established";

export type LectureReviewDiagram = {
  problem: "present" | "absent" | "uncertain";
  focus: LectureReviewAxis | "not_applicable" | string;
  level: 1 | 2 | 3 | 4 | 5 | null;
  update: "established" | "partial" | "not_observed" | string;
  change?: { before: string; after: string; evidence: readonly string[] };
  review: "AUTO_CLEAR" | "REVIEW" | "REQUIRED" | string;
};

export type LectureReviewItem = {
  section: "form2" | "form3" | "summary";
  key: string;
  score: 1 | 2 | 3 | 4 | 5 | null;
  basis: "observed" | "insufficient" | "unchecked";
  reason: string;
  evidence: readonly string[];
};

export function lectureReviewChecks(
  diagram: LectureReviewDiagram | null,
  items: readonly LectureReviewItem[],
  validDiagramAndForm3Refs: ReadonlySet<string>,
): string[] {
  const issues: string[] = [];
  if (diagram) {
    if (diagram.problem === "uncertain") issues.push("RD4_CONFIRM_PROBLEM");
    else if ((diagram.problem === "absent") !== (diagram.focus === "not_applicable")) {
      issues.push("RD4_APPLICABILITY");
    }
    if (diagram.level === null && diagram.review !== "REQUIRED") issues.push("LEVEL_REQUIRES_REVIEW");
    if (diagram.level !== null && diagram.level >= 4 && diagram.problem !== "present") {
      issues.push("CHECK_LEVEL4_BASIS");
    }
    if (diagram.level === 5) {
      const change = diagram.change;
      if (
        diagram.update !== "established" ||
        !change?.before.trim() ||
        !change.after.trim() ||
        change.before.trim() === change.after.trim() ||
        !change.evidence.length ||
        change.evidence.some((id) => !validDiagramAndForm3Refs.has(id))
      ) {
        issues.push("CHECK_LEVEL5_UPDATE");
      }
    }
  }
  for (const item of items) {
    const key = `${item.section}.${item.key}`;
    if (!item.reason.trim()) issues.push(`REASON_MISSING/${key}`);
    if (item.score !== null && (item.basis === "insufficient" || item.evidence.length === 0)) {
      issues.push(`INSUFFICIENT_EVIDENCE/${key}`);
    } else if (item.score === 1 && item.basis !== "observed") {
      issues.push(`CHECK_LOW_SCORE/${key}`);
    }
  }
  return issues;
}

export function diagramProblemPresence(diagram: unknown): "present" | "absent" | "uncertain" {
  if (!diagram || typeof diagram !== "object" || Array.isArray(diagram)) return "uncertain";
  const root = diagram as Record<string, unknown>;
  const graph = root.graph && typeof root.graph === "object" && !Array.isArray(root.graph)
    ? root.graph as Record<string, unknown>
    : root;
  if (!Array.isArray(graph.cards)) return "uncertain";
  const problems = Array.isArray(graph.nursingProblems) ? graph.nursingProblems : [];
  const hasProblemCard = graph.cards.some((card) =>
    Boolean(card) && typeof card === "object" && (card as { cardType?: unknown }).cardType === "nursing_problem",
  );
  if (hasProblemCard || problems.length > 0) return "present";
  return "absent";
}
