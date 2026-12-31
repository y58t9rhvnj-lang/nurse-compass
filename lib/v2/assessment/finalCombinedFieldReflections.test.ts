/**
 * Fictional checks for Form2 field reflections in the combined final pack.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCombinedFieldReflections.test.ts
 */
import assert from "node:assert/strict";
import {
  anonymousEvalId,
  buildFinalCombinedAiDocument,
  combinedExportRequiresNewRecord,
  validateFinalCombinedAiResults,
} from "@/lib/v2/assessment/finalCombinedEvaluation";
import { parseAssessmentSnapshot } from "@/lib/v2/assessment/snapshotReadModel";
import { buildAiAnonymizedAssessmentRecord } from "@/lib/v2/assessment/aiExportAnonymize";
import { prepareAiEvaluationPackageStudentSubmission } from "@/lib/v2/assessment/aiEvaluationPackageSubmission";
import {
  classifySubmittedSnapshotReflections,
  classifyUnsubmittedCapturedReflections,
} from "@/lib/v2/assessment/finalCombinedFieldReflections";
import { exampleFinalCombinedAiImport } from "@/lib/v2/assessment/finalCombinedEvaluationExamples";

const studentA = anonymousEvalId("secret", "fictional-a");
const studentB = anonymousEvalId("secret", "fictional-b");

const completeSnapshot = {
  form2: {
    basicInformation: { diagnosis: "架空の診断", chiefComplaint: "夜に声がして眠れない" },
    history: { currentLife: "S: 眠れない\nO: 夜間覚醒\nA: 幻聴が睡眠に影響している可能性がある" },
  },
  fieldReflections: [
    { id: "refl-a-1", form2_field_key: "basicInformation.chiefComplaint", reflection_text: "幻聴が睡眠へ影響している可能性がある" },
  ],
  patientUnderstanding: { overviewText: "眠れなさを抱える人" },
};

assert.equal(classifySubmittedSnapshotReflections(completeSnapshot).availability, "present");
assert.equal(classifySubmittedSnapshotReflections({ form2: {}, fieldReflections: [] }).availability, "empty");
assert.equal(classifySubmittedSnapshotReflections({ form2: {} }).availability, "snapshot_key_absent");
assert.equal(classifySubmittedSnapshotReflections({ form2: {} }).body, null);
assert.equal(classifyUnsubmittedCapturedReflections({ captureHasColumn: false }).availability, "unavailable");
assert.equal(classifyUnsubmittedCapturedReflections({ captureHasColumn: false }).body, null);
assert.equal(classifyUnsubmittedCapturedReflections({
  captureHasColumn: true,
  capturedRows: [{ form2_field_key: "history.currentLife", reflection_text: "休息が足りないと思う" }],
}).availability, "present");
assert.equal(classifyUnsubmittedCapturedReflections({
  captureHasColumn: true,
  capturedRows: [],
}).availability, "empty");
assert.equal(classifyUnsubmittedCapturedReflections({
  captureHasColumn: true,
  capturedRows: null,
  addonRows: [],
}).availability, "empty");
assert.match(
  classifyUnsubmittedCapturedReflections({
    captureHasColumn: true,
    capturedRows: null,
    addonRows: [],
  }).reason ?? "",
  /追加取得時点/,
);
assert.equal(classifyUnsubmittedCapturedReflections({
  captureHasColumn: true,
  capturedRows: null,
}).availability, "unavailable");
assert.equal(classifyUnsubmittedCapturedReflections({
  captureHasColumn: true,
  capturedRows: null,
}).body, null);

const complete = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentA,
  source: "submitted",
  form2: completeSnapshot.form2,
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  fieldReflections: classifySubmittedSnapshotReflections(completeSnapshot),
  patientUnderstanding: completeSnapshot.patientUnderstanding,
  relatedDiagram: null,
  redact: ["架空学生A"],
}]);
assert.equal(complete.students[0].fieldReflections.availability, "present");
assert.equal(complete.students[0].form2.status, "saved");
assert.equal(complete.students[0].patientUnderstanding.status, "saved");
assert.equal(JSON.stringify(complete).includes("幻聴が睡眠へ影響している可能性がある"), true);

const emptyReflections = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentA,
  source: "submitted",
  form2: { history: { currentLife: "夜は眠れない" } },
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  fieldReflections: classifySubmittedSnapshotReflections({ fieldReflections: [] }),
  patientUnderstanding: { overviewText: "眠れない人" },
  relatedDiagram: null,
  redact: [],
}]);
assert.equal(emptyReflections.students[0].fieldReflections.availability, "empty");
assert.deepEqual(emptyReflections.students[0].fieldReflections.body, []);

const missingKey = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentA,
  source: "submitted",
  form2: { history: { currentLife: "夜は眠れない" } },
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  fieldReflections: classifySubmittedSnapshotReflections({ form2: {} }),
  patientUnderstanding: { overviewText: "眠れない人" },
  relatedDiagram: null,
  redact: [],
}]);
assert.equal(missingKey.students[0].fieldReflections.availability, "snapshot_key_absent");
assert.equal(missingKey.students[0].fieldReflections.body, null);

const omitted = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentA,
  source: "submitted",
  form2: { history: { currentLife: "夜は眠れない" } },
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  patientUnderstanding: { overviewText: "眠れない人" },
  relatedDiagram: null,
  redact: [],
}]);
assert.equal(omitted.students[0].fieldReflections.availability, "export_omitted");
assert.equal(omitted.students[0].fieldReflections.body, null);

const noUnderstanding = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentA,
  source: "submitted",
  form2: completeSnapshot.form2,
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  fieldReflections: classifySubmittedSnapshotReflections(completeSnapshot),
  patientUnderstanding: { overviewText: "" },
  relatedDiagram: null,
  redact: [],
}]);
assert.equal(noUnderstanding.students[0].patientUnderstanding.status, "not_saved");
assert.equal(noUnderstanding.students[0].fieldReflections.availability, "present");
assert.match(JSON.stringify(complete.students[0].form2.body), /幻聴が睡眠に影響している可能性がある/);

const transcriptionOnly = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentA,
  source: "submitted",
  form2: { history: { beforeOnset: "回復のサインもみられる" } },
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  fieldReflections: classifySubmittedSnapshotReflections({ fieldReflections: [] }),
  patientUnderstanding: null,
  relatedDiagram: null,
  redact: [],
}]);
assert.equal(transcriptionOnly.students[0].form2.status, "saved");
assert.equal(transcriptionOnly.students[0].fieldReflections.availability, "empty");
assert.match(transcriptionOnly.prompt, /学生が記述した事実と、学生自身が行った解釈を区別/);

const unsubmittedWith = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentB,
  source: "unsubmitted_teacher_capture",
  form2: { basicInformation: { diagnosis: "保存済み" } },
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  fieldReflections: classifyUnsubmittedCapturedReflections({
    captureHasColumn: true,
    capturedRows: [{ id: "refl-b-1", form2_field_key: "history.currentLife", reflection_text: "日中も横になっている" }],
  }),
  patientUnderstanding: null,
  relatedDiagram: null,
  redact: [],
}]);
assert.equal(unsubmittedWith.students[0].fieldReflections.availability, "present");

const unsubmittedWithout = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentB,
  source: "unsubmitted_teacher_capture",
  form2: { basicInformation: { diagnosis: "保存済み" } },
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  fieldReflections: classifyUnsubmittedCapturedReflections({ captureHasColumn: false }),
  patientUnderstanding: null,
  relatedDiagram: null,
  redact: [],
}]);
assert.equal(unsubmittedWithout.students[0].fieldReflections.availability, "unavailable");
assert.equal(unsubmittedWithout.students[0].fieldReflections.body, null);

const unsubmittedAddonEmpty = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentB,
  source: "unsubmitted_teacher_capture",
  form2: { basicInformation: { diagnosis: "保存済み" } },
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  fieldReflections: classifyUnsubmittedCapturedReflections({
    captureHasColumn: true,
    capturedRows: null,
    addonRows: [],
  }),
  patientUnderstanding: null,
  relatedDiagram: null,
  redact: [],
}]);
assert.equal(unsubmittedAddonEmpty.students[0].fieldReflections.availability, "empty");
assert.deepEqual(unsubmittedAddonEmpty.students[0].fieldReflections.body, []);
assert.match(unsubmittedAddonEmpty.students[0].fieldReflections.reason ?? "", /追加取得時点/);

const named = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentA,
  source: "submitted",
  form2: { basicInformation: { diagnosis: "架空" } },
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  fieldReflections: classifySubmittedSnapshotReflections({
    fieldReflections: [{ form2_field_key: "history.familyBackground", reflection_text: "架空花子さんの面会が減っている" }],
  }),
  patientUnderstanding: null,
  relatedDiagram: null,
  redact: ["架空花子"],
}]);
assert.equal(JSON.stringify(named).includes("架空花子"), false);
assert.equal(JSON.stringify(named).includes("[REDACTED]"), true);

const envelope = exampleFinalCombinedAiImport({
  complete: studentA,
  form2Only: studentB,
  teacherReview: anonymousEvalId("secret", "review"),
});
const ownCitation = {
  ...envelope.results[0],
  anonymousEvalId: studentA,
  form2: {
    status: "saved",
    items: (envelope.results[0].form2 as { items: Array<Record<string, unknown>> }).items.map((item, index) => index === 0
      ? { ...item, citations: [{ fieldPath: "fieldReflections.basicInformation.chiefComplaint", excerpt: "幻聴が睡眠へ影響している可能性がある" }] }
      : item),
  },
};
const ownOk = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [studentA],
  materialsByAnonymousId: {
    [studentA]: {
      form2: completeSnapshot.form2,
      fieldReflections: classifySubmittedSnapshotReflections(completeSnapshot),
      patientUnderstanding: completeSnapshot.patientUnderstanding,
    },
  },
  results: [ownCitation],
});
assert.equal(ownOk.ok, true);

const foreign = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [studentA],
  materialsByAnonymousId: {
    [studentA]: {
      form2: completeSnapshot.form2,
      fieldReflections: classifySubmittedSnapshotReflections(completeSnapshot),
    },
  },
  otherStudentReflectionIds: { [studentA]: ["refl-b-1"] },
  results: [{
    ...ownCitation,
    form2: {
      status: "saved",
      items: (envelope.results[0].form2 as { items: Array<Record<string, unknown>> }).items.map((item, index) => index === 0
        ? { ...item, citations: [{ fieldPath: "fieldReflections", anonymousObjectId: "refl-b-1", excerpt: "日中も横になっている" }] }
        : item),
    },
  }],
});
assert.equal(foreign.ok, false);

const missingExcerpt = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [studentA],
  materialsByAnonymousId: {
    [studentA]: {
      form2: completeSnapshot.form2,
      fieldReflections: classifySubmittedSnapshotReflections(completeSnapshot),
    },
  },
  results: [{
    ...ownCitation,
    form2: {
      status: "saved",
      items: (envelope.results[0].form2 as { items: Array<Record<string, unknown>> }).items.map((item, index) => index === 0
        ? { ...item, citations: [{ fieldPath: "form2.history.currentLife", excerpt: "存在しない引用文です" }] }
        : item),
    },
  }],
});
assert.equal(missingExcerpt.ok, false);

const missingId = validateFinalCombinedAiResults({
  coverage: "partial",
  expectedIds: [studentA],
  materialsByAnonymousId: {
    [studentA]: {
      form2: completeSnapshot.form2,
      fieldReflections: classifySubmittedSnapshotReflections(completeSnapshot),
    },
  },
  results: [{
    ...ownCitation,
    form2: {
      status: "saved",
      items: (envelope.results[0].form2 as { items: Array<Record<string, unknown>> }).items.map((item, index) => index === 0
        ? { ...item, citations: [{ fieldPath: "fieldReflections", anonymousObjectId: "refl-missing", excerpt: "幻聴が睡眠へ影響している可能性がある" }] }
        : item),
    },
  }],
});
assert.equal(missingId.ok, false);

const oldExportId = "f7e4aaac-a405-43bc-976c-bafebc5c98a4";
const before = buildFinalCombinedAiDocument([{
  anonymousEvalId: studentA,
  source: "submitted",
  form2: completeSnapshot.form2,
  form3: null,
  informationCards: [],
  evidenceLinks: [],
  patientUnderstanding: completeSnapshot.patientUnderstanding,
  relatedDiagram: null,
  redact: [],
}]);
const after = complete;
assert.notEqual(before.materialFingerprint, after.materialFingerprint);
assert.equal(combinedExportRequiresNewRecord(before.materialFingerprint, after.materialFingerprint), true);
assert.equal(combinedExportRequiresNewRecord(after.materialFingerprint, after.materialFingerprint), false);
assert.equal(oldExportId.length > 0, true);

const snapshotBase = {
  schemaVersion: 1,
  caseId: "SP-001",
  submittedAt: "2026-12-01T00:00:00.000Z",
  form2: completeSnapshot.form2,
  form3: null,
  informationCards: [],
  form2EvidenceLinks: [],
  patientUnderstanding: completeSnapshot.patientUnderstanding,
};
const form2OnlyPresent = parseAssessmentSnapshot({ ...snapshotBase, fieldReflections: completeSnapshot.fieldReflections });
assert.equal(form2OnlyPresent.ok, true);
if (!form2OnlyPresent.ok) throw new Error("form2 only present");
assert.equal(form2OnlyPresent.fieldReflectionsAvailability, "present");
const form2OnlyMissing = parseAssessmentSnapshot(snapshotBase);
assert.equal(form2OnlyMissing.ok, true);
if (!form2OnlyMissing.ok) throw new Error("form2 only missing");
assert.equal(form2OnlyMissing.fieldReflectionsAvailability, "snapshot_key_absent");
assert.equal(form2OnlyMissing.fieldReflectionsReason?.includes("キーがありません"), true);

const ids = {
  map: (_kind: string, value: string) => `anon-${value}`,
};
const titles = {
  cycleTitle: () => "課題",
  milestoneTitle: () => "最終",
};
const sourceIds = { caseId: "SP-001", cycleId: "cycle", milestoneId: "ms", submissionId: "sub" };
const anonymizedMissing = buildAiAnonymizedAssessmentRecord({
  ids: ids as never,
  titles: titles as never,
  sourceIds,
  readModel: form2OnlyMissing,
});
assert.equal(anonymizedMissing.field_reflections, null);
assert.equal(anonymizedMissing.field_reflections_availability, "snapshot_key_absent");
const packagedMissing = prepareAiEvaluationPackageStudentSubmission(anonymizedMissing, {
  includeForm2: true,
  includeForm3: false,
  includeInformationCards: false,
  includeEvidenceLinks: false,
  includeFieldReflections: true,
  includePatientUnderstanding: true,
});
assert.equal(packagedMissing.field_reflections, null);
assert.equal(packagedMissing.field_reflections_availability, "snapshot_key_absent");

console.log("final combined field reflections: ok");
