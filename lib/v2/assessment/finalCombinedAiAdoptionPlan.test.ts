/**
 * Combined AI adoption planning.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCombinedAiAdoptionPlan.test.ts
 */
import assert from "node:assert/strict";
import { exampleFinalCombinedAiImport } from "./finalCombinedEvaluationExamples";
import { emptyFormCategoryDraft } from "./finalCategoryReview";
import {
  applyFormAdoptionPlan,
  applyLevelAdoptionPlan,
  planFinalCombinedAiAdoption,
} from "./finalCombinedAiAdoptionPlan";
import { emptyRelatedDiagramRubricScores } from "@/lib/v2/relatedDiagram/relatedDiagramRubric";

const imported = exampleFinalCombinedAiImport({
  complete: "eval_aaaaaaaa",
  form2Only: "eval_bbbbbbbb",
  teacherReview: "eval_cccccccc",
});
const complete = imported.results[0];
const form2Only = imported.results[1];
const teacherReview = imported.results[2];

const emptyForms = {
  form2: emptyFormCategoryDraft(),
  form3: emptyFormCategoryDraft(),
  summative: emptyFormCategoryDraft(),
};
const emptyRelated = {
  scores: emptyRelatedDiagramRubricScores(),
  overallComment: "",
  strengthsComment: "",
  nextStepsComment: "",
  missingInformationComment: "",
  privateNote: "",
  status: "draft" as const,
  returnedAt: null,
  returnRevokedAt: null,
  adoptedLevel: null,
  itemRationales: {},
  studentItemRationales: {},
  adoptedRdSnapshot: null,
};

const categoryPlan = planFinalCombinedAiAdoption({
  result: complete,
  scope: "category",
  category: "form2",
  formDrafts: emptyForms,
  relatedDraft: emptyRelated,
});
assert.equal(categoryPlan.formChanges.filter((row) => !row.skippedReason).length, 7);
assert.equal(categoryPlan.formChanges[0]?.afterScore, 3);

const itemPlan = planFinalCombinedAiAdoption({
  result: complete,
  scope: "item",
  category: "form3",
  keys: ["information_gathering"],
  formDrafts: emptyForms,
  relatedDraft: emptyRelated,
});
assert.equal(itemPlan.formChanges.length, 1);
assert.equal(itemPlan.formChanges[0]?.key, "information_gathering");

const studentPlan = planFinalCombinedAiAdoption({
  result: complete,
  scope: "student",
  formDrafts: emptyForms,
  relatedDraft: emptyRelated,
});
assert.equal(studentPlan.formChanges.filter((row) => row.category === "form2" && !row.skippedReason).length, 7);
assert.equal(studentPlan.formChanges.filter((row) => row.category === "summative" && !row.skippedReason).length, 7);
assert.equal(studentPlan.levelChange?.afterScore, 3);
assert.equal(
  studentPlan.formChanges.some((row) => String(row.key).startsWith("rd")),
  false,
);

const teacherDraft = emptyFormCategoryDraft();
teacherDraft.rubricScores.information_gathering = 5;
teacherDraft.itemRationales.information_gathering = "教員が直した理由";
const protectedPlan = planFinalCombinedAiAdoption({
  result: complete,
  scope: "category",
  category: "form2",
  formDrafts: { ...emptyForms, form2: teacherDraft },
  relatedDraft: emptyRelated,
});
const protectedItem = protectedPlan.formChanges.find((row) => row.key === "information_gathering");
assert.equal(protectedItem?.skippedReason, "教員が入力・修正した項目は上書きしません");
assert.equal(protectedItem?.afterScore, 5);

const unevaluable = planFinalCombinedAiAdoption({
  result: form2Only,
  scope: "category",
  category: "form3",
  formDrafts: emptyForms,
  relatedDraft: emptyRelated,
});
assert.equal(unevaluable.formChanges.every((row) => row.afterScore == null), true);
assert.equal(unevaluable.formChanges[0]?.skippedReason?.includes("様式3"), true);

const nullScore = planFinalCombinedAiAdoption({
  result: form2Only,
  scope: "item",
  category: "summative",
  keys: ["relating_information"],
  formDrafts: emptyForms,
  relatedDraft: emptyRelated,
});
assert.equal(nullScore.formChanges[0]?.afterScore, null);
assert.equal(nullScore.formChanges[0]?.skippedReason, "点数が空のため採用しません");

const nullLevel = planFinalCombinedAiAdoption({
  result: teacherReview,
  scope: "category",
  category: "related_diagram",
  formDrafts: emptyForms,
  relatedDraft: emptyRelated,
});
assert.equal(nullLevel.levelChange?.afterScore, null);
assert.equal(nullLevel.levelChange?.skippedReason, "総合到達Levelが空のため採用しません");

const applied = applyFormAdoptionPlan(emptyFormCategoryDraft(), categoryPlan.formChanges, "form2");
assert.equal(applied.rubricScores.information_gathering, 3);
assert.equal(applied.adoptedSnapshot?.rubricScores.overall_integration, 3);
const leveled = applyLevelAdoptionPlan(emptyRelated, studentPlan.levelChange);
assert.equal(leveled.scores.overall_level, 3);
assert.equal(leveled.scores.rd1_form3_continuity, null);
assert.equal(studentPlan.rdChanges.every((row) => row.skippedReason === "RD追加評価がありません"), true);

const rdAi = {
  kind: "final_related_diagram_rd_items" as const,
  schemaVersion: 1 as const,
  anonymousEvalId: "eval_aaaaaaaa",
  status: "saved" as const,
  unevaluableReason: null,
  existingLevel: 3,
  teacherCheckItems: [],
  items: [
    { rubricKey: "rd1_form3_continuity" as const, score: 4, rationale: "様式3の解釈が図にある。", evidence: "カード", cardIds: [], connectionIds: [], form3Refs: [], teacherCheckItems: [], studentReason: "様式3の考えが図にあります。" },
    { rubricKey: "rd2_relation_validity" as const, score: 3, rationale: "線の意味が読める。", evidence: "線", cardIds: [], connectionIds: [], form3Refs: [], teacherCheckItems: [], studentReason: "線の意味は読めます。" },
    { rubricKey: "rd3_cross_pattern_integration" as const, score: 3, rationale: "一人の患者として結ばれている。", evidence: "統合", cardIds: [], connectionIds: [], form3Refs: [], teacherCheckItems: [], studentReason: "一人の人として結ばれています。" },
    { rubricKey: "rd4_nursing_problem_focus" as const, score: 3, rationale: "看護問題への道筋が読める。", evidence: "問題", cardIds: [], connectionIds: [], form3Refs: [], teacherCheckItems: [], studentReason: "看護問題への道筋が読めます。" },
  ],
};
const rdOnlyPlan = planFinalCombinedAiAdoption({
  result: complete,
  rdAi,
  scope: "category",
  category: "related_diagram",
  rdOnly: true,
  formDrafts: emptyForms,
  relatedDraft: emptyRelated,
});
assert.equal(rdOnlyPlan.rdChanges.filter((row) => !row.skippedReason).length, 4);
assert.equal(rdOnlyPlan.levelChange, null);
const relatedWholePlan = planFinalCombinedAiAdoption({
  result: complete,
  rdAi,
  scope: "category",
  category: "related_diagram",
  relatedWhole: true,
  formDrafts: emptyForms,
  relatedDraft: emptyRelated,
});
assert.equal(relatedWholePlan.rdChanges.filter((row) => !row.skippedReason).length, 4);
assert.equal(relatedWholePlan.levelChange?.afterScore, 3);
const levelOnlyPlan = planFinalCombinedAiAdoption({
  result: complete,
  rdAi,
  scope: "category",
  category: "related_diagram",
  formDrafts: emptyForms,
  relatedDraft: emptyRelated,
});
assert.equal(levelOnlyPlan.rdChanges.length, 0);
assert.equal(levelOnlyPlan.levelChange?.afterScore, 3);

console.log("final combined AI adoption plan: ok");
