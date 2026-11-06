/**
 * Pre-submit warnings (docs/24 §17.4). Warnings must not block submit.
 * Run: npx tsx lib/v2/relatedDiagram/relatedDiagramSubmitWarnings.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { A3_HEIGHT_PX, A3_WIDTH_PX } from "./a3Canvas";
import {
  collectRelatedDiagramSubmitWarnings,
  relatedDiagramSubmitWarningsBlockSubmit,
} from "./relatedDiagramSubmitWarnings";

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

function card(
  id: string,
  patch: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    id,
    cardType: "understanding",
    text: "不眠",
    layout: { x: 40, y: 40, width: 160, height: 72 },
    ...patch,
  };
}

test("clean graph has no warnings", () => {
  const warnings = collectRelatedDiagramSubmitWarnings({
    cards: [card("c1"), card("c2", { id: "c2", text: "不安" })],
    connections: [
      {
        sourceCardId: "c1",
        targetCardId: "c2",
        relationType: "current",
      },
    ],
  });
  assert.equal(warnings.length, 0);
  assert.equal(relatedDiagramSubmitWarningsBlockSubmit(warnings), false);
});

test("A3外カードを警告し、提出は止めない", () => {
  const warnings = collectRelatedDiagramSubmitWarnings({
    cards: [
      card("in"),
      card("out", {
        layout: { x: A3_WIDTH_PX + 8, y: A3_HEIGHT_PX + 8, width: 120, height: 60 },
      }),
    ],
  });
  assert.equal(warnings.some((w) => w.code === "card_outside_a3"), true);
  assert.equal(relatedDiagramSubmitWarningsBlockSubmit(warnings), false);
});

test("空本文と名称未入力の看護問題を警告する", () => {
  const warnings = collectRelatedDiagramSubmitWarnings({
    cards: [
      card("empty", { text: "  " }),
      card("np", { cardType: "nursing_problem", text: "" }),
    ],
  });
  assert.equal(warnings.some((w) => w.code === "empty_card_text"), true);
  assert.equal(warnings.some((w) => w.code === "untitled_nursing_problem"), true);
});

test("端点欠け・種類なしの線を未確定として警告する", () => {
  const warnings = collectRelatedDiagramSubmitWarnings({
    cards: [card("c1")],
    connections: [
      { sourceCardId: "c1", targetCardId: "missing", relationType: "current" },
      { sourceCardId: "c1", targetCardId: "c1", relationType: "" },
    ],
  });
  const incomplete = warnings.find((w) => w.code === "incomplete_connection");
  assert.ok(incomplete);
  assert.equal(incomplete?.count, 2);
});

test("カード数・線の少なさは警告しない", () => {
  const warnings = collectRelatedDiagramSubmitWarnings({
    cards: [card("only")],
    connections: [],
  });
  assert.equal(warnings.length, 0);
});

test("dialog keeps warnings as non-blocking copy", () => {
  const dialog = readFileSync(
    new URL(
      "../../../components/v2/relatedDiagram/RelatedDiagramSubmitDialog.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(dialog, /提出前の確認（提出はできます）/);
  assert.match(dialog, /提出前に考えること/);
  assert.match(dialog, /達成チェックではありません/);
  assert.equal(dialog.includes("warnings.length > 0"), true);
  assert.equal(dialog.includes("disabled={"), true);
  assert.match(
    dialog,
    /disabled=\{\s*submitting \|\| !preview.hasRelatedDiagram \|\| !preview.hasForm3/,
  );
  const action = readFileSync(
    new URL("../../../app/v2/actions/relatedDiagramSubmission.ts", import.meta.url),
    "utf8",
  );
  assert.match(action, /collectRelatedDiagramSubmitWarnings/);
  assert.equal(action.includes("relatedDiagramSubmitWarningsBlockSubmit"), false);
});

console.log(`\n${passed} passed`);
