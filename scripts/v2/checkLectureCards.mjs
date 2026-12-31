/**
 * Run: node --test scripts/v2/checkLectureCards.mjs
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { createJiti } from "jiti";

const root = pathToFileURL(`${process.cwd()}/`).href;
const jiti = createJiti(import.meta.url, { alias: { "@": root } });

const lecture = await jiti.import(new URL("../../lib/v2/assessment/form3LectureEvidence.ts", import.meta.url).href);
const review = await jiti.import(new URL("../../lib/v2/assessment/lectureReviewChecks.ts", import.meta.url).href);
const materials = await jiti.import(new URL("../../lib/v2/assessment/form3EvaluationMaterials.ts", import.meta.url).href);

const lectureInput = {
  mode: "lecture",
  informationCards: [{ id: "info-1", content: "眠れない", patternKeys: ["sleep_rest"], soType: "S", status: "active" }],
  assessmentCards: [{
    id: "assess-1",
    patternKey: "sleep_rest",
    interpretation: "休息が足りない",
    evidenceInformationIds: ["info-1"],
    status: "draft",
  }],
  diagramInformationRefs: [{ cardId: "rd-1", sourceId: "info-1" }],
};

test("lectureEvidence keeps unique print-visible ids and records missing refs", () => {
  const data = lecture.lectureEvidence(lectureInput);
  assert.equal(data.sourceRevision, "lecture-cards.1");
  assert.deepEqual([...lecture.lectureForm3Ids(data)].sort(), ["assess-1", "info-1"]);
  const missing = lecture.lectureEvidence({
    ...lectureInput,
    assessmentCards: [{ ...lectureInput.assessmentCards[0], evidenceInformationIds: ["gone"] }],
  });
  assert.equal(missing.missing[0].sourceId, "gone");
  assert.deepEqual(missing.assessmentCards[0].evidenceInformationIds, []);
});

test("checkLectureReferences rejects foreign ids and missing teacher notes", () => {
  assert.throws(
    () => lecture.checkLectureReferences(lectureInput, ["other-student"], []),
    /evidence_not_in_snapshot/,
  );
  const missingInput = {
    ...lectureInput,
    diagramInformationRefs: [{ cardId: "rd-1", sourceId: "gone" }],
  };
  assert.throws(
    () => lecture.checkLectureReferences(missingInput, ["info-1"], []),
    /teacher_review_missing/,
  );
  lecture.checkLectureReferences(missingInput, ["info-1"], [{
    owner: "rd-1",
    sourceId: "gone",
    impact: "図の出典が提出カードに無い",
  }]);
});

test("provenance uses saved shape, not emptiness or schemaVersion", () => {
  assert.equal(materials.resolveForm3SubmissionProvenance({
    schemaVersion: 2,
    informationCards: [],
    assessmentCards: [],
  }), "lecture_cards");
  assert.equal(materials.resolveForm3SubmissionProvenance({
    patterns: { sleep_rest: { interpretation: "旧形式" } },
  }), "legacy_final");
  assert.equal(materials.resolveForm3SubmissionProvenance({ schemaVersion: 2 }), "unknown");
});

test("diagram assessment refs and archived snapshot refs resolve without becoming primary", () => {
  const withAssessment = lecture.lectureEvidence({
    ...lectureInput,
    diagramInformationRefs: [{ cardId: "rd-1", sourceId: "assess-1", sourceType: "form3_assessment" }],
  });
  assert.equal(withAssessment.missing.length, 0);
  assert.equal(withAssessment.diagramInformationRefs[0].sourceId, "assess-1");

  const withArchived = lecture.lectureEvidence({
    ...lectureInput,
    archivedInformationCards: [{
      id: "info-old",
      content: "以前の記述",
      patternKeys: ["sleep_rest"],
      soType: "S",
      status: "archived",
    }],
    assessmentCards: [{ ...lectureInput.assessmentCards[0], evidenceInformationIds: ["info-old"] }],
    diagramInformationRefs: [{ cardId: "rd-1", sourceId: "info-old", sourceType: "form3_information_card" }],
  });
  assert.equal(withArchived.informationCards.length, 1);
  assert.equal(withArchived.archivedInformationCards[0].id, "info-old");
  assert.equal(withArchived.missing.length, 0);
  assert.equal(withArchived.archivedReferences.length, 2);
  assert.deepEqual([...lecture.lectureForm3Ids(withArchived)].sort(), ["assess-1", "info-1", "info-old"]);
});

test("RD-4, Level 5, and score 1 stay teacher-facing checks", () => {
  assert.deepEqual(review.lectureReviewChecks({
    problem: "absent",
    focus: "weak",
    level: 3,
    update: "not_observed",
    review: "REVIEW",
  }, [], new Set()), ["RD4_APPLICABILITY"]);
  assert.deepEqual(review.lectureReviewChecks({
    problem: "present",
    focus: "established",
    level: 5,
    update: "partial",
    review: "REVIEW",
  }, [], new Set(["info-1"])), ["CHECK_LEVEL5_UPDATE"]);
  assert.deepEqual(review.lectureReviewChecks(null, [{
    section: "form3",
    key: "interpretation_analysis",
    score: 1,
    basis: "unchecked",
    reason: "確認できない",
    evidence: ["info-1"],
  }], new Set(["info-1"])), ["CHECK_LOW_SCORE/form3.interpretation_analysis"]);
  assert.deepEqual(review.lectureReviewChecks(null, [{
    section: "form3",
    key: "interpretation_analysis",
    score: null,
    basis: "insufficient",
    reason: "資料から確認できない",
    evidence: [],
  }], new Set()), []);
});
