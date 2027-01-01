/**
 * Final category review helpers.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCategoryReview.test.ts
 */
import assert from "node:assert/strict";
import {
  canCompleteFormCategory,
  canCompleteRelatedDiagramCategory,
  categoryProgressStatus,
  emptyFormCategoryDraft,
  studentVisibleFormCategory,
  studentVisibleRelatedDiagramCategory,
  teacherModifiedFormKeys,
  teacherModifiedRelatedLevel,
} from "./finalCategoryReview";

assert.equal(
  categoryProgressStatus({ unevaluable: false, review: null }),
  "unconfirmed",
);
assert.equal(
  categoryProgressStatus({ unevaluable: true, review: null }),
  "unevaluable",
);
assert.equal(
  categoryProgressStatus({
    unevaluable: true,
    review: { status: "draft", returnedAt: null, returnRevokedAt: null },
  }),
  "draft",
);
assert.equal(
  categoryProgressStatus({
    unevaluable: false,
    review: { status: "completed", returnedAt: "2026-12-20T00:00:00Z", returnRevokedAt: null },
  }),
  "returned",
);

const draft = emptyFormCategoryDraft();
draft.rubricScores.information_gathering = 4;
draft.itemRationales.information_gathering = "教員修正";
draft.studentItemRationales.information_gathering = "学生向け理由";
draft.adoptedSnapshot = {
  rubricScores: { ...draft.rubricScores, information_gathering: 3 },
  itemRationales: { ...draft.itemRationales, information_gathering: "AI理由" },
  studentItemRationales: { information_gathering: "学生向け理由" },
};
assert.deepEqual(teacherModifiedFormKeys({ draft }), ["information_gathering"]);
assert.equal(teacherModifiedRelatedLevel({ overallLevel: 4, adoptedLevel: 3 }), true);

const visible = studentVisibleFormCategory({
  category: "summative",
  rubricScores: { information_gathering: 3 },
  studentItemRationales: { information_gathering: "学生向け理由" },
  itemRationales: { information_gathering: "教員用AI原文" },
  overallComment: "総括",
  strengthsComment: "",
  nextStepsComment: "",
  missingInformationComment: "",
  privateNote: "内部メモ",
});
assert.equal("privateNote" in visible, false);
assert.equal("itemRationales" in visible, false);
assert.equal(visible.studentItemRationales.information_gathering, "学生向け理由");
assert.equal(visible.overallComment, "総括");

const rd = studentVisibleRelatedDiagramCategory({
  scores: { rd1_form3_continuity: 3, overall_level: 3 },
  studentItemRationales: { rd1_form3_continuity: "様式3の考えと図がつながっています。" },
  overallComment: "図",
  strengthsComment: "",
  nextStepsComment: "",
  missingInformationComment: "",
  privateNote: "内部",
});
assert.equal("privateNote" in rd, false);
assert.equal("itemRationales" in rd, false);
assert.equal(rd.scores.overall_level, 3);
assert.equal(rd.studentItemRationales.rd1_form3_continuity, "様式3の考えと図がつながっています。");
assert.equal(visible.strengthsComment, "");
assert.equal(visible.nextStepsComment, "");
assert.equal(visible.missingInformationComment, "");
assert.equal(
  canCompleteFormCategory({
    overallComment: "",
    rubricScores: { information_gathering: 3 },
  }),
  true,
);
assert.equal(
  canCompleteRelatedDiagramCategory({
    rd1_form3_continuity: 3,
    rd2_relation_validity: 3,
    rd3_cross_pattern_integration: 3,
    rd4_nursing_problem_focus: 3,
    overall_level: 3,
  }).ok,
  true,
);

console.log("final category review helpers: ok");
