/**
 * Additional RD-1..4 AI result validation.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalRelatedDiagramRdAi.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  relatedDiagramLevelConsistencyNotes,
  validateFinalRdItemAiImportPack,
  validateFinalRelatedDiagramRdAiResult,
} from "./finalRelatedDiagramRdAi";
import { RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS } from "@/lib/v2/relatedDiagram/relatedDiagramRubric";

const pack = JSON.parse(
  readFileSync("docs/version2/ai/final-combined-fictional-5/関連図RD追加評価_匿名5件.json", "utf8"),
) as { results: Array<{ anonymousEvalId: string; existingLevel: number; items: Array<{ score: number }> }> };

assert.equal(RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS.rd1_form3_continuity[3].includes("基本到達"), true);

for (const row of pack.results) {
  const parsed = validateFinalRelatedDiagramRdAiResult({
    source: row,
    expectedAnonymousEvalId: row.anonymousEvalId,
    existingLevel: row.existingLevel,
    diagramSaved: true,
  });
  assert.equal(parsed.ok, true, parsed.errors.map((error) => error.message).join(" / "));
  assert.equal(parsed.normalized?.items.length, 4);
  assert.equal(parsed.normalized?.items.every((item) => item.score != null && item.rationale && item.evidence), true);
}

const imported = validateFinalRdItemAiImportPack({
  source: pack,
  targets: pack.results.map((row) => ({
    anonymousEvalId: row.anonymousEvalId,
    diagramSaved: true,
    existingLevel: row.existingLevel,
  })),
});
assert.equal(imported.ok, true, imported.errors.map((error) => error.message).join(" / "));
assert.equal(imported.normalized.length, 5);

const mismatch = validateFinalRdItemAiImportPack({
  source: pack,
  targets: pack.results.map((row, index) => ({
    anonymousEvalId: index === 0 ? "eval_other" : row.anonymousEvalId,
    diagramSaved: true,
    existingLevel: row.existingLevel,
  })),
});
assert.equal(mismatch.ok, false);

const unevaluable = validateFinalRelatedDiagramRdAiResult({
  source: {
    kind: "final_related_diagram_rd_items",
    schemaVersion: 1,
    anonymousEvalId: "eval_unsaved",
    status: "unevaluable",
    unevaluableReason: "関連図が保存されていません。",
    items: [],
  },
  expectedAnonymousEvalId: "eval_unsaved",
  diagramSaved: false,
});
assert.equal(unevaluable.ok, true);
assert.equal(unevaluable.normalized?.status, "unevaluable");

const mixed = validateFinalRelatedDiagramRdAiResult({
  source: {
    ...pack.results[0],
    dimensionFindings: [],
    level: 4,
  },
  diagramSaved: true,
  existingLevel: 4,
});
assert.equal(mixed.ok, false);

const notes = relatedDiagramLevelConsistencyNotes({
  existingLevel: 4,
  scores: { rd3_cross_pattern_integration: 3, rd4_nursing_problem_focus: 2 },
});
assert.equal(notes.some((note) => note.includes("自動修正しません")), true);

const e = pack.results.find((row) => row.anonymousEvalId === "eval_9fd9f9e410a1733f");
assert.ok(e);
const eParsed = validateFinalRelatedDiagramRdAiResult({
  source: e,
  existingLevel: 4,
  diagramSaved: true,
});
assert.equal(eParsed.normalized?.teacherCheckItems.some((note) => note.includes("自動修正しません")), true);

console.log("final related diagram RD AI validation: ok");
