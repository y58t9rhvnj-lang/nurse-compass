/**
 * Lecture-version Form3 evidence projection.
 * Callers choose lecture vs legacy from submission provenance.
 * Empty fields and schemaVersion alone are not used as the format decision.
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
};

export type Form3LectureEvidenceInput = {
  mode: "lecture";
  informationCards: readonly Form3LectureInfoCard[];
  assessmentCards: readonly Form3LectureAssessmentCard[];
  diagramInformationRefs: readonly Form3LectureDiagramRef[];
};

export type Form3LectureMissingRef = {
  owner: string;
  sourceId: string;
  from: "diagram" | "assessment";
};

function nonemptyId(id: string): boolean {
  return id.trim().length > 0;
}

export function lectureEvidence(input: Form3LectureEvidenceInput) {
  if (input.mode !== "lecture") throw new Error("unknown_source");
  const valid = new Set<string>();
  const missing: Form3LectureMissingRef[] = [];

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
  const source = new Set(valid);

  function resolve(owner: string, sourceId: string, from: Form3LectureMissingRef["from"]) {
    if (source.has(sourceId)) return true;
    missing.push({ owner, sourceId, from });
    return false;
  }

  const assessmentCards = input.assessmentCards.map((card) => {
    register(card.id);
    return {
      id: card.id,
      interpretation: card.interpretation,
      patternKey: card.patternKey,
      status: card.status,
      evidenceInformationIds: card.evidenceInformationIds.filter((sourceId) =>
        resolve(card.id, sourceId, "assessment"),
      ),
    };
  });

  const diagramInformationRefs = input.diagramInformationRefs.filter((ref) =>
    resolve(ref.cardId, ref.sourceId, "diagram"),
  );

  return {
    sourceRevision: FORM3_LECTURE_SOURCE_REVISION,
    informationCards,
    assessmentCards,
    diagramInformationRefs,
    missing,
  };
}

export function checkLectureReferences(
  input: Form3LectureEvidenceInput,
  refs: readonly string[],
  notes: readonly { owner: string; sourceId: string; impact: string }[],
) {
  const data = lectureEvidence(input);
  const ids = new Set([...data.informationCards, ...data.assessmentCards].map((card) => card.id));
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
}): Set<string> {
  return new Set([...input.informationCards, ...input.assessmentCards].map((card) => card.id));
}
