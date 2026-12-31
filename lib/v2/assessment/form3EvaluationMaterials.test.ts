/**
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/form3EvaluationMaterials.test.ts
 */
import assert from "node:assert/strict";
import {
  form3HasEvaluableStudentWriting,
  projectForm3EvaluationMaterials,
} from "@/lib/v2/assessment/form3EvaluationMaterials";

const cardsOnly = {
  informationCards: [{ id: "info-1", content: "夜間に目が覚める", status: "active", patternKeys: ["sleep_rest"] }],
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

const projected = projectForm3EvaluationMaterials(cardsOnly);
assert.equal(projected.primarySource, "cards");
assert.equal(projected.hasCardWriting, true);
assert.equal(projected.hasLegacyFinalWriting, false);
assert.equal(form3HasEvaluableStudentWriting(cardsOnly), true);

const legacy = {
  informationCards: [],
  assessmentCards: [],
  finalForm: {
    sleep_rest: { informationSO: "S: 眠れない", interpretationAnalysisCareNeed: "休息が必要" },
  },
};
assert.equal(projectForm3EvaluationMaterials(legacy).primarySource, "legacy_final");
assert.equal(form3HasEvaluableStudentWriting(legacy), true);

const emptyFinalOnly = {
  informationCards: [],
  assessmentCards: [],
  finalForm: {
    sleep_rest: { informationSO: "", interpretationAnalysisCareNeed: "" },
  },
};
assert.equal(projectForm3EvaluationMaterials(emptyFinalOnly).primarySource, "none");
assert.equal(form3HasEvaluableStudentWriting(emptyFinalOnly), false);

console.log("form3 evaluation materials: ok");
