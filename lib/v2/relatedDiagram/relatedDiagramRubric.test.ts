/**
 * Related Diagram rubric contract.
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/relatedDiagramRubric.test.ts
 */

import assert from "node:assert/strict";
import {
  emptyRelatedDiagramRubricScores,
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS,
  RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS,
  parseRelatedDiagramRubricScores,
  relatedDiagramDiagnosticTotal,
  studentVisibleRelatedDiagramReview,
  validateRelatedDiagramReviewComplete,
  validateRelatedDiagramRubricInput,
} from "./relatedDiagramRubric";
import { ASSESSMENT_RUBRIC_KEYS } from "../assessment/assessmentRubric";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (e) {
    console.error(`FAIL - ${name}`);
    throw e;
  }
}

test("A. Form2/Form3 7 keys are not related-diagram keys", () => {
  const parsed = validateRelatedDiagramRubricInput({
    information_gathering: 3,
  });
  assert.equal(parsed.ok, false);
  for (const key of ASSESSMENT_RUBRIC_KEYS) {
    const again = validateRelatedDiagramRubricInput({ [key]: 3 });
    assert.equal(again.ok, false);
  }
});

test("B. draft may omit scores", () => {
  const parsed = validateRelatedDiagramRubricInput({});
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;
  const complete = validateRelatedDiagramReviewComplete(parsed.scores);
  assert.equal(complete.ok, false);
  if (complete.ok) return;
  assert.equal(complete.code, "incomplete");
});

test("C. complete requires all four + overall", () => {
  const scores = parseRelatedDiagramRubricScores({
    rd1_form3_continuity: 3,
    rd2_relation_validity: 3,
    rd3_cross_pattern_integration: 3,
    rd4_nursing_problem_focus: 3,
  });
  const missingOverall = validateRelatedDiagramReviewComplete(scores);
  assert.equal(missingOverall.ok, false);
});

test("D. Level 4 requires RD-3 and RD-4 both >= 3", () => {
  const blocked3 = validateRelatedDiagramReviewComplete({
    rd1_form3_continuity: 5,
    rd2_relation_validity: 5,
    rd3_cross_pattern_integration: 2,
    rd4_nursing_problem_focus: 5,
    overall_level: 4,
  });
  assert.equal(blocked3.ok, false);
  if (!blocked3.ok) assert.equal(blocked3.code, "level_gate");

  const blocked4 = validateRelatedDiagramReviewComplete({
    rd1_form3_continuity: 5,
    rd2_relation_validity: 5,
    rd3_cross_pattern_integration: 5,
    rd4_nursing_problem_focus: 2,
    overall_level: 4,
  });
  assert.equal(blocked4.ok, false);

  const allowed = validateRelatedDiagramReviewComplete({
    rd1_form3_continuity: 3,
    rd2_relation_validity: 3,
    rd3_cross_pattern_integration: 3,
    rd4_nursing_problem_focus: 3,
    overall_level: 4,
  });
  assert.equal(allowed.ok, true);
});

test("E. total is 4-20 and does not set overall", () => {
  const scores = parseRelatedDiagramRubricScores({
    rd1_form3_continuity: 1,
    rd2_relation_validity: 1,
    rd3_cross_pattern_integration: 1,
    rd4_nursing_problem_focus: 1,
    overall_level: 3,
  });
  assert.equal(relatedDiagramDiagnosticTotal(scores), 4);
  assert.equal(scores.overall_level, 3);
  const high = parseRelatedDiagramRubricScores({
    rd1_form3_continuity: 5,
    rd2_relation_validity: 5,
    rd3_cross_pattern_integration: 5,
    rd4_nursing_problem_focus: 5,
    overall_level: 2,
  });
  assert.equal(relatedDiagramDiagnosticTotal(high), 20);
  assert.equal(high.overall_level, 2);
});

test("F. student view strips private note and does not invent overall", () => {
  const visible = studentVisibleRelatedDiagramReview({
    scores: {
      rd1_form3_continuity: 4,
      rd2_relation_validity: 4,
      rd3_cross_pattern_integration: 4,
      rd4_nursing_problem_focus: 4,
      overall_level: 3,
    },
    overallComment: "公開",
    strengthsComment: "",
    nextStepsComment: "",
    missingInformationComment: "",
    privateNote: "内部メモは返さない",
  });
  assert.equal(visible.overallComment, "公開");
  assert.equal(visible.diagnosticTotal, 16);
  assert.equal(visible.overallLevel, 3);
  assert.equal(
    Object.prototype.hasOwnProperty.call(visible, "privateNote"),
    false,
  );
  assert.equal(visible.rubricScores.overall_level, undefined);
});

test("G. ambiguous Level 5 with only basic RD-3/RD-4 is allowed by the stated gate", () => {
  // 教育仕様の Level 5 は「患者理解の更新」を求めるが、
  // 採用ルールは「Level 4以上 ⇒ RD-3とRD-4がともに3以上」だけ。
  // それ以上は補わない。この組み合わせはサーバー上は通る。
  const allowed = validateRelatedDiagramReviewComplete({
    rd1_form3_continuity: 3,
    rd2_relation_validity: 3,
    rd3_cross_pattern_integration: 3,
    rd4_nursing_problem_focus: 3,
    overall_level: 5,
  });
  assert.equal(allowed.ok, true);
});

test("H. empty scores total is null", () => {
  assert.equal(
    relatedDiagramDiagnosticTotal(emptyRelatedDiagramRubricScores()),
    null,
  );
});

test("I. RD-1〜4 と総合の 1〜5 到達像が同じ定数にある", () => {
  for (const key of RELATED_DIAGRAM_DIAGNOSTIC_KEYS) {
    for (const n of [1, 2, 3, 4, 5] as const) {
      assert.match(RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS[key][n], /\S/);
    }
    assert.match(RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS[key][3], /基本到達/);
  }
  for (const n of [1, 2, 3, 4, 5] as const) {
    assert.match(RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS[n], /\S/);
  }
  assert.match(RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS[3], /基本到達/);
  assert.match(RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS[5], /更新/);
});

console.log(`\n${passed} passed`);
