/**
 * Fictional judgment-boundary checks against the improved prompt.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCombinedFictionalJudgment.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FINAL_COMBINED_AI_PROMPT, FINAL_COMBINED_AI_PROMPT_VERSION } from "@/lib/v2/assessment/finalCombinedAiPrompt";
import {
  validateFinalCombinedAiImportEnvelope,
  scanAnonymizedDocument,
  validateFinalCombinedAiResults,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import {
  caseReferenceCatalogIssues,
  caseReferenceContainsForbiddenKeys,
  type PatientACaseReference,
} from "@/lib/v2/assessment/patientACaseReference";

const fixture = JSON.parse(readFileSync("docs/version2/ai/final-combined-fictional-judgment/判定境界_架空事例.json", "utf8")) as {
  promptVersion: string;
  cases: Array<{ id: string; mustNot?: string[]; expect?: string }>;
};

assert.equal(fixture.promptVersion, FINAL_COMBINED_AI_PROMPT_VERSION);
assert.equal(fixture.cases.length >= 12, true);
assert.equal(fixture.cases.some((item) => item.id === "form2-transcription-not-interpretation"), true);
assert.equal(fixture.cases.some((item) => item.id === "form2-transcription-counts-as-gathering"), true);
assert.equal(fixture.cases.some((item) => item.id === "form2-original-interpretation-not-student-thinking"), true);
assert.equal(fixture.cases.some((item) => item.id === "form2-same-conclusion-with-student-process"), true);
assert.equal(fixture.cases.some((item) => item.id === "form2-no-match-rate-penalty"), true);
assert.equal(fixture.cases.some((item) => item.id === "form2-null-when-thinking-unseen"), true);
assert.equal(fixture.cases.some((item) => item.id === "diagram-level-2"), true);
assert.equal(fixture.cases.some((item) => item.id === "diagram-level-3"), true);
assert.equal(fixture.cases.some((item) => item.id === "diagram-level-4"), true);
assert.equal(fixture.cases.some((item) => item.id === "diagram-level-5"), true);

assert.match(FINAL_COMBINED_AI_PROMPT, /「かもしれない」という表現だけでは加点しない/);
assert.match(FINAL_COMBINED_AI_PROMPT, /別可能性の単純な列挙だけで 3 点としない/);
assert.match(FINAL_COMBINED_AI_PROMPT, /事例情報の転記を、学生自身の解釈として扱わない/);
assert.match(FINAL_COMBINED_AI_PROMPT, /事例原文を転記した場合も、適切な情報収集として評価してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /原文に含まれる解釈を、学生自身の思考として加点しないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /原文と同じ結論でも、学生自身が根拠を示し、思考過程を説明していれば評価してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /文章一致率による自動減点は禁止します/);
assert.match(FINAL_COMBINED_AI_PROMPT, /思考過程を確認できない場合は null/);
assert.match(FINAL_COMBINED_AI_PROMPT, /到達不足を確認できる場合のみ 1〜2 点/);
assert.match(FINAL_COMBINED_AI_PROMPT, /未解釈のパターンがあるだけで、一律に基本到達未満としない/);
assert.match(FINAL_COMBINED_AI_PROMPT, /Level 2 は、様式3の図式化とパターン内の構造が見え、患者全体としての統合が弱い段階です/);
assert.match(FINAL_COMBINED_AI_PROMPT, /Level 3 は、患者固有の情報がパターンを越えて意味のある関係として統合されていることです/);
assert.match(FINAL_COMBINED_AI_PROMPT, /Level 4 は、その統合から看護問題が導かれ、優先順位が患者理解と整合していることです/);
assert.match(FINAL_COMBINED_AI_PROMPT, /Level 5 は、関連図を使って患者理解そのものを更新できていることです/);

const pack = JSON.parse(readFileSync("docs/version2/ai/final-combined-fictional-5/評価用_匿名5件.json", "utf8")) as {
  exportId: string;
  promptVersion: string;
  materialVersion: string;
  caseReferenceVersion?: string;
  materialFingerprint: string;
  evaluationInputFingerprint: string;
  criteriaVersions: {
    form2Policy: "2026.4";
    form3Policy: "2026.6";
    form3SourceRevision: "lecture-cards.1";
    assessmentRubric: "3";
    relatedDiagramPolicy: "rd.2026.1";
    relatedDiagramRubric: "rd-1";
  };
  caseReference?: PatientACaseReference;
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
assert.equal(pack.promptVersion, "final-combined.2026.12.31.4");
assert.equal(pack.caseReferenceVersion, "patient-a.sp-001.in-app.2026.07.15");
assert.equal(pack.caseReference?.caseId, "SP-001");
assert.equal(pack.students.every((student) => Array.isArray(student.citationCatalog) && student.citationCatalog.length > 0), true);
assert.equal(pack.caseReference != null, true);
if (!pack.caseReference) throw new Error("caseReference");
assert.deepEqual(caseReferenceContainsForbiddenKeys(pack.caseReference), []);
assert.deepEqual(caseReferenceCatalogIssues(pack.caseReference), []);
const catalogIds = pack.caseReference.catalog.map((entry) => entry.referenceId);
assert.equal(new Set(catalogIds).size, catalogIds.length);
const scan = scanAnonymizedDocument(pack, ["架空花子", "00000001"]);
assert.equal(scan.knownIdentity, 0);
assert.equal(scan.labeledStudentId, 0);
assert.equal("expected" in pack, false);
assert.equal(JSON.stringify(pack).includes("期待評価_事前保存"), false);
assert.equal(JSON.stringify(pack.students).includes("normal_submit"), false);
assert.equal(JSON.stringify(pack).includes("selectionBasis"), false);

const raw = JSON.parse(readFileSync("docs/version2/ai/final-combined-fictional-5/評価結果_匿名5件.json", "utf8"));
const imported = validateFinalCombinedAiImportEnvelope(raw, {
  exportId: pack.exportId,
  promptVersion: pack.promptVersion,
  materialVersion: pack.materialVersion,
  caseReferenceVersion: pack.caseReferenceVersion ?? "",
  materialFingerprint: pack.materialFingerprint,
  evaluationInputFingerprint: pack.evaluationInputFingerprint,
  criteriaVersions: pack.criteriaVersions,
});
assert.equal(imported.ok, true);
if (!imported.ok) throw new Error("envelope");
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
