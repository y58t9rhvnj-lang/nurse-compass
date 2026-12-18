/**
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCombinedEvaluation.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  anonymousEvalId,
  buildFinalCombinedAiDocument,
  scanAnonymizedText,
  splitFinalCombinedAiDocument,
  validateFinalCombinedAiResults,
} from "@/lib/v2/assessment/finalCombinedEvaluation";

const sql = readFileSync(
  "supabase/migrations/0040_unsubmitted_final_evaluation_material.sql",
  "utf8",
);

const name = "窪田 萌伽";
const number = "12515023";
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
    redact: [name, "窪田萌伽", number, "患者A"],
  },
  {
    anonymousEvalId: unsubmitted,
    source: "unsubmitted_teacher_capture",
    form2: { basicInformation: { diagnosis: "保存済み" } },
    form3: null,
    informationCards: [],
    evidenceLinks: [],
    patientUnderstanding: null,
    relatedDiagram: null,
    redact: [name, number],
  },
]);

const body = JSON.stringify(document);
const scan = scanAnonymizedText(body, [name, "窪田萌伽", number, "患者A"]);
assert.equal(scan.knownIdentity, 0);
assert.equal(scan.email, 0);
assert.equal(scan.phone, 0);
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

const good = validateFinalCombinedAiResults({
  coverage: "complete",
  expectedIds: [submitted, unsubmitted],
  results: [
    { anonymousEvalId: submitted, form2: { status: "saved", rationale: "根拠" }, form3: { status: "saved" }, relatedDiagram: { status: "saved" }, continuity: { rationale: "連続" } },
    { anonymousEvalId: unsubmitted, form3: { status: "not_saved", scores: null }, relatedDiagram: { status: "not_saved" }, continuity: { rationale: "様式2のみ" } },
  ],
});
assert.equal(good.ok, true);

const penalized = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [unsubmitted],
  results: [{ anonymousEvalId: unsubmitted, unsubmittedPenalty: true, form3: { status: "not_saved", scores: { overall: 0 } } }],
});
assert.equal(penalized.ok, false);
if (!penalized.ok) {
  assert.equal(penalized.issues.some((issue) => issue.code === "forbidden_decision"), true);
  assert.equal(penalized.issues.some((issue) => issue.code === "not_saved_score"), true);
}

const foreign = validateFinalCombinedAiResults({
  coverage: "complete",
  expectedIds: [submitted],
  results: [
    { anonymousEvalId: submitted },
    { anonymousEvalId: "eval_other_milestone" },
  ],
});
assert.equal(foreign.ok, false);

assert.match(sql, /teacher_capture_unsubmitted/);
assert.equal(sql.includes("insert into public.assessment_submissions"), false);
assert.equal(sql.includes("update public.assessment_reviews"), false);
assert.equal(sql.includes("update public.assessment_submissions"), false);
assert.match(sql, /already_submitted/);
assert.match(sql, /excluded/);
assert.match(sql, /status = 'candidate'/);

console.log("final combined evaluation: ok");
