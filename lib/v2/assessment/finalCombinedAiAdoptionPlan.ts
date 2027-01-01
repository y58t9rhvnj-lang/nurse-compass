/**
 * Plans adoption of combined final AI into teacher drafts.
 * Does not write scores, change AI originals, or convert qualitative findings.
 * Null and unevaluable values are never turned into scores.
 */

import {
  ASSESSMENT_RUBRIC_KEYS,
  ASSESSMENT_RUBRIC_LABELS,
  type AssessmentRubricKey,
} from "./assessmentRubric";
import {
  emptyFormCategoryDraft,
  type FinalCategoryKey,
  type FinalFormCategoryDraft,
  type FinalFormCategoryKey,
  type FinalRelatedDiagramDraft,
} from "./finalCategoryReview";
import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_RUBRIC_LABELS,
  type RelatedDiagramDiagnosticKey,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import type { FinalRdItemAiNormalized } from "./finalRelatedDiagramRdAi";
import {
  buildCombinedAiStudentView,
  type CombinedAiSectionView,
  type CombinedAiStudentView,
} from "./finalCombinedAiStudentView";

export type AdoptionScope = "item" | "category" | "student";
export type AdoptionMode = "fill_empty" | "replace";

export type FormAdoptionChange = {
  category: FinalFormCategoryKey;
  key: AssessmentRubricKey;
  label: string;
  beforeScore: number | null;
  afterScore: number | null;
  beforeRationale: string;
  afterRationale: string;
  skippedReason: string | null;
};

export type LevelAdoptionChange = {
  category: "related_diagram";
  key: "overall_level";
  label: string;
  beforeScore: number | null;
  afterScore: number | null;
  skippedReason: string | null;
};

export type RdAdoptionChange = {
  category: "related_diagram";
  key: RelatedDiagramDiagnosticKey;
  label: string;
  beforeScore: number | null;
  afterScore: number | null;
  beforeRationale: string;
  afterRationale: string;
  skippedReason: string | null;
};

export type AdoptionPlan = {
  scope: AdoptionScope;
  mode: AdoptionMode;
  formChanges: FormAdoptionChange[];
  rdChanges: RdAdoptionChange[];
  levelChange: LevelAdoptionChange | null;
  skipped: string[];
  requiresReplaceConfirm: boolean;
};

function adoptableScore(scoreLabel: string): number | null {
  if (!/^[1-5]$/.test(scoreLabel)) return null;
  return Number(scoreLabel);
}

function teacherOwnsFormItem(
  draft: FinalFormCategoryDraft,
  key: AssessmentRubricKey,
): boolean {
  const score = draft.rubricScores[key] ?? null;
  const rationale = (draft.itemRationales[key] ?? "").trim();
  const adoptedScore = draft.adoptedSnapshot?.rubricScores[key] ?? null;
  const adoptedRationale = (draft.adoptedSnapshot?.itemRationales[key] ?? "").trim();
  const hasValue = typeof score === "number" || rationale.length > 0;
  if (!hasValue) return false;
  if (!draft.adoptedSnapshot) return true;
  return score !== adoptedScore || rationale !== adoptedRationale;
}

function teacherOwnsRdItem(
  draft: FinalRelatedDiagramDraft,
  key: RelatedDiagramDiagnosticKey,
): boolean {
  const score = draft.scores[key] ?? null;
  const rationale = (draft.itemRationales?.[key] ?? "").trim();
  const adoptedScore = draft.adoptedRdSnapshot?.rubricScores[key] ?? null;
  const adoptedRationale = (draft.adoptedRdSnapshot?.itemRationales[key] ?? "").trim();
  const hasValue = typeof score === "number" || rationale.length > 0;
  if (!hasValue) return false;
  if (!draft.adoptedRdSnapshot) return true;
  return score !== adoptedScore || rationale !== adoptedRationale;
}

function teacherOwnsLevel(draft: FinalRelatedDiagramDraft): boolean {
  const level = draft.scores.overall_level ?? null;
  if (typeof level !== "number") return false;
  if (draft.adoptedLevel == null) return true;
  return level !== draft.adoptedLevel;
}

function planFormSection(input: {
  category: FinalFormCategoryKey;
  section: CombinedAiSectionView;
  draft: FinalFormCategoryDraft;
  keys: readonly AssessmentRubricKey[];
  mode: AdoptionMode;
}): FormAdoptionChange[] {
  if (input.section.status !== "saved") {
    return input.keys.map((key) => ({
      category: input.category,
      key,
      label: ASSESSMENT_RUBRIC_LABELS[key],
      beforeScore: input.draft.rubricScores[key] ?? null,
      afterScore: input.draft.rubricScores[key] ?? null,
      beforeRationale: input.draft.itemRationales[key] ?? "",
      afterRationale: input.draft.itemRationales[key] ?? "",
      skippedReason:
        input.section.status === "unevaluable"
          ? input.section.unevaluableReason ?? "評価不能"
          : "AI評価がありません",
    }));
  }

  const byKey = new Map(input.section.items.map((item) => [item.rubricKey, item]));
  return input.keys.map((key) => {
    const item = byKey.get(key);
    const beforeScore = input.draft.rubricScores[key] ?? null;
    const beforeRationale = input.draft.itemRationales[key] ?? "";
    const aiScore = item ? adoptableScore(item.scoreLabel) : null;
    if (aiScore == null) {
      return {
        category: input.category,
        key,
        label: ASSESSMENT_RUBRIC_LABELS[key],
        beforeScore,
        afterScore: beforeScore,
        beforeRationale,
        afterRationale: beforeRationale,
        skippedReason: "点数が空のため採用しません",
      };
    }
    if (input.mode === "fill_empty" && teacherOwnsFormItem(input.draft, key)) {
      return {
        category: input.category,
        key,
        label: ASSESSMENT_RUBRIC_LABELS[key],
        beforeScore,
        afterScore: beforeScore,
        beforeRationale,
        afterRationale: beforeRationale,
        skippedReason: "教員が入力・修正した項目は上書きしません",
      };
    }
    return {
      category: input.category,
      key,
      label: ASSESSMENT_RUBRIC_LABELS[key],
      beforeScore,
      afterScore: aiScore,
      beforeRationale,
      afterRationale: item?.rationale ?? "",
      skippedReason: null,
    };
  });
}

function planLevel(input: {
  view: CombinedAiStudentView;
  draft: FinalRelatedDiagramDraft;
  mode: AdoptionMode;
}): LevelAdoptionChange {
  const beforeScore = input.draft.scores.overall_level ?? null;
  if (input.view.relatedDiagram.status !== "saved") {
    return {
      category: "related_diagram",
      key: "overall_level",
      label: "総合到達Level",
      beforeScore,
      afterScore: beforeScore,
      skippedReason:
        input.view.relatedDiagram.status === "unevaluable"
          ? input.view.relatedDiagram.unevaluableReason ?? "評価不能"
          : "AI評価がありません",
    };
  }
  const aiLevel = adoptableScore(input.view.relatedDiagram.levelLabel);
  if (aiLevel == null) {
    return {
      category: "related_diagram",
      key: "overall_level",
      label: "総合到達Level",
      beforeScore,
      afterScore: beforeScore,
      skippedReason: "総合到達Levelが空のため採用しません",
    };
  }
  if (input.mode === "fill_empty" && teacherOwnsLevel(input.draft)) {
    return {
      category: "related_diagram",
      key: "overall_level",
      label: "総合到達Level",
      beforeScore,
      afterScore: beforeScore,
      skippedReason: "教員が入力・修正した総合到達Levelは上書きしません",
    };
  }
  return {
    category: "related_diagram",
    key: "overall_level",
    label: "総合到達Level",
    beforeScore,
    afterScore: aiLevel,
    skippedReason: null,
  };
}

function planRdItems(input: {
  rdAi: FinalRdItemAiNormalized | null | undefined;
  draft: FinalRelatedDiagramDraft;
  keys: readonly RelatedDiagramDiagnosticKey[];
  mode: AdoptionMode;
}): RdAdoptionChange[] {
  if (!input.rdAi || input.rdAi.status !== "saved") {
    return input.keys.map((key) => ({
      category: "related_diagram" as const,
      key,
      label: RELATED_DIAGRAM_RUBRIC_LABELS[key],
      beforeScore: input.draft.scores[key] ?? null,
      afterScore: input.draft.scores[key] ?? null,
      beforeRationale: input.draft.itemRationales?.[key] ?? "",
      afterRationale: input.draft.itemRationales?.[key] ?? "",
      skippedReason: input.rdAi?.status === "unevaluable" ? input.rdAi.unevaluableReason ?? "評価不能" : "RD追加評価がありません",
    }));
  }
  const byKey = new Map(input.rdAi.items.map((item) => [item.rubricKey, item]));
  return input.keys.map((key) => {
    const item = byKey.get(key);
    const beforeScore = input.draft.scores[key] ?? null;
    const beforeRationale = input.draft.itemRationales?.[key] ?? "";
    if (!item || item.score == null) {
      return {
        category: "related_diagram" as const,
        key,
        label: RELATED_DIAGRAM_RUBRIC_LABELS[key],
        beforeScore,
        afterScore: beforeScore,
        beforeRationale,
        afterRationale: beforeRationale,
        skippedReason: "点数が空のため採用しません",
      };
    }
    if (input.mode === "fill_empty" && teacherOwnsRdItem(input.draft, key)) {
      return {
        category: "related_diagram" as const,
        key,
        label: RELATED_DIAGRAM_RUBRIC_LABELS[key],
        beforeScore,
        afterScore: beforeScore,
        beforeRationale,
        afterRationale: beforeRationale,
        skippedReason: "教員が入力・修正した項目は上書きしません",
      };
    }
    return {
      category: "related_diagram" as const,
      key,
      label: RELATED_DIAGRAM_RUBRIC_LABELS[key],
      beforeScore,
      afterScore: item.score,
      beforeRationale,
      afterRationale: item.rationale,
      skippedReason: null,
    };
  });
}

export function planFinalCombinedAiAdoption(input: {
  result: unknown;
  rdAi?: FinalRdItemAiNormalized | null;
  scope: AdoptionScope;
  category?: FinalCategoryKey;
  keys?: Array<AssessmentRubricKey | RelatedDiagramDiagnosticKey>;
  mode?: AdoptionMode;
  rdOnly?: boolean;
  relatedWhole?: boolean;
  formDrafts: Record<FinalFormCategoryKey, FinalFormCategoryDraft>;
  relatedDraft: FinalRelatedDiagramDraft;
}): AdoptionPlan {
  const view = buildCombinedAiStudentView(input.result);
  const mode = input.mode ?? "fill_empty";
  const formChanges: FormAdoptionChange[] = [];
  let rdChanges: RdAdoptionChange[] = [];
  let levelChange: LevelAdoptionChange | null = null;
  const skipped: string[] = [];

  const includeForm = (category: FinalFormCategoryKey, keys: readonly AssessmentRubricKey[]) => {
    const section =
      category === "form2" ? view.form2 : category === "form3" ? view.form3 : view.summative;
    formChanges.push(
      ...planFormSection({
        category,
        section,
        draft: input.formDrafts[category] ?? emptyFormCategoryDraft(),
        keys,
        mode,
      }),
    );
  };

  if (input.scope === "student") {
    includeForm("form2", ASSESSMENT_RUBRIC_KEYS);
    includeForm("form3", ASSESSMENT_RUBRIC_KEYS);
    includeForm("summative", ASSESSMENT_RUBRIC_KEYS);
    rdChanges = planRdItems({ rdAi: input.rdAi, draft: input.relatedDraft, keys: RELATED_DIAGRAM_DIAGNOSTIC_KEYS, mode });
    levelChange = planLevel({ view, draft: input.relatedDraft, mode });
  } else if (input.scope === "category") {
    if (input.category === "related_diagram") {
      if (input.rdOnly || input.relatedWhole) {
        rdChanges = planRdItems({ rdAi: input.rdAi, draft: input.relatedDraft, keys: RELATED_DIAGRAM_DIAGNOSTIC_KEYS, mode });
      }
      if (!input.rdOnly) {
        levelChange = planLevel({ view, draft: input.relatedDraft, mode });
      }
    } else if (input.category === "form2" || input.category === "form3" || input.category === "summative") {
      includeForm(input.category, ASSESSMENT_RUBRIC_KEYS);
    }
  } else if (input.scope === "item") {
    if (input.category === "related_diagram") {
      const rdKeys = (input.keys ?? []).filter((key): key is RelatedDiagramDiagnosticKey =>
        (RELATED_DIAGRAM_DIAGNOSTIC_KEYS as readonly string[]).includes(key),
      );
      if (rdKeys.length) {
        rdChanges = planRdItems({ rdAi: input.rdAi, draft: input.relatedDraft, keys: rdKeys, mode });
      } else {
        levelChange = planLevel({ view, draft: input.relatedDraft, mode });
      }
    } else if (input.category === "form2" || input.category === "form3" || input.category === "summative") {
      const keys = (input.keys ?? []).filter((key): key is AssessmentRubricKey =>
        (ASSESSMENT_RUBRIC_KEYS as readonly string[]).includes(key),
      );
      includeForm(input.category, keys);
    }
  }

  for (const change of formChanges) {
    if (change.skippedReason) skipped.push(`${change.category}:${change.key}:${change.skippedReason}`);
  }
  for (const change of rdChanges) {
    if (change.skippedReason) skipped.push(`${change.category}:${change.key}:${change.skippedReason}`);
  }
  if (levelChange?.skippedReason) {
    skipped.push(`related_diagram:overall_level:${levelChange.skippedReason}`);
  }

  const requiresReplaceConfirm =
    mode === "replace" &&
    (formChanges.some((change) => !change.skippedReason && change.beforeScore != null) ||
      rdChanges.some((change) => !change.skippedReason && change.beforeScore != null) ||
      Boolean(levelChange && !levelChange.skippedReason && levelChange.beforeScore != null));

  return { scope: input.scope, mode, formChanges, rdChanges, levelChange, skipped, requiresReplaceConfirm };
}

export function applyFormAdoptionPlan(
  draft: FinalFormCategoryDraft,
  changes: FormAdoptionChange[],
  category: FinalFormCategoryKey,
): FinalFormCategoryDraft {
  const next: FinalFormCategoryDraft = {
    ...draft,
    rubricScores: { ...draft.rubricScores },
    itemRationales: { ...draft.itemRationales },
    studentItemRationales: { ...draft.studentItemRationales },
    adoptedSnapshot: {
      rubricScores: { ...(draft.adoptedSnapshot?.rubricScores ?? draft.rubricScores) },
      itemRationales: { ...(draft.adoptedSnapshot?.itemRationales ?? draft.itemRationales) },
      studentItemRationales: { ...(draft.adoptedSnapshot?.studentItemRationales ?? draft.studentItemRationales) },
    },
  };
  for (const change of changes) {
    if (change.category !== category || change.skippedReason) continue;
    next.rubricScores[change.key] = change.afterScore;
    next.itemRationales[change.key] = change.afterRationale;
    next.adoptedSnapshot!.rubricScores[change.key] = change.afterScore;
    next.adoptedSnapshot!.itemRationales[change.key] = change.afterRationale;
  }
  return next;
}

export function applyRdAdoptionPlan(
  draft: FinalRelatedDiagramDraft,
  changes: RdAdoptionChange[],
): FinalRelatedDiagramDraft {
  const next: FinalRelatedDiagramDraft = {
    ...draft,
    scores: { ...draft.scores },
    itemRationales: { ...(draft.itemRationales ?? {}) },
    studentItemRationales: { ...(draft.studentItemRationales ?? {}) },
    adoptedRdSnapshot: {
      rubricScores: { ...(draft.adoptedRdSnapshot?.rubricScores ?? draft.scores) },
      itemRationales: { ...(draft.adoptedRdSnapshot?.itemRationales ?? draft.itemRationales ?? {}) },
      studentItemRationales: { ...(draft.adoptedRdSnapshot?.studentItemRationales ?? draft.studentItemRationales ?? {}) },
    },
  };
  for (const change of changes) {
    if (change.skippedReason || change.afterScore == null) continue;
    next.scores[change.key] = change.afterScore;
    next.itemRationales[change.key] = change.afterRationale;
    next.adoptedRdSnapshot!.rubricScores[change.key] = change.afterScore;
    next.adoptedRdSnapshot!.itemRationales[change.key] = change.afterRationale;
  }
  return next;
}

export function applyLevelAdoptionPlan(
  draft: FinalRelatedDiagramDraft,
  change: LevelAdoptionChange | null,
): FinalRelatedDiagramDraft {
  if (!change || change.skippedReason || change.afterScore == null) return draft;
  return {
    ...draft,
    scores: { ...draft.scores, overall_level: change.afterScore },
    adoptedLevel: change.afterScore,
  };
}
