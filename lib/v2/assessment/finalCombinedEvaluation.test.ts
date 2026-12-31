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
  scanAnonymizedDocument,
  scanAnonymizedText,
  splitFinalCombinedAiDocument,
  validateFinalCombinedAiResults,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import { inspectCombinedEvaluationDocument } from "@/lib/v2/assessment/finalCombinedAiIntegrity";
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
    relatedDiagram: {
      savedAt: "2026-09-24T07:11:44.779091+00:00",
      graph: {
        cards: [{ id: "01234567-89ab-4cde-8012-3456789abcde", text: "睡眠" }],
        connections: [{
          id: "0a1b2c3d-4e5f-6789-abcd-ef0123456789",
          sourceCardId: "01234567-89ab-4cde-8012-3456789abcde",
          targetCardId: "form3-payload:mig-info-v1:sleep_rest",
        }],
      },
    },
    redact: [name, "架空花子", number],
    patientName: "患者A",
  },
  {
    anonymousEvalId: unsubmitted,
    source: "unsubmitted_teacher_capture",
    form2: {
      basicInformation: { patientName: "架空患者", diagnosis: "保存済み" },
      history: { schoolHistory: "山田高校に通っていた", familyBackground: "母：花子", employmentHistory: "株式会社南で働いていた" },
    },
    form3: null,
    informationCards: [],
    evidenceLinks: [],
    patientUnderstanding: null,
    relatedDiagram: null,
    redact: [name, number],
    patientName: "架空患者",
  },
]);

const body = JSON.stringify(document);
const scan = scanAnonymizedText(body, [name, "架空花子", number]);
const freeScan = scanAnonymizedDocument(document, [name, "架空花子", number, "架空患者"]);
assert.equal(scan.knownIdentity, 0);
assert.equal(freeScan.knownIdentity, 0);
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
assert.equal(body.includes("架空患者"), false);
assert.equal((document.students[0].form2.body as { basicInformation: { patientName: string } }).basicInformation.patientName, "患者A");
assert.equal((document.students[1].form2.body as { basicInformation: { patientName: string } }).basicInformation.patientName, "患者A");
assert.equal(body.includes("統合失調症"), true);
assert.equal(body.includes("01234567-89ab-4cde-8012-3456789abcde"), true);
assert.equal(body.includes("0a1b2c3d-4e5f-6789-abcd-ef0123456789"), true);
assert.equal(body.includes("form3-payload:mig-info-v1:sleep_rest"), true);
assert.equal(body.includes("2026-09-24T07:11:44.779091+00:00"), true);
assert.equal(body.includes("[PHONE]"), false);

const shortName = buildFinalCombinedAiDocument([{
  anonymousEvalId: submitted,
  source: "submitted",
  form2: { basicInformation: { patientName: "X", diagnosis: "X症候群と記載" } },
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  patientUnderstanding: null,
  relatedDiagram: null,
  redact: [],
  patientName: "X",
}]);
assert.equal((shortName.students[0].form2.body as { basicInformation: { diagnosis: string } }).basicInformation.diagnosis, "X症候群と記載");
assert.equal(scanAnonymizedDocument(shortName, ["X"]).shortPatientNameHits > 0, true);
const shortHonorific = buildFinalCombinedAiDocument([{
  anonymousEvalId: submitted,
  source: "submitted",
  form2: { basicInformation: { patientName: "X", diagnosis: "Xさんの経過とX症候群" } },
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  patientUnderstanding: null,
  relatedDiagram: null,
  redact: [],
  patientName: "X",
}]);
assert.equal((shortHonorific.students[0].form2.body as { basicInformation: { diagnosis: string } }).basicInformation.diagnosis.includes("Xさん"), false);
assert.equal((shortHonorific.students[0].form2.body as { basicInformation: { diagnosis: string } }).basicInformation.diagnosis.includes("X症候群"), true);
const caseLabel = buildFinalCombinedAiDocument([{
  anonymousEvalId: submitted,
  source: "submitted",
  form2: { basicInformation: { patientName: "Ａ", diagnosis: "患者ＡとＡさんの経過" } },
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  patientUnderstanding: null,
  relatedDiagram: null,
  redact: [],
  patientName: "Ａ",
}]);
assert.equal((caseLabel.students[0].form2.body as { basicInformation: { diagnosis: string } }).basicInformation.diagnosis, "患者Aと患者Aさんの経過");

const honorific = buildFinalCombinedAiDocument([{
  anonymousEvalId: submitted,
  source: "submitted",
  form2: { basicInformation: { patientName: "架空花子", diagnosis: "架空花子さんの経過" } },
  form3: { informationCards: [{ id: "info-1", content: "架空花子様は眠れた" }], assessmentCards: [{ id: "assess-1", evidenceInformationIds: ["info-1"], interpretation: "解釈" }] },
  informationCards: [],
  evidenceLinks: [],
  patientUnderstanding: { overviewText: "全体像" },
  relatedDiagram: { graph: { cards: [{ id: "info-1", text: "睡眠" }], connections: [] } },
  redact: [],
  patientName: "架空花子",
}]);
assert.equal(JSON.stringify(honorific).includes("架空花子"), false);
const integrity = inspectCombinedEvaluationDocument([{
  anonymousEvalId: submitted,
  source: "submitted",
  form2: honorific.students[0].form2,
  form3: { informationCards: [{ id: "info-1", content: "架空花子様は眠れた" }], assessmentCards: [{ id: "assess-1", evidenceInformationIds: ["info-1"], interpretation: "解釈" }] },
  relatedDiagram: { graph: { cards: [{ id: "info-1", text: "睡眠" }], connections: [] } },
  informationCards: [],
  evidenceLinks: [],
}], honorific);
assert.equal(integrity.exportChangedIds, 0);
assert.equal(integrity.phoneDamagedIds, 0);
assert.equal(integrity.exportLostCardRefs, 0);
assert.equal(integrity.originalMissingCardRefs, 0);
assert.equal(document.students[1].form3.status, "not_saved");
assert.equal(document.students[1].relatedDiagram.status, "not_saved");
assert.equal(document.students[1].label, "教員取得・未提出者評価資料");
assert.equal(document.externalSend, false);
assert.match(document.prompt, /未提出であること自体では減点しない/);
assert.match(document.prompt, /2026\.4/);
assert.match(document.prompt, /2026\.6/);
assert.equal(document.promptVersion, "final-combined.2026.12.31.4");
assert.equal(document.materialVersion, "final-combined.material.2026.12.31.4");
assert.equal(document.caseReferenceVersion, "patient-a.sp-001.in-app.2026.07.15");
assert.equal(document.caseReference.caseId, "SP-001");
assert.equal(document.caseReference.studentVisible, true);
assert.equal(typeof document.evaluationInputFingerprint, "string");
assert.equal(document.evaluationInputFingerprint === document.materialFingerprint, false);
assert.equal(document.criteriaVersions.form2Policy, "2026.4");
assert.equal(document.criteriaVersions.form3SourceRevision, "lecture-cards.1");
assert.ok(Array.isArray(document.students[0].citationCatalog));
assert.match(document.prompt, /citationCatalog/);
assert.equal(document.students[0].fieldReflections.availability, "export_omitted");
assert.equal(document.students[0].fieldReflections.body, null);
assert.match(document.prompt, /患者理解本文があるという理由だけで 2 点または 3 点を提案しない/);
assert.match(document.prompt, /Level 3 の必須条件に、看護問題の焦点化や優先順位を入れない/);
assert.match(document.prompt, /最終総括は各様式の平均点や最高点で決めない/);
assert.match(document.prompt, /informationCards と assessmentCards/);
assert.match(document.prompt, /Final が空でもカードを読んでください/);
assert.match(document.prompt, /保存形式で決め、空欄や schemaVersion だけで決めない/);
assert.match(document.prompt, /form3_assessment ならアセスメントカードID/);
assert.match(document.prompt, /アーカイブ済みカードは現行の主評価資料へ戻さない/);
assert.match(document.prompt, /not_applicable/);
assert.match(document.prompt, /Level 5/);
assert.equal(document.students[0].form3EvaluationMaterials.status, "saved");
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
const shown = saved.results.map((result) => redisplayCombinedAiCandidate(result));
assert.equal(shown[1].form3[0]?.startsWith("評価不能"), true);
assert.equal(shown[1].summative.some((line) => line.includes("根拠不足")), true);
assert.equal(shown[1].summative.some((line) => line.includes("：0")), false);
assert.deepEqual(shown[0].emphasis.cardIds, ["card-complete"]);
assert.deepEqual(shown[2].emphasis.cardIds, ["card-review"]);
assert.equal(shown[2].emphasis.connectionIds.includes("line-review"), true);
assert.equal(shown[2].emphasis.form3Refs.includes("coping_stress_tolerance"), true);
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

const emptyFinalWithCards = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [submitted],
  form3ByAnonymousId: {
    [submitted]: {
      informationCards: [{ id: "info-1", content: "夜間に目が覚める", status: "active" }],
      assessmentCards: [{ id: "assess-1", interpretation: "休息が足りない可能性がある", evidenceInformationIds: ["info-1"], status: "draft" }],
      finalForm: { sleep_rest: { informationSO: "", interpretationAnalysisCareNeed: "" } },
    },
  },
  results: [{
    ...envelope.results[0],
    form3: { status: "unevaluable", unevaluableReason: "Final欄が空" },
  }],
});
assert.equal(emptyFinalWithCards.ok, false);
if (!emptyFinalWithCards.ok) {
  assert.equal(emptyFinalWithCards.issues.some((issue) => issue.code === "form3_materials"), true);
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
