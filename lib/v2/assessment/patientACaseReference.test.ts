/**
 * Patient A in-app case reference checks.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/patientACaseReference.test.ts
 */
import assert from "node:assert/strict";
import {
  buildFinalCombinedAiDocument,
  combinedMaterialFingerprint,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import { exampleFinalCombinedMaterials } from "@/lib/v2/assessment/finalCombinedEvaluationExamples";
import {
  PATIENT_A_CASE_REFERENCE_VERSION,
  buildPatientACaseReference,
  caseReferenceCatalogIssues,
  caseReferenceContainsForbiddenKeys,
} from "@/lib/v2/assessment/patientACaseReference";
import { PATIENTS } from "@/lib/wardData";

const reference = buildPatientACaseReference();
assert.equal(reference.caseId, "SP-001");
assert.equal(reference.patientId, "A");
assert.equal(reference.referenceVersion, PATIENT_A_CASE_REFERENCE_VERSION);
assert.equal(reference.studentVisible, true);
assert.equal(reference.ward.age, 47);
assert.equal(reference.chart.patientInfo.age, 47);
assert.equal(reference.chart.lifeHistory.some((item) => item.content.includes("回復のサインもみられる")), true);
assert.equal(reference.conversation.topics.length > 0, true);
assert.equal(reference.lecturePeriodDiff.chartChangedBetweenFirstLectureAndStableRelease, true);
assert.equal(reference.lecturePeriodDiff.unchangedAfterStableRelease, true);
assert.deepEqual(caseReferenceContainsForbiddenKeys(reference), []);
assert.deepEqual(caseReferenceCatalogIssues(reference), []);
assert.equal("coachQuestions" in (reference.ward.profile as Record<string, unknown>), false);
assert.equal(JSON.stringify(reference).includes(PATIENTS.A.profile?.coachQuestions?.[0] ?? "___none___"), false);
assert.equal("coachPrompt" in (reference.compass ?? {}), false);

const materials = exampleFinalCombinedMaterials();
const fingerprint = combinedMaterialFingerprint(materials);
const document = buildFinalCombinedAiDocument(materials);
assert.equal(document.materialFingerprint, fingerprint);
assert.equal(document.caseReferenceVersion, PATIENT_A_CASE_REFERENCE_VERSION);
assert.equal(document.caseReference.catalog.length, reference.catalog.length);
assert.equal(document.students.every((student) => !("caseReference" in student)), true);

console.log("patient A case reference: ok");
