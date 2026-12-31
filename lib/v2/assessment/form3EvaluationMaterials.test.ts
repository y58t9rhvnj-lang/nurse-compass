/**
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/form3EvaluationMaterials.test.ts
 */
import assert from "node:assert/strict";
import {
  form3HasEvaluableStudentWriting,
  projectForm3EvaluationMaterials,
  resolveForm3SubmissionProvenance,
} from "@/lib/v2/assessment/form3EvaluationMaterials";

const cardsOnly = {
  informationCards: [
    { id: "info-1", content: "夜間に目が覚める", status: "active", patternKeys: ["sleep_rest", "activity_exercise"] },
    { id: "info-1", content: "重複は印刷対象の共有で1件", status: "active", patternKeys: ["sleep_rest"] },
  ],
  assessmentCards: [{
    id: "assess-1",
    interpretation: "夜間の覚醒が続いており、休息が足りない可能性がある。",
    evidenceInformationIds: ["info-1"],
    classification: null,
    needMoreInformation: "",
    status: "draft",
    patternKey: "sleep_rest",
  }],
  finalForm: {
    sleep_rest: { informationSO: "", interpretationAnalysisCareNeed: "" },
  },
};

assert.equal(resolveForm3SubmissionProvenance(cardsOnly), "lecture_cards");
const projected = projectForm3EvaluationMaterials(cardsOnly);
assert.equal(projected.policyVersion, "2026.6");
assert.equal(projected.sourceRevision, "lecture-cards.1");
assert.equal(projected.provenance, "lecture_cards");
assert.equal(projected.primarySource, "cards");
assert.equal(projected.hasCardWriting, true);
assert.equal(projected.hasLegacyFinalWriting, false);
assert.equal(projected.informationCards.length, 1);
assert.deepEqual((projected.informationCards[0] as { patternKeys: string[] }).patternKeys, ["sleep_rest", "activity_exercise"]);
assert.equal(projected.lectureEvidence?.informationCards.length, 1);
assert.equal(form3HasEvaluableStudentWriting(cardsOnly), true);

const emptyLecture = {
  informationCards: [],
  assessmentCards: [],
  finalForm: {
    sleep_rest: { informationSO: "", interpretationAnalysisCareNeed: "" },
  },
};
assert.equal(resolveForm3SubmissionProvenance(emptyLecture), "lecture_cards");
assert.equal(projectForm3EvaluationMaterials(emptyLecture).primarySource, "none");
assert.equal(form3HasEvaluableStudentWriting(emptyLecture), false);

const leftoverFinalOnLecture = {
  informationCards: [],
  assessmentCards: [],
  finalForm: {
    sleep_rest: { informationSO: "S: 眠れない", interpretationAnalysisCareNeed: "休息が必要" },
  },
};
assert.equal(projectForm3EvaluationMaterials(leftoverFinalOnLecture).provenance, "lecture_cards");
assert.equal(projectForm3EvaluationMaterials(leftoverFinalOnLecture).primarySource, "none");

const legacy = {
  patterns: {
    sleep_rest: { informationSO: "S: 眠れない", interpretation: "休息が必要" },
  },
};
assert.equal(resolveForm3SubmissionProvenance(legacy), "legacy_final");
assert.equal(projectForm3EvaluationMaterials(legacy).primarySource, "legacy_final");
assert.equal(form3HasEvaluableStudentWriting(legacy), true);

const unknown = { schemaVersion: 2, finalForm: { sleep_rest: { informationSO: "残っている" } } };
assert.equal(resolveForm3SubmissionProvenance(unknown), "unknown");
assert.equal(projectForm3EvaluationMaterials(unknown).needsTeacherReview, true);
assert.equal(projectForm3EvaluationMaterials(unknown).primarySource, "unknown");

const missingRef = projectForm3EvaluationMaterials({
  informationCards: [{ id: "info-1", content: "眠れない", status: "active", patternKeys: ["sleep_rest"] }],
  assessmentCards: [{
    id: "assess-1",
    interpretation: "休息が足りない",
    evidenceInformationIds: ["missing-info"],
    status: "draft",
    patternKey: "sleep_rest",
  }],
}, {
  graph: {
    cardSources: [{ cardId: "rd-1", sourceType: "form3_information_card", sourceId: "gone" }],
  },
});
assert.equal(missingRef.needsTeacherReview, true);
assert.equal(missingRef.lectureEvidence?.missing.length, 2);
assert.deepEqual(missingRef.lectureEvidence?.assessmentCards[0]?.evidenceInformationIds, []);

const assessmentDiagramRef = projectForm3EvaluationMaterials({
  informationCards: [{ id: "info-1", content: "眠れない", status: "active", patternKeys: ["sleep_rest"] }],
  assessmentCards: [{
    id: "assess-1",
    interpretation: "休息が足りない",
    evidenceInformationIds: ["info-1"],
    status: "draft",
    patternKey: "sleep_rest",
  }],
}, {
  graph: {
    cardSources: [{ cardId: "rd-1", sourceType: "form3_assessment", sourceId: "assess-1" }],
  },
});
assert.equal(assessmentDiagramRef.lectureEvidence?.missing.length, 0);
assert.equal(assessmentDiagramRef.lectureEvidence?.diagramInformationRefs[0]?.sourceType, "form3_assessment");
assert.equal(assessmentDiagramRef.needsTeacherReview, false);

const archivedRef = projectForm3EvaluationMaterials({
  informationCards: [
    { id: "info-1", content: "眠れない", status: "active", patternKeys: ["sleep_rest"] },
    { id: "info-old", content: "以前の記述", status: "archived", patternKeys: ["sleep_rest"] },
  ],
  assessmentCards: [{
    id: "assess-1",
    interpretation: "休息が足りない",
    evidenceInformationIds: ["info-old"],
    status: "draft",
    patternKey: "sleep_rest",
  }],
}, {
  graph: {
    cardSources: [{ cardId: "rd-1", sourceType: "form3_information_card", sourceId: "info-old" }],
  },
});
assert.equal(archivedRef.informationCards.length, 1);
assert.equal((archivedRef.informationCards[0] as { id: string }).id, "info-1");
assert.equal(archivedRef.lectureEvidence?.archivedInformationCards.length, 1);
assert.equal(archivedRef.lectureEvidence?.missing.length, 0);
assert.equal(archivedRef.lectureEvidence?.archivedReferences.length, 2);
assert.deepEqual(archivedRef.lectureEvidence?.assessmentCards[0]?.evidenceInformationIds, ["info-old"]);
assert.equal(archivedRef.needsTeacherReview, false);

const typeMismatch = projectForm3EvaluationMaterials({
  informationCards: [{ id: "info-1", content: "眠れない", status: "active", patternKeys: ["sleep_rest"] }],
  assessmentCards: [{
    id: "assess-1",
    interpretation: "休息が足りない",
    evidenceInformationIds: ["info-1"],
    status: "draft",
    patternKey: "sleep_rest",
  }],
}, {
  graph: {
    cardSources: [{ cardId: "rd-1", sourceType: "form3_assessment", sourceId: "info-1" }],
  },
});
assert.equal(typeMismatch.lectureEvidence?.missing.length, 1);
assert.equal(typeMismatch.lectureEvidence?.missing[0]?.expectedType, "assessment");

console.log("form3 evaluation materials: ok");
