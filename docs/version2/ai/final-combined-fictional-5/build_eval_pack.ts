/**
 * Build the anonymous fictional evaluation pack through the same export projection.
 * Run: node scripts/v2/runWithAlias.mjs docs/version2/ai/final-combined-fictional-5/build_eval_pack.ts
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  FINAL_COMBINED_AI_PROMPT,
  buildFinalCombinedAiDocument,
  type CombinedEvaluationMaterial,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import { RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS } from "@/lib/v2/relatedDiagram/relatedDiagramRubric";

const dir = dirname(fileURLToPath(import.meta.url));
const materials = JSON.parse(readFileSync(join(dir, "materials_shuffled.json"), "utf8")) as CombinedEvaluationMaterial[];
const document = buildFinalCombinedAiDocument(materials, "fictional-trial-5");
const pack = {
  ...document,
  exportId: "fictional-trial-5",
  note: "架空事例。実在学生の記述は含まない。事例区分と期待評価は含まない。",
  relatedDiagramLevelDescriptors: RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS,
  prompt: [
    FINAL_COMBINED_AI_PROMPT,
    "関連図の総合到達レベルは次の段階判定です。",
    `Level 1: ${RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS[1]}`,
    `Level 2: ${RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS[2]}`,
    `Level 3: ${RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS[3]}`,
    `Level 4: ${RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS[4]}`,
    `Level 5: ${RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS[5]}`,
    "合計点や平均から Level を出さないでください。",
  ].join("\n"),
};
writeFileSync(join(dir, "評価用_匿名5件.json"), `${JSON.stringify(pack, null, 2)}\n`);
console.log("students", pack.students.length);
for (const student of pack.students) {
  const materialsBody = student.form3EvaluationMaterials.status === "saved"
    ? student.form3EvaluationMaterials.body as { primarySource?: string; hasLegacyFinalWriting?: boolean }
    : null;
  console.log(student.anonymousEvalId, materialsBody?.primarySource, materialsBody?.hasLegacyFinalWriting);
}
