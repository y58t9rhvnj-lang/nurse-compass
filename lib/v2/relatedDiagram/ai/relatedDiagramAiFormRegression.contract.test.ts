/**
 * Form AI must stay unchanged and must not accept related-diagram submissions.
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/ai/relatedDiagramAiFormRegression.contract.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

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

function src(rel: string): string {
  return readFileSync(new URL(rel, import.meta.url), "utf8");
}

test("Form package builder still strips related_diagram", () => {
  const submission = src("../../assessment/aiEvaluationPackageSubmission.ts");
  assert.match(submission, /related_diagram/);
  assert.match(submission, /allowlist/);
});

test("Form import still uses assessment_submissions / 7 keys", () => {
  const validate = src("../../assessment/aiEvaluationResultValidate.ts");
  assert.match(validate, /ASSESSMENT_RUBRIC_KEYS/);
  assert.equal(validate.includes("rd1_form3_continuity"), false);
  const importCore = src("../../assessment/aiEvaluationImportCore.ts");
  assert.match(importCore, /verification_account_excluded/);
  assert.equal(importCore.includes("related_diagram_ai_evaluation"), false);
});

test("related-diagram AI does not write Form AI tables", () => {
  const exportRepo = src("./relatedDiagramAiRequestRepository.ts");
  const staging = src("./relatedDiagramAiStagingRepository.ts");
  const adopt = src("./relatedDiagramAiAdoptionRepository.ts");
  assert.match(exportRepo, /related_diagram_ai_evaluation_requests/);
  assert.equal(exportRepo.includes("assessment_ai_evaluation_requests"), false);
  assert.match(staging, /import_related_diagram_ai_judgment/);
  assert.equal(staging.includes("assessment_ai_evaluation_staging"), false);
  assert.match(adopt, /adopt_related_diagram_ai_candidate/);
  assert.equal(adopt.includes("adopt_ai_evaluation_candidate"), false);
});

test("no batch ZIP in related-diagram AI actions", () => {
  const exp = src("../../../../app/v2/actions/relatedDiagramAiExport.ts");
  const imp = src("../../../../app/v2/actions/relatedDiagramAiImport.ts");
  assert.equal(exp.includes("zip"), false);
  assert.equal(imp.includes("zip"), false);
  assert.equal(exp.includes("export type"), false);
  assert.equal(imp.includes("export type"), false);
  const adopt = src("../../../../app/v2/actions/relatedDiagramAiAdopt.ts");
  assert.equal(adopt.includes("export type"), false);
});

console.log(`\n${passed} passed`);
