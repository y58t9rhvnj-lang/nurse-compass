/**
 * Portrait / stacked editor toolbar fit.
 * Run: npx tsx lib/v2/relatedDiagram/editorToolbarPortrait.test.ts
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  IPAD_LANDSCAPE_WIDTHS,
  IPAD_PORTRAIT_WIDTHS,
  estimatedToolbarRequiredWidth,
  toolbarChromeMetrics,
  toolbarOverflows,
  toolbarRowFits,
  toolbarStacks,
} from "./editorToolbarLayout";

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

const toolbar = readFileSync(
  new URL(
    "../../../components/v2/relatedDiagram/RelatedDiagramEditorToolbar.tsx",
    import.meta.url,
  ),
  "utf8",
);

test("iPad landscape stays one row", () => {
  for (const width of IPAD_LANDSCAPE_WIDTHS) {
    assert.equal(toolbarRowFits(width), true, `width ${width}`);
    assert.equal(toolbarStacks(width), false, `stack ${width}`);
    assert.equal(
      toolbarOverflows({
        clientWidth: width,
        scrollWidth: estimatedToolbarRequiredWidth(width),
      }),
      false,
      `scroll ${width}`,
    );
  }
  assert.equal(toolbarChromeMetrics(1180).showDev, false);
  assert.equal(toolbarChromeMetrics(1180).compact, true);
  assert.equal(toolbarChromeMetrics(1280).showDev, true);
});

test("iPad portrait and split widths stack without hiding ＋カード or 保存", () => {
  for (const width of [...IPAD_PORTRAIT_WIDTHS, 600, 899]) {
    assert.equal(toolbarStacks(width), true, `stack ${width}`);
    assert.equal(toolbarRowFits(width), true, `width ${width}`);
  }
  assert.equal(toolbarStacks(900), false);
  assert.equal(toolbarRowFits(900), true);
  assert.ok(toolbar.includes("max-[899px]:contents"));
  assert.ok(toolbar.includes("max-[899px]:order-2"));
  assert.ok(toolbar.includes("data-rd-save-group"));
  const addAt = toolbar.indexOf("data-rd-add-card");
  const addClass = toolbar.slice(
    toolbar.indexOf("className=", addAt),
    toolbar.indexOf(">", toolbar.indexOf("className=", addAt)),
  );
  assert.ok(addClass.includes("inline-flex"));
  assert.equal(addClass.includes("hidden"), false);
});

console.log(`\n${passed} passed`);
