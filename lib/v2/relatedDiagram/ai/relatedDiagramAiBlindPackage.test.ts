/**
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/ai/relatedDiagramAiBlindPackage.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { RELATED_DIAGRAM_AI_JUDGMENT_CASES } from "./relatedDiagramAiJudgmentCases";
import {
  blindPackageContainsAnswerKey,
  relatedDiagramAiFixtureFiles,
  relatedDiagramAiFixturePackage,
} from "./relatedDiagramAiBlindPackage";
import { relatedDiagramAiCaseMaterials } from "./relatedDiagramAiCaseMaterials";

function test(name: string, fn: () => void) {
  fn();
  console.log(`ok - ${name}`);
}

test("twelve fixture packages omit answer keys and teacher scores", () => {
  const files = relatedDiagramAiFixtureFiles();
  assert.equal(files.length, 12);
  const publicIds = new Set<string>();
  files.forEach((file, index) => {
    const parsed = JSON.parse(file.body) as {
      metadata: { evaluation_request_id: string; case_id?: string };
      case_context: { case_id: string };
      student_submission: { graph: { cards: unknown[] } };
      evaluation_instructions: { prompt: string };
      gold_standard: { available: boolean };
    };
    assert.equal(blindPackageContainsAnswerKey(parsed), null, file.fileName);
    assert.equal(parsed.gold_standard.available, false);
    assert.equal(parsed.case_context.case_id, `fixture-${String(index + 1).padStart(2, "0")}`);
    assert.equal(file.body.includes(RELATED_DIAGRAM_AI_JUDGMENT_CASES[index].id), false);
    assert.match(parsed.evaluation_instructions.prompt, /1〜5点で採点すること/);
    publicIds.add(parsed.case_context.case_id);
    const item = RELATED_DIAGRAM_AI_JUDGMENT_CASES[index];
    if (item.dataIntact) {
      assert.ok(parsed.student_submission.graph.cards.length > 0, file.fileName);
    }
  });
  assert.equal(publicIds.size, 12);
});

test("fixture graph ids match the judgment case ids", () => {
  const item = RELATED_DIAGRAM_AI_JUDGMENT_CASES.find((entry) => entry.id === "level-4-nursing-focus");
  if (!item) throw new Error("missing");
  const materials = relatedDiagramAiCaseMaterials(item.id);
  const ids = new Set(materials.diagramSnapshot.graph.cards.map((card) => card.id));
  for (const card of item.cards) assert.equal(ids.has(card.id), true, card.id);
  const built = relatedDiagramAiFixturePackage(item.id);
  assert.equal(built.ok, true);
});

test("result schema asks for qualitative dimensions", () => {
  const schema = readFileSync(
    new URL(
      "../../../../docs/version2/ai/schemas/related-diagram-ai-judgment-result.schema.json",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(schema, /dimension_findings/);
  assert.match(schema, /form3_visualization/);
  assert.equal(schema.includes("item_evaluations"), false);
});
