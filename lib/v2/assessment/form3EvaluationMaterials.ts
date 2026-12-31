/**
 * Form3 evaluation materials for lecture-version submissions.
 * Cards are primary. Empty finalForm / classification / needMoreInformation
 * do not make the artifact unevaluable. Legacy Final-only submissions remain readable.
 * Format is chosen from saved payload provenance, not from empty fields or schemaVersion alone.
 */

import { selectForm3PrintVisibleCards } from "@/lib/form3/v2/form3V2PrintCompose";
import type { Form3AssessmentCardV2, Form3InformationCardV2 } from "@/lib/form3/v2/form3V2Types";
import {
  FORM3_LECTURE_SOURCE_REVISION,
  lectureEvidence,
  type Form3LectureDiagramRef,
} from "@/lib/v2/assessment/form3LectureEvidence";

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

export type Form3SubmissionProvenance = "lecture_cards" | "legacy_final" | "unknown";

export type Form3EvaluationMaterials = {
  policyVersion: "2026.6";
  sourceRevision: typeof FORM3_LECTURE_SOURCE_REVISION;
  provenance: Form3SubmissionProvenance;
  primarySource: "cards" | "legacy_final" | "none" | "unknown";
  informationCards: unknown[];
  assessmentCards: unknown[];
  legacyFinalForm: unknown | null;
  hasCardWriting: boolean;
  hasLegacyFinalWriting: boolean;
  needsTeacherReview: boolean;
  lectureEvidence: ReturnType<typeof lectureEvidence> | null;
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

export function resolveForm3SubmissionProvenance(form3: unknown): Form3SubmissionProvenance {
  if (!isRecord(form3)) return "unknown";
  const hasLectureShape = Array.isArray(form3.informationCards) && Array.isArray(form3.assessmentCards);
  const hasLegacyShape = isRecord(form3.patterns);
  if (hasLectureShape && !hasLegacyShape) return "lecture_cards";
  if (hasLegacyShape && !hasLectureShape) return "legacy_final";
  return "unknown";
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
  if (!isRecord(form3)) return false;
  if (isRecord(form3.finalForm)) {
    for (const pattern of Object.values(form3.finalForm)) {
      if (!isRecord(pattern)) continue;
      if (nonempty(pattern.informationSO) || nonempty(pattern.interpretationAnalysisCareNeed)) return true;
    }
  }
  if (isRecord(form3.patterns)) {
    for (const pattern of Object.values(form3.patterns)) {
      if (!isRecord(pattern)) continue;
      if (nonempty(pattern.informationSO) || nonempty(pattern.interpretation) || nonempty(pattern.interpretationAnalysisCareNeed)) {
        return true;
      }
    }
  }
  return false;
}

export function form3HasEvaluableStudentWriting(form3: unknown): boolean {
  return form3HasCardWriting(form3) || form3HasLegacyFinalWriting(form3);
}

function asInfoCards(value: unknown): { cards: Form3InformationCardV2[]; ambiguous: boolean } {
  const cards: Form3InformationCardV2[] = [];
  let ambiguous = false;
  asArray(value).filter(isRecord).forEach((card, index) => {
    if (typeof card.id !== "string" || !card.id.trim()) {
      ambiguous = true;
      return;
    }
    cards.push({
      id: card.id,
      content: typeof card.content === "string" ? card.content : "",
      soType: card.soType === "S" || card.soType === "O" ? card.soType : null,
      sourceType: "other",
      patternKeys: Array.isArray(card.patternKeys)
        ? card.patternKeys.filter((key): key is Form3InformationCardV2["patternKeys"][number] => typeof key === "string") as Form3InformationCardV2["patternKeys"]
        : typeof card.patternKey === "string"
          ? [card.patternKey as Form3InformationCardV2["patternKeys"][number]]
          : [],
      order: typeof card.order === "number" ? card.order : index,
      status: card.status === "archived" ? "archived" : "active",
      createdAt: typeof card.createdAt === "string" ? card.createdAt : "",
      updatedAt: typeof card.updatedAt === "string" ? card.updatedAt : "",
    });
  });
  return { cards, ambiguous };
}

function asAssessmentCards(value: unknown): { cards: Form3AssessmentCardV2[]; ambiguous: boolean } {
  const cards: Form3AssessmentCardV2[] = [];
  let ambiguous = false;
  asArray(value).filter(isRecord).forEach((card, index) => {
    if (typeof card.id !== "string" || !card.id.trim()) {
      ambiguous = true;
      return;
    }
    cards.push({
      id: card.id,
      interpretation: typeof card.interpretation === "string" ? card.interpretation : "",
      classification: null,
      evidenceInformationIds: Array.isArray(card.evidenceInformationIds)
        ? card.evidenceInformationIds.filter((id): id is string => typeof id === "string")
        : [],
      needMoreInformation: "",
      patternKey: typeof card.patternKey === "string" ? card.patternKey as Form3AssessmentCardV2["patternKey"] : null,
      order: typeof card.order === "number" ? card.order : index,
      status: card.status === "archived" ? "archived" : "draft",
      createdAt: typeof card.createdAt === "string" ? card.createdAt : "",
      updatedAt: typeof card.updatedAt === "string" ? card.updatedAt : "",
    });
  });
  return { cards, ambiguous };
}

export function diagramInformationRefsFromUnknown(diagram: unknown): Form3LectureDiagramRef[] {
  if (!isRecord(diagram)) return [];
  const graph = isRecord(diagram.graph) ? diagram.graph : diagram;
  const refs: Form3LectureDiagramRef[] = [];
  for (const source of asArray(graph.cardSources)) {
    if (!isRecord(source)) continue;
    if (source.sourceType !== "form3_information_card" && source.sourceType !== "form3_assessment") continue;
    if (typeof source.cardId !== "string" || typeof source.sourceId !== "string") continue;
    refs.push({ cardId: source.cardId, sourceId: source.sourceId, sourceType: source.sourceType });
  }
  return refs;
}

export function projectForm3EvaluationMaterials(
  form3: unknown,
  diagram?: unknown,
): Form3EvaluationMaterials {
  const root = isRecord(form3) ? form3 : {};
  const provenance = resolveForm3SubmissionProvenance(form3);
  const hasCardWriting = form3HasCardWriting(root);
  const hasLegacyFinalWriting = form3HasLegacyFinalWriting(root);
  const info = provenance === "lecture_cards" ? asInfoCards(root.informationCards) : { cards: [], ambiguous: false };
  const assess = provenance === "lecture_cards" ? asAssessmentCards(root.assessmentCards) : { cards: [], ambiguous: false };
  const visible = provenance === "lecture_cards"
    ? selectForm3PrintVisibleCards({
      informationCards: info.cards,
      assessmentCards: assess.cards,
    })
    : { informationCards: [], assessmentCards: [] };
  const visibleInfoIds = new Set(visible.informationCards.map((card) => card.id));
  const visibleAssessIds = new Set(visible.assessmentCards.map((card) => card.id));
  let evidence: ReturnType<typeof lectureEvidence> | null = null;
  let evidenceFailed = info.ambiguous || assess.ambiguous;
  if (provenance === "lecture_cards") {
    try {
      evidence = lectureEvidence({
        mode: "lecture",
        informationCards: visible.informationCards.map((card) => ({
          id: card.id,
          content: card.content,
          patternKeys: card.patternKeys,
          soType: card.soType,
          status: card.status,
        })),
        assessmentCards: visible.assessmentCards.map((card) => ({
          id: card.id,
          patternKey: card.patternKey,
          interpretation: card.interpretation,
          evidenceInformationIds: card.evidenceInformationIds,
          status: card.status,
        })),
        archivedInformationCards: info.cards
          .filter((card) => card.status === "archived" && !visibleInfoIds.has(card.id))
          .map((card) => ({
            id: card.id,
            content: card.content,
            patternKeys: card.patternKeys,
            soType: card.soType,
            status: card.status,
          })),
        archivedAssessmentCards: assess.cards
          .filter((card) => card.status === "archived" && !visibleAssessIds.has(card.id))
          .map((card) => ({
            id: card.id,
            patternKey: card.patternKey,
            interpretation: card.interpretation,
            evidenceInformationIds: card.evidenceInformationIds,
            status: card.status,
          })),
        diagramInformationRefs: diagramInformationRefsFromUnknown(diagram),
      });
    } catch {
      evidenceFailed = true;
    }
  }

  let primarySource: Form3EvaluationMaterials["primarySource"] = "none";
  if (provenance === "unknown") primarySource = "unknown";
  else if (provenance === "lecture_cards") primarySource = hasCardWriting ? "cards" : "none";
  else if (hasLegacyFinalWriting) primarySource = "legacy_final";

  return {
    policyVersion: "2026.6",
    sourceRevision: FORM3_LECTURE_SOURCE_REVISION,
    provenance,
    primarySource,
    informationCards: provenance === "lecture_cards" ? visible.informationCards : asArray(root.informationCards),
    assessmentCards: provenance === "lecture_cards" ? visible.assessmentCards : asArray(root.assessmentCards),
    legacyFinalForm: isRecord(root.finalForm) ? root.finalForm : isRecord(root.patterns) ? root.patterns : null,
    hasCardWriting,
    hasLegacyFinalWriting,
    needsTeacherReview: provenance === "unknown" || evidenceFailed || Boolean(evidence?.missing.length),
    lectureEvidence: evidence,
  };
}
