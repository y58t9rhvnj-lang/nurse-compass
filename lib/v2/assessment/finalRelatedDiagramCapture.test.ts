/**
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalRelatedDiagramCapture.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relatedDiagramAiEvaluationPrompt } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiJudgment";
import {
  FINAL_RELATED_DIAGRAM_FIDELITY_LABEL,
  classifyFinalRelatedDiagramFidelity,
  classifyFinalRelatedDiagramState,
  finalRelatedDiagramEvidenceEmphasis,
  finalRelatedDiagramFidelityIsSubmissionTime,
  finalRelatedDiagramTimingFlags,
} from "./finalRelatedDiagramCapture";

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
}

test("empty and knowledge-only figures are not student work", () => {
  assert.equal(classifyFinalRelatedDiagramState({ cards: [], connections: [] }), "empty");
  assert.equal(
    classifyFinalRelatedDiagramState({
      cards: [{ origin: "knowledge_library" }],
      connections: [{ origin: "knowledge_library" }],
      nursingProblems: [],
    }),
    "initial",
  );
  assert.equal(
    classifyFinalRelatedDiagramState({
      cards: [{ origin: "knowledge_library" }, { origin: "form3_information" }],
      connections: [],
    }),
    "student_edited",
  );
});

test("a save after the deadline is never the submission-time figure", () => {
  const fidelity = classifyFinalRelatedDiagramFidelity({
    diagramSavedAt: "2026-12-04T01:00:00.000Z",
    submittedAt: "2026-12-04T02:00:00.000Z",
    deadlineAt: "2026-12-03T14:59:00.000Z",
  });
  assert.equal(fidelity, "latest_head_after_deadline");
  assert.equal(finalRelatedDiagramFidelityIsSubmissionTime(fidelity), false);
});

test("a save after submission but before the deadline is the latest head", () => {
  const fidelity = classifyFinalRelatedDiagramFidelity({
    diagramSavedAt: "2026-12-02T00:00:00.000Z",
    submittedAt: "2026-12-01T00:00:00.000Z",
    deadlineAt: "2026-12-03T14:59:00.000Z",
  });
  assert.equal(fidelity, "latest_head_after_submission");
  assert.equal(finalRelatedDiagramFidelityIsSubmissionTime(fidelity), false);
});

test("a save after both the submission and the deadline counts as both", () => {
  const input = {
    diagramSavedAt: "2026-12-04T01:00:00.000Z",
    submittedAt: "2026-12-01T00:00:00.000Z",
    deadlineAt: "2026-12-03T14:59:00.000Z",
  };
  assert.deepEqual(finalRelatedDiagramTimingFlags(input), {
    savedAfterSubmission: true,
    savedAfterDeadline: true,
  });
  assert.equal(classifyFinalRelatedDiagramFidelity(input), "latest_head_after_deadline");
  assert.equal(
    finalRelatedDiagramFidelityIsSubmissionTime(classifyFinalRelatedDiagramFidelity(input)),
    false,
  );
});

test("a head last saved before the submission is still not the submission-time figure", () => {
  const fidelity = classifyFinalRelatedDiagramFidelity({
    diagramSavedAt: "2026-12-01T00:00:00.000Z",
    submittedAt: "2026-12-02T00:00:00.000Z",
    deadlineAt: "2026-12-03T14:59:00.000Z",
  });
  assert.equal(fidelity, "persisted_head_not_after_submission");
  assert.equal(finalRelatedDiagramFidelityIsSubmissionTime(fidelity), false);
});

test("the latest-saved AI prompt does not call the diagram a submission snapshot", () => {
  const prompt = relatedDiagramAiEvaluationPrompt("latest_saved");
  assert.match(prompt, /最新保存版/);
  assert.match(prompt, /この関連図は提出時点の図ではありません/);
  assert.equal(prompt.includes("提出時点のsnapshotだけから"), false);
  assert.match(relatedDiagramAiEvaluationPrompt(), /提出時点のsnapshotだけから/);
});

test("every saved-head label says it is not the submission-time figure", () => {
  for (const label of Object.values(FINAL_RELATED_DIAGRAM_FIDELITY_LABEL)) {
    assert.match(label, /最新保存版/);
    assert.match(label, /提出時点の図ではありません/);
  }
});

test("AI evidence ids on the frozen figure are the cited cards and lines", () => {
  const emphasis = finalRelatedDiagramEvidenceEmphasis({
    dimensionFindings: [
      {
        key: "form3_visualization",
        evidence: { cardIds: ["card-a", "card-a"], connectionIds: ["line-1"] },
      },
    ],
    reviewPoints: [{ cardIds: ["card-b"], connectionIds: ["line-1", "line-2"] }],
  });
  assert.deepEqual(emphasis.cardIds, ["card-a", "card-b"]);
  assert.deepEqual(emphasis.connectionIds, ["line-1", "line-2"]);
});

test("migration does not rewrite final submissions or reuse the verification task", () => {
  const sql = readFileSync(
    new URL(
      "../../../supabase/migrations/0039_final_submission_related_diagram_capture.sql",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(sql, /assessment_final_related_diagram_captures/);
  assert.match(sql, /latest_head_after_deadline/);
  assert.match(sql, /alreadyCaptured/);
  assert.match(sql, /exclude_from_assessment = false/);
  assert.equal(sql.includes("update public.assessment_submissions"), false);
  assert.equal(sql.includes("insert into public.related_diagram_submissions"), false);
  assert.equal(sql.includes("insert into public.related_diagram_reviews"), false);
  assert.equal(sql.includes("関連図（動作確認用）"), false);
  assert.match(sql, /milestone_type is distinct from 'final'/);
  assert.match(sql, /classify_final_related_diagram_for_submission/);
  assert.match(sql, /note_final_related_diagram_ai_export/);
  assert.match(sql, /saved_after_submission/);
  assert.match(sql, /updatedAfterBoth/);
  assert.match(sql, /preview_stale/);
  assert.match(sql, /review_protected/);
});

console.log(`${passed} passed`);
