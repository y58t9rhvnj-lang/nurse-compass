/**
 * Combined AI student view mapping.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCombinedAiStudentView.test.ts
 */
import assert from "node:assert/strict";
import { exampleFinalCombinedAiImport } from "@/lib/v2/assessment/finalCombinedEvaluationExamples";
import { buildCombinedAiStudentView } from "@/lib/v2/assessment/finalCombinedAiStudentView";
import {
  buildUnsubmittedMaterialDisplay,
  unsubmittedUnevaluableReason,
} from "@/lib/v2/assessment/unsubmittedMaterialDisplay";

const imported = exampleFinalCombinedAiImport({
  complete: "eval_aaaaaaaa",
  form2Only: "eval_bbbbbbbb",
  teacherReview: "eval_cccccccc",
});

const complete = buildCombinedAiStudentView(imported.results[0]);
assert.equal(complete.form2.status, "saved");
assert.equal(complete.form2.items.length, 7);
assert.equal(complete.form2.items[0]?.label, "情報収集");
assert.equal(complete.form2.items[0]?.scoreLabel, "3");
assert.equal(complete.form2.items[0]?.citations[0]?.fieldPath, "form2.basicInformation.diagnosis");
assert.equal(complete.form3.items.length, 7);
assert.equal(complete.relatedDiagram.status, "saved");
assert.equal(complete.relatedDiagram.levelLabel, "3");
assert.equal(complete.relatedDiagram.findings.length, 4);
assert.equal(complete.relatedDiagram.findings[0]?.label, "様式3の図式化");
assert.equal(complete.summative.items.length, 7);
assert.match(complete.continuity, /つながっています/);
assert.ok(complete.feedbackDraft.every((line) => !/候補|教員|AI評価|Level/.test(line)));
assert.ok(complete.form3Correspondence.some((row) => row.form3Refs.includes("sleep_rest")));
assert.equal(complete.form2MissingInfo?.rubricKey, "awareness_of_gaps");

const form2Only = buildCombinedAiStudentView(imported.results[1]);
assert.equal(form2Only.form2.status, "saved");
assert.equal(form2Only.form3.status, "unevaluable");
assert.match(form2Only.form3.unevaluableReason ?? "", /様式3/);
assert.equal(form2Only.relatedDiagram.status, "unevaluable");
assert.match(form2Only.summaries.form3, /評価不能/);
assert.equal(form2Only.summative.items[0]?.scoreLabel, "2");
assert.equal(form2Only.summative.items[1]?.scoreLabel, "根拠不足");

const review = buildCombinedAiStudentView(imported.results[2]);
assert.equal(review.relatedDiagram.levelLabel, "根拠不足");
assert.equal(review.relatedDiagram.reviewStatus, "REQUIRED");
assert.equal(review.teacherCheckItems.length, 1);
assert.match(review.teacherCheckItems[0]?.reason ?? "", /看護問題/);

const unsubmitted = buildUnsubmittedMaterialDisplay({
  capturedAt: "2026-01-01T00:00:00.000Z",
  caseId: "A",
  artifactStatus: { form2: "saved", form3: "not_saved", relatedDiagram: "not_saved" },
  form2Snapshot: { basicInformation: { diagnosis: "保存済みの診断" } },
  form3Snapshot: null,
  informationCards: [],
  evidenceLinks: [],
  patientUnderstanding: null,
  diagramSnapshot: null,
  knowledgeSnapshot: null,
  captureHasReflectionColumn: false,
});
assert.equal(unsubmitted.captured, true);
assert.equal(unsubmitted.form2?.basicInformation.diagnosis, "保存済みの診断");
assert.equal(unsubmitted.form3, null);
assert.equal(
  unsubmittedUnevaluableReason(unsubmitted.artifactStatus, "form3", "様式3"),
  "様式3は保存されていないため、評価できません。",
);

console.log("final combined AI student view: ok");
