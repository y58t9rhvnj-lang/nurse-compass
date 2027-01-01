/**
 * Final-milestone category reviews.
 * Form2 / form3 / summative stay on the existing 7-key rubric.
 * Related-diagram teacher scores stay on RD-1 to RD-4 plus overall Level.
 * This module does not change criteria, scoring, or stored AI results.
 */

import {
  ASSESSMENT_RUBRIC_KEYS,
  ASSESSMENT_RUBRIC_LABELS,
  canCompleteAssessmentReview,
  emptyRubricScores,
  parseRubricScores,
  type AssessmentRubricKey,
  type AssessmentRubricScores,
} from "./assessmentRubric";
import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  parseRelatedDiagramRubricScores,
  validateRelatedDiagramReviewComplete,
  type RelatedDiagramRubricScores,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";

export const FINAL_CATEGORY_KEYS = [
  "form2",
  "form3",
  "related_diagram",
  "summative",
] as const;

export type FinalCategoryKey = (typeof FINAL_CATEGORY_KEYS)[number];

export const FINAL_FORM_CATEGORY_KEYS = ["form2", "form3", "summative"] as const;
export type FinalFormCategoryKey = (typeof FINAL_FORM_CATEGORY_KEYS)[number];

export const FINAL_CATEGORY_LABELS: Record<FinalCategoryKey, string> = {
  form2: "様式2",
  form3: "様式3",
  related_diagram: "関連図",
  summative: "最終総括",
};

export type FinalCategoryProgressStatus =
  | "unconfirmed"
  | "draft"
  | "completed"
  | "returned"
  | "unevaluable";

export const FINAL_CATEGORY_PROGRESS_LABELS: Record<
  FinalCategoryProgressStatus,
  string
> = {
  unconfirmed: "未確認",
  draft: "下書き",
  completed: "確定",
  returned: "返却済み",
  unevaluable: "評価不能",
};

export type FinalCategoryReviewStatus = "draft" | "completed";

export type FinalFormCategoryDraft = {
  rubricScores: AssessmentRubricScores;
  itemRationales: Partial<Record<AssessmentRubricKey, string>>;
  studentItemRationales: Partial<Record<AssessmentRubricKey, string>>;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
  status: FinalCategoryReviewStatus;
  returnedAt: string | null;
  returnRevokedAt: string | null;
  adoptedSnapshot: FinalFormAdoptedSnapshot | null;
};

export type FinalFormAdoptedSnapshot = {
  comments?: import("./adoptionFeedback").Comments;
  rubricScores: AssessmentRubricScores;
  itemRationales: Partial<Record<AssessmentRubricKey, string>>;
  studentItemRationales: Partial<Record<AssessmentRubricKey, string>>;
};

export type FinalRelatedDiagramDraft = {
  scores: RelatedDiagramRubricScores;
  itemRationales: Partial<Record<import("@/lib/v2/relatedDiagram/relatedDiagramRubric").RelatedDiagramDiagnosticKey, string>>;
  studentItemRationales: Partial<Record<import("@/lib/v2/relatedDiagram/relatedDiagramRubric").RelatedDiagramDiagnosticKey, string>>;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
  status: FinalCategoryReviewStatus;
  returnedAt: string | null;
  returnRevokedAt: string | null;
  adoptedLevel: number | null;
  adoptedRdSnapshot: {
    rubricScores: RelatedDiagramRubricScores;
    itemRationales: Partial<Record<import("@/lib/v2/relatedDiagram/relatedDiagramRubric").RelatedDiagramDiagnosticKey, string>>;
    studentItemRationales: Partial<Record<import("@/lib/v2/relatedDiagram/relatedDiagramRubric").RelatedDiagramDiagnosticKey, string>>;
  } | null;
};

export function emptyItemRationales(): Partial<Record<AssessmentRubricKey, string>> {
  const out: Partial<Record<AssessmentRubricKey, string>> = {};
  for (const key of ASSESSMENT_RUBRIC_KEYS) out[key] = "";
  return out;
}

export function parseItemRationales(
  raw: unknown,
): Partial<Record<AssessmentRubricKey, string>> {
  const out = emptyItemRationales();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const o = raw as Record<string, unknown>;
  for (const key of ASSESSMENT_RUBRIC_KEYS) {
    const v = o[key];
    out[key] = typeof v === "string" ? v : "";
  }
  return out;
}

export function parseAdoptedSnapshot(raw: unknown): FinalFormAdoptedSnapshot | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const o = raw as Record<string, unknown>;
  return {
    comments: (o.comments ?? {}) as import("./adoptionFeedback").Comments,
    rubricScores: parseRubricScores(o.rubricScores ?? o.rubric_scores),
    itemRationales: parseItemRationales(o.itemRationales ?? o.item_rationales),
    studentItemRationales: parseItemRationales(o.studentItemRationales ?? o.student_item_rationales),
  };
}

export function isCurrentlyReturned(input: {
  returnedAt: string | null;
  returnRevokedAt: string | null;
}): boolean {
  return Boolean(input.returnedAt) && !input.returnRevokedAt;
}

export function teacherModifiedFormKeys(input: {
  draft: Pick<FinalFormCategoryDraft, "rubricScores" | "itemRationales" | "studentItemRationales" | "adoptedSnapshot">;
}): AssessmentRubricKey[] {
  const adopted = input.draft.adoptedSnapshot;
  if (!adopted) return [];
  return ASSESSMENT_RUBRIC_KEYS.filter((key) => {
    const score = input.draft.rubricScores[key] ?? null;
    const adoptedScore = adopted.rubricScores[key] ?? null;
    const rationale = (input.draft.itemRationales[key] ?? "").trim();
    const adoptedRationale = (adopted.itemRationales[key] ?? "").trim();
    const studentRationale = (input.draft.studentItemRationales[key] ?? "").trim();
    const adoptedStudentRationale = (adopted.studentItemRationales[key] ?? "").trim();
    return score !== adoptedScore || rationale !== adoptedRationale || studentRationale !== adoptedStudentRationale;
  });
}

export function teacherModifiedRelatedLevel(input: {
  overallLevel: number | null | undefined;
  adoptedLevel: number | null;
}): boolean {
  if (input.adoptedLevel == null) return false;
  return (input.overallLevel ?? null) !== input.adoptedLevel;
}

export function categoryProgressStatus(input: {
  unevaluable: boolean;
  review: {
    status: FinalCategoryReviewStatus;
    returnedAt: string | null;
    returnRevokedAt: string | null;
  } | null;
}): FinalCategoryProgressStatus {
  if (input.review) {
    if (isCurrentlyReturned(input.review)) return "returned";
    if (input.review.status === "completed") return "completed";
    return "draft";
  }
  if (input.unevaluable) return "unevaluable";
  return "unconfirmed";
}

export function canCompleteFormCategory(input: {
  overallComment: string;
  rubricScores: AssessmentRubricScores;
}): boolean {
  return canCompleteAssessmentReview(input);
}

export function canCompleteRelatedDiagramCategory(
  scores: RelatedDiagramRubricScores,
): { ok: true } | { ok: false; message: string } {
  return validateRelatedDiagramReviewComplete(parseRelatedDiagramRubricScores(scores));
}

export type StudentVisibleFormCategory = {
  category: FinalFormCategoryKey;
  label: string;
  rubricScores: AssessmentRubricScores;
  studentItemRationales: Partial<Record<AssessmentRubricKey, string>>;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
};

export type StudentVisibleRelatedDiagram = {
  category: "related_diagram";
  label: string;
  scores: RelatedDiagramRubricScores;
  studentItemRationales: Partial<Record<import("@/lib/v2/relatedDiagram/relatedDiagramRubric").RelatedDiagramDiagnosticKey, string>>;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
};

export function studentVisibleFormCategory(input: {
  category: FinalFormCategoryKey;
  rubricScores: unknown;
  studentItemRationales?: unknown;
  itemRationales?: unknown;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote?: string;
}): StudentVisibleFormCategory {
  return {
    category: input.category,
    label: FINAL_CATEGORY_LABELS[input.category],
    rubricScores: parseRubricScores(input.rubricScores),
    studentItemRationales: parseItemRationales(input.studentItemRationales ?? {}),
    overallComment: input.overallComment,
    strengthsComment: input.strengthsComment,
    nextStepsComment: input.nextStepsComment,
    missingInformationComment: input.missingInformationComment,
  };
}

export function studentVisibleRelatedDiagramCategory(input: {
  scores: unknown;
  studentItemRationales?: unknown;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote?: string;
}): StudentVisibleRelatedDiagram {
  const scores = parseRelatedDiagramRubricScores(input.scores);
  const raw = input.studentItemRationales && typeof input.studentItemRationales === "object" && !Array.isArray(input.studentItemRationales)
    ? input.studentItemRationales as Record<string, unknown>
    : {};
  return {
    category: "related_diagram",
    label: FINAL_CATEGORY_LABELS.related_diagram,
    scores: {
      rd1_form3_continuity: scores.rd1_form3_continuity ?? null,
      rd2_relation_validity: scores.rd2_relation_validity ?? null,
      rd3_cross_pattern_integration: scores.rd3_cross_pattern_integration ?? null,
      rd4_nursing_problem_focus: scores.rd4_nursing_problem_focus ?? null,
      overall_level: scores.overall_level ?? null,
    },
    studentItemRationales: {
      rd1_form3_continuity: typeof raw.rd1_form3_continuity === "string" ? raw.rd1_form3_continuity : "",
      rd2_relation_validity: typeof raw.rd2_relation_validity === "string" ? raw.rd2_relation_validity : "",
      rd3_cross_pattern_integration: typeof raw.rd3_cross_pattern_integration === "string" ? raw.rd3_cross_pattern_integration : "",
      rd4_nursing_problem_focus: typeof raw.rd4_nursing_problem_focus === "string" ? raw.rd4_nursing_problem_focus : "",
    },
    overallComment: input.overallComment,
    strengthsComment: input.strengthsComment,
    nextStepsComment: input.nextStepsComment,
    missingInformationComment: input.missingInformationComment,
  };
}

export function emptyFormCategoryDraft(): FinalFormCategoryDraft {
  return {
    rubricScores: emptyRubricScores(),
    itemRationales: emptyItemRationales(),
    studentItemRationales: emptyItemRationales(),
    overallComment: "",
    strengthsComment: "",
    nextStepsComment: "",
    missingInformationComment: "",
    privateNote: "",
    status: "draft",
    returnedAt: null,
    returnRevokedAt: null,
    adoptedSnapshot: null,
  };
}

export function formCategoryHasTeacherInput(draft: FinalFormCategoryDraft): boolean {
  if (draft.overallComment.trim()) return true;
  if (draft.strengthsComment.trim()) return true;
  if (draft.nextStepsComment.trim()) return true;
  if (draft.missingInformationComment.trim()) return true;
  if (draft.privateNote.trim()) return true;
  for (const key of ASSESSMENT_RUBRIC_KEYS) {
    if (typeof draft.rubricScores[key] === "number") return true;
    if ((draft.itemRationales[key] ?? "").trim()) return true;
    if ((draft.studentItemRationales[key] ?? "").trim()) return true;
  }
  return false;
}

export { ASSESSMENT_RUBRIC_KEYS, ASSESSMENT_RUBRIC_LABELS, RELATED_DIAGRAM_DIAGNOSTIC_KEYS };
