/**
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCombinedEvaluation.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import resultSchema from "@/docs/version2/ai/schemas/final-combined-ai-result.schema.json";
import {
  anonymousEvalId,
  buildFinalCombinedAiDocument,
  readFinalCombinedAiImport,
  scanAnonymizedText,
  splitFinalCombinedAiDocument,
  validateFinalCombinedAiResults,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import { redisplayCombinedAiCandidate } from "@/lib/v2/assessment/finalCombinedAiRedisplay";
import { exampleFinalCombinedAiImport, exampleFinalCombinedMaterials } from "@/lib/v2/assessment/finalCombinedEvaluationExamples";

const sql = readFileSync(
  "supabase/migrations/0040_unsubmitted_final_evaluation_material.sql",
  "utf8",
);

const name = "架空 花子";
const number = "00000001";
const submitted = anonymousEvalId("secret", "submission-1");
const unsubmitted = anonymousEvalId("secret", "material-1");

const document = buildFinalCombinedAiDocument([
  {
    anonymousEvalId: submitted,
    source: "submitted",
    form2: { student: { studentName: name, studentNumber: number }, basicInformation: { patientName: "患者A", diagnosis: "統合失調症" } },
    form3: { patterns: { sleep_rest: { interpretation: `${name}の解釈` } } },
    informationCards: [{ content: `学籍番号 ${number}` }],
    evidenceLinks: [],
    patientUnderstanding: { overviewText: "全体像" },
    relatedDiagram: { graph: { cards: [{ text: "睡眠" }] } },
    redact: [name, "架空花子", number, "患者A"],
  },
  {
    anonymousEvalId: unsubmitted,
    source: "unsubmitted_teacher_capture",
    form2: {
      basicInformation: { diagnosis: "保存済み" },
      history: { schoolHistory: "山田高校に通っていた", familyBackground: "母：花子", employmentHistory: "株式会社南で働いていた" },
    },
    form3: null,
    informationCards: [],
    evidenceLinks: [],
    patientUnderstanding: null,
    relatedDiagram: null,
    redact: [name, number],
  },
]);

const body = JSON.stringify(document);
const scan = scanAnonymizedText(body, [name, "架空花子", number, "患者A"]);
assert.equal(scan.knownIdentity, 0);
assert.equal(scan.email, 0);
assert.equal(scan.phone, 0);
assert.equal(scan.school, 0);
assert.equal(scan.workplace, 0);
assert.equal(scan.familyName, 0);
assert.equal(body.includes("[SCHOOL]"), true);
assert.equal(body.includes("[WORKPLACE]"), true);
assert.equal(body.includes("[FAMILY_NAME]"), true);
assert.equal(body.includes(name), false);
assert.equal(body.includes(number), false);
assert.equal(body.includes("患者A"), false);
assert.equal(body.includes("統合失調症"), true);
assert.equal(document.students[1].form3.status, "not_saved");
assert.equal(document.students[1].relatedDiagram.status, "not_saved");
assert.equal(document.students[1].label, "教員取得・未提出者評価資料");
assert.equal(document.externalSend, false);
assert.match(document.prompt, /未提出であること自体では減点しない/);
assert.match(document.prompt, /2026\.4/);
assert.match(document.prompt, /2026\.5/);
assert.match(document.prompt, /rd\.2026\.1/);
assert.equal("totalScore" in document.resultSchema, false);

const parts = splitFinalCombinedAiDocument(document, 1);
assert.equal(parts.length, 2);
assert.equal(parts[0].students.length, 1);
assert.equal(parts[1].prompt, document.prompt);

const materials = exampleFinalCombinedMaterials();
assert.equal(materials.length, 3);
assert.equal(materials[1].form3, null);
assert.equal(materials[1].relatedDiagram, null);
const reviewNeeded = anonymousEvalId("secret", "submission-review");
const envelope = exampleFinalCombinedAiImport({
  complete: submitted,
  form2Only: unsubmitted,
  teacherReview: reviewNeeded,
});

const imported = readFinalCombinedAiImport(envelope);
assert.equal("exportId" in imported, true);
if (!("exportId" in imported)) throw new Error("envelope");
const saved = validateFinalCombinedAiResults({
  coverage: "complete",
  expectedIds: [submitted, unsubmitted, reviewNeeded],
  results: imported.results,
});
assert.equal(saved.ok, true);
if (!saved.ok) throw new Error("saved");
const shown = saved.results.map(redisplayCombinedAiCandidate);
assert.equal(shown[1].form3[0]?.startsWith("評価不能"), true);
assert.equal(shown[1].summative.some((line) => line.includes("根拠不足")), true);
assert.equal(shown[1].summative.some((line) => line.includes("：0")), false);
assert.deepEqual(shown[0].emphasis.cardIds, ["card-complete"]);
assert.deepEqual(shown[2].emphasis.cardIds, ["card-review"]);
assert.equal(shown[2].emphasis.connectionIds.includes("line-review"), true);
assert.equal(shown[2].diagram.some((line) => line.startsWith("確認：REQUIRED")), true);
assert.equal(shown[2].diagram.some((line) => line.startsWith("総合到達：根拠不足")), true);
assert.equal(shown[2].diagram.some((line) => line.includes("weak") || line.includes("not_observed")), true);

const scoredAxis = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [submitted],
  results: [{
    ...envelope.results[0],
    relatedDiagram: {
      ...envelope.results[0].relatedDiagram,
      dimensionFindings: (envelope.results[0].relatedDiagram as { dimensionFindings: Array<Record<string, unknown>> }).dimensionFindings.map((finding) => ({ ...finding, score: 4 })),
    },
  }],
});
assert.equal(scoredAxis.ok, false);

const teacherAxis = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [submitted],
  results: [{
    ...envelope.results[0],
    relatedDiagram: {
      ...envelope.results[0].relatedDiagram,
      dimensionFindings: (envelope.results[0].relatedDiagram as { dimensionFindings: Array<Record<string, unknown>> }).dimensionFindings.map((finding, index) => index === 0 ? { ...finding, key: "rd1_form3_continuity" } : finding),
    },
  }],
});
assert.equal(teacherAxis.ok, false);

const penalized = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [unsubmitted],
  results: [{ ...envelope.results[1], unsubmittedPenalty: true, form3: { status: "unevaluable", unevaluableReason: "なし", items: [{ score: 0 }] } }],
});
assert.equal(penalized.ok, false);
if (!penalized.ok) {
  assert.equal(penalized.issues.some((issue) => issue.code === "forbidden_decision"), true);
  assert.equal(penalized.issues.some((issue) => issue.code === "not_saved_score" || issue.code === "score"), true);
}

const foreign = readFinalCombinedAiImport({ results: envelope.results });
assert.equal("ok" in foreign && foreign.ok === false, true);

assert.equal(resultSchema.$schema.includes("2020-12"), true);
assert.equal(JSON.stringify(resultSchema).includes("\"totalScore\""), false);
assert.equal(JSON.stringify(resultSchema).includes("unevaluable"), true);

assert.match(sql, /teacher_capture_unsubmitted/);
assert.equal(sql.includes("insert into public.assessment_submissions"), false);
assert.equal(sql.includes("update public.assessment_reviews"), false);
assert.equal(sql.includes("update public.assessment_submissions"), false);
assert.match(sql, /already_submitted/);
assert.match(sql, /excluded/);
assert.match(sql, /status = 'candidate'/);

console.log("final combined evaluation: ok");
