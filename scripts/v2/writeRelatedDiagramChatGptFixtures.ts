/**
 * Write ChatGPT input files for the 12 fictional related-diagram cases.
 * Run: ./node_modules/.bin/jiti scripts/v2/writeRelatedDiagramChatGptFixtures.ts
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { relatedDiagramAiFixtureFiles } from "../../lib/v2/relatedDiagram/ai/relatedDiagramAiBlindPackage";
import { RELATED_DIAGRAM_AI_EVALUATION_PROMPT } from "../../lib/v2/relatedDiagram/ai/relatedDiagramAiJudgment";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = join(root, "docs/version2/ai/related-diagram-chatgpt");
const caseDir = join(outDir, "cases");
mkdirSync(caseDir, { recursive: true });

writeFileSync(join(outDir, "prompt.txt"), `${RELATED_DIAGRAM_AI_EVALUATION_PROMPT}\n`, "utf8");
writeFileSync(
  join(outDir, "result.schema.json"),
  readFileSync(
    join(root, "docs/version2/ai/schemas/related-diagram-ai-judgment-result.schema.json"),
    "utf8",
  ),
  "utf8",
);

for (const file of relatedDiagramAiFixtureFiles()) {
  writeFileSync(join(caseDir, file.fileName), file.body, "utf8");
}

console.log(`wrote ${relatedDiagramAiFixtureFiles().length} cases to ${caseDir}`);
