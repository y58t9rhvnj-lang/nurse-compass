/**
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/ai/relatedDiagramAiJudgment.test.ts
 * Expectations live in relatedDiagramAiJudgmentCases.ts and are not rewritten here.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  RELATED_DIAGRAM_AI_EVALUATION_PROMPT,
  decideRelatedDiagramAiJudgment,
  relatedDiagramAiJudgmentViolatesForbiddenMetrics,
} from "./relatedDiagramAiJudgment";
import { RELATED_DIAGRAM_AI_JUDGMENT_CASES } from "./relatedDiagramAiJudgmentCases";
import {
  relatedDiagramAiEvaluationInstructions,
  relatedDiagramAiRubricBlock,
} from "./relatedDiagramAiInstructions";

const engineSource = readFileSync(new URL("./relatedDiagramAiJudgment.ts", import.meta.url), "utf8");
const decisionSource = engineSource.split("export const RELATED_DIAGRAM_AI_EVALUATION_PROMPT")[0] ?? "";

test("each fictional case matches the judgment written before the engine ran", () => {
  assert.equal(relatedDiagramAiJudgmentViolatesForbiddenMetrics(decisionSource), false);
  for (const item of RELATED_DIAGRAM_AI_JUDGMENT_CASES) {
    const judgment = decideRelatedDiagramAiJudgment(item);
    const findings = Object.fromEntries(
      judgment.dimensionFindings.map((finding) => [finding.key, finding.status]),
    );
    assert.equal(judgment.level, item.expected.level, item.id);
    assert.equal(judgment.reviewStatus, item.expected.reviewStatus, item.id);
    assert.equal(findings.form3_visualization, item.expected.form3, item.id);
    assert.equal(findings.cross_pattern_integration, item.expected.crossPattern, item.id);
    assert.equal(findings.understanding_update, item.expected.understandingUpdate, item.id);
    assert.equal(findings.nursing_focus, item.expected.nursingFocus, item.id);
    assert.equal(judgment.autoApplyForbidden, true, item.id);
    assert.equal(judgment.evaluator, "rule_judgment", item.id);
    assert.equal(
      judgment.connections.every((connection) => connection.markedIncorrect === false),
      true,
      item.id,
    );
  }
});

test("card count does not raise or lower the level", () => {
  const within = RELATED_DIAGRAM_AI_JUDGMENT_CASES.find(
    (item) => item.id === "level-2-within-pattern",
  );
  const many = RELATED_DIAGRAM_AI_JUDGMENT_CASES.find(
    (item) => item.id === "many-cards-not-integrated",
  );
  const few = RELATED_DIAGRAM_AI_JUDGMENT_CASES.find(
    (item) => item.id === "few-cards-integrated",
  );
  const patho = RELATED_DIAGRAM_AI_JUDGMENT_CASES.find(
    (item) => item.id === "patho-rich-patient-poor",
  );
  const level1 = RELATED_DIAGRAM_AI_JUDGMENT_CASES.find(
    (item) => item.id === "level-1-no-structure",
  );
  if (!within || !many || !few || !patho || !level1) throw new Error("missing case");
  assert.equal(decideRelatedDiagramAiJudgment(many).level, decideRelatedDiagramAiJudgment(within).level);
  assert.equal(decideRelatedDiagramAiJudgment(many).level, 2);
  assert.ok(many.cards.length > within.cards.length);
  assert.equal(decideRelatedDiagramAiJudgment(few).level, 4);
  assert.ok(few.cards.length < many.cards.length);
  assert.equal(decideRelatedDiagramAiJudgment(patho).level, decideRelatedDiagramAiJudgment(level1).level);
  assert.equal(decideRelatedDiagramAiJudgment(patho).level, 1);
});

test("a peripheral untraceable link is not an error and does not force review", () => {
  const item = RELATED_DIAGRAM_AI_JUDGMENT_CASES.find(
    (entry) => entry.id === "untraceable-peripheral",
  );
  if (!item) throw new Error("missing case");
  const judgment = decideRelatedDiagramAiJudgment(item);
  const side = judgment.connections.find((connection) => connection.connectionId === "ln-side");
  assert.equal(side?.classification, "untraceable");
  assert.equal(side?.reachesPriorityOrProblem, false);
  assert.equal(side?.markedIncorrect, false);
  assert.equal(judgment.reviewStatus, "AUTO_CLEAR");
  assert.equal(judgment.level, 3);
});

test("level 5 does not require a dedicated new-insight card", () => {
  const item = RELATED_DIAGRAM_AI_JUDGMENT_CASES.find(
    (entry) => entry.id === "level-5-update-without-new-card",
  );
  if (!item) throw new Error("missing case");
  assert.equal(
    item.cards.some((card) => card.id.includes("new-insight") || card.role === "knowledge"),
    false,
  );
  assert.equal(
    item.cards.some((card) => card.updatesUnderstanding),
    true,
  );
  const judgment = decideRelatedDiagramAiJudgment(item);
  assert.equal(judgment.level, 5);
  const update = judgment.dimensionFindings.find(
    (finding) => finding.key === "understanding_update",
  );
  assert.deepEqual(update?.evidence.cardIds, ["u-revised"]);
});

test("broken snapshot has no level and requires teacher review", () => {
  const item = RELATED_DIAGRAM_AI_JUDGMENT_CASES.find((entry) => entry.id === "data-broken");
  if (!item) throw new Error("missing case");
  const judgment = decideRelatedDiagramAiJudgment(item);
  assert.equal(judgment.level, null);
  assert.equal(judgment.reviewStatus, "REQUIRED");
  assert.equal(judgment.confidence, "LOW");
});

test("the prompt forbids per-axis 1-5 scores and arithmetic levels", () => {
  assert.match(RELATED_DIAGRAM_AI_EVALUATION_PROMPT, /1〜5点で採点すること/);
  assert.match(RELATED_DIAGRAM_AI_EVALUATION_PROMPT, /禁止/);
  assert.match(RELATED_DIAGRAM_AI_EVALUATION_PROMPT, /合計点や平均から Level を出さない/);
  assert.match(RELATED_DIAGRAM_AI_EVALUATION_PROMPT, /auto_apply_forbidden/);
  assert.equal(RELATED_DIAGRAM_AI_EVALUATION_PROMPT.includes("1〜5で独立に付ける"), false);
  const instructions = relatedDiagramAiEvaluationInstructions({
    form3Missing: false,
    goldAvailable: false,
  });
  const scoring = (instructions.scoring as string[]).join("\n");
  assert.match(scoring, /1〜5点で採点しない/);
  assert.equal(scoring.includes("1〜5で独立に付ける"), false);
  assert.equal(instructions.prompt, RELATED_DIAGRAM_AI_EVALUATION_PROMPT);
  const block = relatedDiagramAiRubricBlock();
  assert.equal(block.ai_must_not_assign_diagnostic_scores, true);
  assert.match(String(block.overall_level_gate), /RD-3/);
  assert.match(String(block.overall_level_gate), /AIの段階判定はこの点数ゲートを使わない/);
});

function test(name: string, fn: () => void) {
  fn();
  console.log(`ok - ${name}`);
}
