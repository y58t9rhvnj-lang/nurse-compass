/**
 * Form3 evaluation materials for lecture-version submissions.
 * Cards are primary. Empty finalForm / classification / needMoreInformation
 * do not make the artifact unevaluable. Legacy Final-only submissions remain readable.
 */

type Rec = Record<string, unknown>;

export const FORM3_PRIMARY_EVALUATION_FIELDS = [
  "informationCards",
  "assessmentCards",
  "evidenceInformationIds",
  "interpretation",
] as const;

export const FORM3_NON_REQUIRED_LECTURE_FIELDS = [
  "finalForm",
  "classification",
  "needMoreInformation",
] as const;

export type Form3EvaluationMaterials = {
  policyVersion: "2026.6";
  primarySource: "cards" | "legacy_final" | "none";
  informationCards: unknown[];
  assessmentCards: unknown[];
  legacyFinalForm: unknown | null;
  hasCardWriting: boolean;
  hasLegacyFinalWriting: boolean;
};

function isRecord(value: unknown): value is Rec {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function nonempty(value: unknown): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

function cardIsActive(card: Rec, archivedValue: string): boolean {
  return card.status !== archivedValue;
}

export function form3HasCardWriting(form3: unknown): boolean {
  if (!isRecord(form3)) return false;
  for (const card of asArray(form3.informationCards)) {
    if (isRecord(card) && cardIsActive(card, "archived") && nonempty(card.content)) return true;
  }
  for (const card of asArray(form3.assessmentCards)) {
    if (isRecord(card) && cardIsActive(card, "archived") && nonempty(card.interpretation)) return true;
  }
  return false;
}

export function form3HasLegacyFinalWriting(form3: unknown): boolean {
  if (!isRecord(form3) || !isRecord(form3.finalForm)) return false;
  for (const pattern of Object.values(form3.finalForm)) {
    if (!isRecord(pattern)) continue;
    if (nonempty(pattern.informationSO) || nonempty(pattern.interpretationAnalysisCareNeed)) return true;
  }
  return false;
}

export function form3HasEvaluableStudentWriting(form3: unknown): boolean {
  return form3HasCardWriting(form3) || form3HasLegacyFinalWriting(form3);
}

export function projectForm3EvaluationMaterials(form3: unknown): Form3EvaluationMaterials {
  const root = isRecord(form3) ? form3 : {};
  const hasCardWriting = form3HasCardWriting(root);
  const hasLegacyFinalWriting = form3HasLegacyFinalWriting(root);
  return {
    policyVersion: "2026.6",
    primarySource: hasCardWriting ? "cards" : hasLegacyFinalWriting ? "legacy_final" : "none",
    informationCards: asArray(root.informationCards),
    assessmentCards: asArray(root.assessmentCards),
    legacyFinalForm: isRecord(root.finalForm) ? root.finalForm : null,
    hasCardWriting,
    hasLegacyFinalWriting,
  };
}
