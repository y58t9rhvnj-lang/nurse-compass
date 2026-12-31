/**
 * Canonical citation catalog checks for combined final evaluation.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCombinedCitationCatalog.test.ts
 */
import assert from "node:assert/strict";
import {
  anonymousEvalId,
  buildFinalCombinedAiDocument,
  validateFinalCombinedAiResults,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import { exampleFinalCombinedAiImport } from "@/lib/v2/assessment/finalCombinedEvaluationExamples";
import {
  buildCombinedCitationCatalog,
  catalogCitationIssue,
} from "@/lib/v2/assessment/finalCombinedCitationCatalog";

const studentA = anonymousEvalId("secret", "catalog-a");
const material = {
  form2: {
    basicInformation: { chiefComplaint: "夜に声がして眠れない", diagnosis: "架空の診断" },
    history: { currentLife: "夜間に目が覚める" },
  },
  form3: {
    informationCards: [{ id: "info-sleep", content: "夜に声がして眠れない", patternKeys: ["sleep_rest"], status: "active" }],
    assessmentCards: [{
      id: "assess-sleep",
      interpretation: "幻聴が睡眠へ影響している可能性がある",
      evidenceInformationIds: ["info-sleep"],
      patternKey: "sleep_rest",
      status: "draft",
    }],
  },
  relatedDiagram: {
    graph: {
      cards: [{ id: "card-sleep", text: "眠れない" }],
      connections: [{ id: "line-sleep", sourceCardId: "card-sleep", targetCardId: "card-sleep" }],
    },
  },
  fieldReflections: {
    availability: "present" as const,
    status: "saved" as const,
    body: [{ id: "refl-a-1", form2_field_key: "basicInformation.chiefComplaint", reflection_text: "幻聴が睡眠へ影響している可能性がある" }],
    reason: null,
  },
  patientUnderstanding: { overviewText: "夜の体験で休みにくい人" },
};

const catalog = buildCombinedCitationCatalog(material);
assert.equal(catalog.some((row) => row.fieldPath === "form2.basicInformation.chiefComplaint"), true);
assert.equal(catalog.some((row) => row.fieldPath === "fieldReflections.basicInformation.chiefComplaint" && row.anonymousObjectId === "reflection:refl-a-1"), true);
assert.equal(catalog.some((row) => row.fieldPath === "form3.informationCards.info-sleep" && row.anonymousObjectId === "info-sleep"), true);
assert.equal(catalog.some((row) => row.fieldPath === "form3.assessmentCards.assess-sleep"), true);
assert.equal(catalog.some((row) => row.fieldPath === "relatedDiagram.cards.card-sleep"), true);
assert.equal(catalog.some((row) => row.fieldPath === "relatedDiagram.connections.line-sleep"), true);
assert.equal(catalog.some((row) => row.fieldPath === "patientUnderstanding.overviewText"), true);

assert.equal(catalogCitationIssue(catalog, {
  fieldPath: "fieldReflections.basicInformation.chiefComplaint",
  anonymousObjectId: "reflection:refl-a-1",
}), null);
assert.equal(catalogCitationIssue(catalog, {
  fieldPath: "fieldReflections.history.missing",
})?.code, "foreign_ref");
assert.equal(catalogCitationIssue(catalog, {
  fieldPath: "fieldReflections.basicInformation.chiefComplaint",
  anonymousObjectId: "reflection:other-student",
})?.code, "foreign_ref");

const document = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentA,
  source: "submitted",
  ...material,
  informationCards: [],
  evidenceLinks: [],
  redact: [],
}]);
assert.equal(document.students[0].citationCatalog.some((row) => row.fieldPath === "fieldReflections.basicInformation.chiefComplaint"), true);

const envelope = exampleFinalCombinedAiImport({
  complete: studentA,
  form2Only: anonymousEvalId("secret", "catalog-b"),
  teacherReview: anonymousEvalId("secret", "catalog-c"),
});
const canonical = {
  ...envelope.results[0],
  anonymousEvalId: studentA,
  relatedDiagram: {
    ...(envelope.results[0].relatedDiagram as Record<string, unknown>),
    dimensionFindings: ((envelope.results[0].relatedDiagram as { dimensionFindings: Array<Record<string, unknown>> }).dimensionFindings).map((row) => ({
      ...row,
      cardIds: ["card-sleep"],
      connectionIds: ["line-sleep"],
      form3Refs: ["info-sleep"],
    })),
  },
  form2: {
    status: "saved",
    items: (envelope.results[0].form2 as { items: Array<Record<string, unknown>> }).items.map((item, index) => index === 0
      ? {
        ...item,
        citations: [{
          fieldPath: "fieldReflections.basicInformation.chiefComplaint",
          anonymousObjectId: "reflection:refl-a-1",
          excerpt: "幻聴が睡眠へ影響している可能性がある",
        }],
      }
      : item),
  },
};
const ok = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [studentA],
  materialsByAnonymousId: { [studentA]: material },
  results: [canonical],
});
assert.equal(ok.ok, true);

const fieldKeyAsId = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [studentA],
  materialsByAnonymousId: { [studentA]: material },
  results: [{
    ...canonical,
    form2: {
      status: "saved",
      items: (canonical.form2.items as Array<Record<string, unknown>>).map((item, index) => index === 0
        ? { ...item, citations: [{ fieldPath: "fieldReflections.basicInformation.chiefComplaint", anonymousObjectId: "basicInformation.chiefComplaint", excerpt: "幻聴が睡眠へ影響している可能性がある" }] }
        : item),
    },
  }],
});
assert.equal(fieldKeyAsId.ok, false);

const invented = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [studentA],
  materialsByAnonymousId: { [studentA]: material },
  results: [{
    ...canonical,
    form2: {
      status: "saved",
      items: (canonical.form2.items as Array<Record<string, unknown>>).map((item, index) => index === 0
        ? { ...item, citations: [{ fieldPath: "fieldReflections.history.missing", excerpt: "幻聴が睡眠へ影響している可能性がある" }] }
        : item),
    },
  }],
});
assert.equal(invented.ok, false);

const missingExcerpt = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [studentA],
  materialsByAnonymousId: { [studentA]: material },
  results: [{
    ...canonical,
    form2: {
      status: "saved",
      items: (canonical.form2.items as Array<Record<string, unknown>>).map((item, index) => index === 0
        ? { ...item, citations: [{ fieldPath: "form2.basicInformation.chiefComplaint", excerpt: "存在しない引用文です" }] }
        : item),
    },
  }],
});
assert.equal(missingExcerpt.ok, false);

console.log("citation catalog: ok");
