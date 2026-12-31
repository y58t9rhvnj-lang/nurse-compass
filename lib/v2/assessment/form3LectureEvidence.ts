/**
 * Lecture-version Form3 evidence projection.
 * Callers choose lecture vs legacy from submission provenance.
 * Empty fields and schemaVersion alone are not used as the format decision.
 * Diagram sources may point to information cards or assessment cards.
 * Archived cards stay in the submission snapshot as reference material only.
 */

export const FORM3_LECTURE_SOURCE_REVISION = "lecture-cards.1" as const;

export type Form3LectureInfoCard = {
  id: string;
  content: string;
  patternKeys: readonly string[];
  soType: string | null;
  status: string;
};

export type Form3LectureAssessmentCard = {
  id: string;
  patternKey: string | null;
  interpretation: string;
  evidenceInformationIds: readonly string[];
  status: string;
};

export type Form3LectureDiagramRef = {
  cardId: string;
  sourceId: string;
  sourceType?: "form3_information_card" | "form3_assessment";
};

export type Form3LectureEvidenceInput = {
  mode: "lecture";
  informationCards: readonly Form3LectureInfoCard[];
  assessmentCards: readonly Form3LectureAssessmentCard[];
  archivedInformationCards?: readonly Form3LectureInfoCard[];
  archivedAssessmentCards?: readonly Form3LectureAssessmentCard[];
  diagramInformationRefs: readonly Form3LectureDiagramRef[];
};

export type Form3LectureMissingRef = {
  owner: string;
  sourceId: string;
  from: "diagram" | "assessment";
  expectedType: "information" | "assessment";
};

export type Form3LectureArchivedRef = {
  owner: string;
  sourceId: string;
  from: "diagram" | "assessment";
  sourceType: "information" | "assessment";
};

function nonemptyId(id: string): boolean {
  return id.trim().length > 0;
}

export function lectureEvidence(input: Form3LectureEvidenceInput) {
  if (input.mode !== "lecture") throw new Error("unknown_source");
  const valid = new Set<string>();
  const missing: Form3LectureMissingRef[] = [];
  const archivedReferences: Form3LectureArchivedRef[] = [];

  function register(id: string) {
    if (!nonemptyId(id) || valid.has(id)) throw new Error("ambiguous_id");
    valid.add(id);
  }

  const informationCards = input.informationCards.map((card) => {
    register(card.id);
    return {
      id: card.id,
      content: card.content,
      patternKeys: [...card.patternKeys],
      soType: card.soType,
      status: card.status,
    };
  });
  const assessmentCards = input.assessmentCards.map((card) => {
    register(card.id);
    return {
      id: card.id,
      interpretation: card.interpretation,
      patternKey: card.patternKey,
      status: card.status,
      evidenceInformationIds: [...card.evidenceInformationIds],
    };
  });
  const archivedInformationCards = (input.archivedInformationCards ?? []).map((card) => {
    register(card.id);
    return {
      id: card.id,
      content: card.content,
      patternKeys: [...card.patternKeys],
      soType: card.soType,
      status: "archived",
    };
  });
  const archivedAssessmentCards = (input.archivedAssessmentCards ?? []).map((card) => {
    register(card.id);
    return {
      id: card.id,
      interpretation: card.interpretation,
      patternKey: card.patternKey,
      status: "archived",
      evidenceInformationIds: [...card.evidenceInformationIds],
    };
  });

  const primaryInfo = new Set(informationCards.map((card) => card.id));
  const archivedInfo = new Set(archivedInformationCards.map((card) => card.id));
  const primaryAssess = new Set(assessmentCards.map((card) => card.id));
  const archivedAssess = new Set(archivedAssessmentCards.map((card) => card.id));

  function resolve(
    owner: string,
    sourceId: string,
    from: Form3LectureMissingRef["from"],
    expectedType: Form3LectureMissingRef["expectedType"],
  ) {
    const primary = expectedType === "information" ? primaryInfo : primaryAssess;
    const archived = expectedType === "information" ? archivedInfo : archivedAssess;
    if (primary.has(sourceId)) return "primary" as const;
    if (archived.has(sourceId)) {
      archivedReferences.push({ owner, sourceId, from, sourceType: expectedType });
      return "archived" as const;
    }
    missing.push({ owner, sourceId, from, expectedType });
    return "missing" as const;
  }

  const resolvedAssessmentCards = assessmentCards.map((card) => ({
    ...card,
    evidenceInformationIds: card.evidenceInformationIds.filter((sourceId) =>
      resolve(card.id, sourceId, "assessment", "information") !== "missing",
    ),
  }));

  const diagramInformationRefs = input.diagramInformationRefs.filter((ref) => {
    const expectedType = ref.sourceType === "form3_assessment" ? "assessment" : "information";
    return resolve(ref.cardId, ref.sourceId, "diagram", expectedType) !== "missing";
  });

  return {
    sourceRevision: FORM3_LECTURE_SOURCE_REVISION,
    informationCards,
    assessmentCards: resolvedAssessmentCards,
    archivedInformationCards,
    archivedAssessmentCards,
    diagramInformationRefs,
    archivedReferences,
    missing,
  };
}

export function checkLectureReferences(
  input: Form3LectureEvidenceInput,
  refs: readonly string[],
  notes: readonly { owner: string; sourceId: string; impact: string }[],
) {
  const data = lectureEvidence(input);
  const ids = lectureForm3Ids(data);
  if (refs.some((id) => !ids.has(id))) throw new Error("evidence_not_in_snapshot");
  for (const missing of data.missing) {
    if (!notes.some((note) => note.owner === missing.owner && note.sourceId === missing.sourceId && note.impact.trim())) {
      throw new Error("teacher_review_missing");
    }
  }
  return data;
}

export function lectureForm3Ids(input: {
  informationCards: readonly { id: string }[];
  assessmentCards: readonly { id: string }[];
  archivedInformationCards?: readonly { id: string }[];
  archivedAssessmentCards?: readonly { id: string }[];
}): Set<string> {
  return new Set([
    ...input.informationCards,
    ...input.assessmentCards,
    ...(input.archivedInformationCards ?? []),
    ...(input.archivedAssessmentCards ?? []),
  ].map((card) => card.id));
}
