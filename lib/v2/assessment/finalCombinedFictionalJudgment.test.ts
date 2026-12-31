/**
 * Fictional judgment-boundary checks against the improved prompt.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCombinedFictionalJudgment.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FINAL_COMBINED_AI_PROMPT, FINAL_COMBINED_AI_PROMPT_VERSION } from "@/lib/v2/assessment/finalCombinedAiPrompt";
import {
  readFinalCombinedAiImport,
  validateFinalCombinedAiResults,
} from "@/lib/v2/assessment/finalCombinedEvaluation";

const fixture = JSON.parse(readFileSync("docs/version2/ai/final-combined-fictional-judgment/判定境界_架空事例.json", "utf8")) as {
  promptVersion: string;
  cases: Array<{ id: string; mustNot?: string[]; expect?: string }>;
};

assert.equal(fixture.promptVersion, FINAL_COMBINED_AI_PROMPT_VERSION);
assert.equal(fixture.cases.length >= 12, true);
assert.equal(fixture.cases.some((item) => item.id === "form2-transcription-not-interpretation"), true);
assert.equal(fixture.cases.some((item) => item.id === "form2-null-when-thinking-unseen"), true);
assert.equal(fixture.cases.some((item) => item.id === "diagram-level-2"), true);
assert.equal(fixture.cases.some((item) => item.id === "diagram-level-3"), true);
assert.equal(fixture.cases.some((item) => item.id === "diagram-level-4"), true);
assert.equal(fixture.cases.some((item) => item.id === "diagram-level-5"), true);

assert.match(FINAL_COMBINED_AI_PROMPT, /「かもしれない」という表現だけでは加点しない/);
assert.match(FINAL_COMBINED_AI_PROMPT, /別可能性の単純な列挙だけで 3 点としない/);
assert.match(FINAL_COMBINED_AI_PROMPT, /事例情報の転記を、学生自身の解釈として扱わない/);
assert.match(FINAL_COMBINED_AI_PROMPT, /思考過程を確認できない場合は null/);
assert.match(FINAL_COMBINED_AI_PROMPT, /到達不足を確認できる場合のみ 1〜2 点/);
assert.match(FINAL_COMBINED_AI_PROMPT, /未解釈のパターンがあるだけで、一律に基本到達未満としない/);
assert.match(FINAL_COMBINED_AI_PROMPT, /Level 2 は、様式3の図式化とパターン内の構造が見え、患者全体としての統合が弱い段階です/);
assert.match(FINAL_COMBINED_AI_PROMPT, /Level 3 は、患者固有の情報がパターンを越えて意味のある関係として統合されていることです/);
assert.match(FINAL_COMBINED_AI_PROMPT, /Level 4 は、その統合から看護問題が導かれ、優先順位が患者理解と整合していることです/);
assert.match(FINAL_COMBINED_AI_PROMPT, /Level 5 は、関連図を使って患者理解そのものを更新できていることです/);

const pack = JSON.parse(readFileSync("docs/version2/ai/final-combined-fictional-5/評価用_匿名5件.json", "utf8")) as {
  promptVersion: string;
  students: Array<{
    anonymousEvalId: string;
    citationCatalog?: unknown[];
    form2?: { body?: unknown };
    form3?: { body?: unknown };
    relatedDiagram?: { body?: unknown };
    fieldReflections?: unknown;
    patientUnderstanding?: { body?: unknown };
    informationCards?: { body?: unknown };
  }>;
};
assert.equal(pack.promptVersion, "final-combined.2026.12.31.3");
assert.equal(pack.students.every((student) => Array.isArray(student.citationCatalog) && student.citationCatalog.length > 0), true);

const raw = JSON.parse(readFileSync("docs/version2/ai/final-combined-fictional-5/評価結果_匿名5件.json", "utf8"));
const imported = readFinalCombinedAiImport(raw);
assert.equal("exportId" in imported, true);
if (!("exportId" in imported)) throw new Error("envelope");
const checked = validateFinalCombinedAiResults({
  coverage: "complete",
  expectedIds: pack.students.map((student) => student.anonymousEvalId),
  materialsByAnonymousId: Object.fromEntries(pack.students.map((student) => [
    student.anonymousEvalId,
    {
      form2: student.form2?.body,
      form3: student.form3?.body,
      relatedDiagram: student.relatedDiagram?.body,
      fieldReflections: student.fieldReflections,
      patientUnderstanding: student.patientUnderstanding?.body,
      informationCards: student.informationCards?.body,
    },
  ])),
  results: imported.results,
});
assert.equal(checked.ok, true);

console.log("fictional judgment boundaries: ok");
