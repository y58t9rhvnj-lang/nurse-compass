/**
 * Writes fictional input and result examples. No real student data.
 * Run: node scripts/v2/runWithAlias.mjs scripts/v2/writeFinalCombinedExamples.ts
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { anonymousEvalId, buildFinalCombinedAiDocument } from "@/lib/v2/assessment/finalCombinedEvaluation";
import { exampleFinalCombinedAiImport, exampleFinalCombinedMaterials } from "@/lib/v2/assessment/finalCombinedEvaluationExamples";

const dir = "/Users/taishifukushima/Desktop/最終評価67名_架空3名";
mkdirSync(dir, { recursive: true });
const ids = {
  complete: anonymousEvalId("example", "complete"),
  form2Only: anonymousEvalId("example", "form2-only"),
  teacherReview: anonymousEvalId("example", "teacher-review"),
};
const materials = exampleFinalCombinedMaterials().map((material, index) => ({
  ...material,
  anonymousEvalId: [ids.complete, ids.form2Only, ids.teacherReview][index],
}));
writeFileSync(`${dir}/入力例.json`, JSON.stringify(buildFinalCombinedAiDocument(materials), null, 2));
writeFileSync(`${dir}/評価結果例.json`, JSON.stringify(exampleFinalCombinedAiImport(ids), null, 2));
console.log("examples written");
