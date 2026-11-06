/**
 * Related Diagram submit decision (RPC contract, no live DB).
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/relatedDiagramSubmitDecision.test.ts
 */

import assert from "node:assert/strict";
import {
  canOpenRelatedDiagramSubmitDialog,
  decideRelatedDiagramSubmit,
  type RelatedDiagramSubmitWorld,
} from "./relatedDiagramSubmitDecision";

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

const NOW = "2026-10-09T03:00:00.000Z";
const DEADLINE = "2026-10-09T06:00:00.000Z";

function baseWorld(
  patch: Partial<RelatedDiagramSubmitWorld> = {},
): RelatedDiagramSubmitWorld {
  return {
    nowIso: NOW,
    actor: {
      userId: "student-1",
      role: "student",
      organizationId: "org-1",
      academicYear: 2026,
      isActive: true,
    },
    milestone: {
      id: "ms-rd",
      organizationId: "org-1",
      cycleId: "cycle-1",
      milestoneType: "related_diagram",
      status: "open",
      opensAt: "2026-10-01T00:00:00.000Z",
      deadlineAt: DEADLINE,
      caseId: "SP-001",
      cycleOrganizationId: "org-1",
    },
    draft: {
      id: "rd-1",
      userId: "student-1",
      organizationId: "org-1",
      academicYear: 2026,
      caseId: "SP-001",
      version: 4,
      status: "draft",
      canvasSchemaVersion: "1",
      knowledgeGroupId: "kg-1",
      knowledgeVersion: "2026.1",
      semanticGraph: { cards: [] },
      routeScene: { schema: "rd.routeScene.v1" },
    },
    form3: {
      id: "f3-1",
      userId: "student-1",
      caseId: "SP-001",
      version: 7,
      payload: { schemaVersion: 2 },
    },
    existingByClientRequestId: null,
    latestSubmissionNumber: 0,
    ...patch,
  };
}

const INPUT = {
  milestoneId: "ms-rd",
  caseId: "SP-001",
  expectedRelatedDiagramVersion: 4,
  expectedForm3Version: 7,
  clientRequestId: "req-1",
};

test("A. unsaved persistStatus cannot open submit dialog", () => {
  assert.equal(canOpenRelatedDiagramSubmitDialog("unsaved"), false);
  assert.equal(canOpenRelatedDiagramSubmitDialog("saving"), false);
  assert.equal(canOpenRelatedDiagramSubmitDialog("conflict"), false);
  assert.equal(canOpenRelatedDiagramSubmitDialog("saved"), true);
});

test("B. happy path freezes graph, routeScene, form3 versions", () => {
  const decided = decideRelatedDiagramSubmit(INPUT, baseWorld());
  assert.equal(decided.ok, true);
  if (!decided.ok || decided.idempotent) return;
  assert.equal(decided.nextSubmissionNumber, 1);
  assert.equal(decided.timingStatus, "on_time");
  assert.equal(decided.lateReviewStatus, null);
  assert.equal(decided.sourceVersions.relatedDiagram, 4);
  assert.equal(decided.sourceVersions.form3, 7);
  assert.deepEqual(decided.routeScene, { schema: "rd.routeScene.v1" });
  assert.deepEqual(decided.form3Snapshot, { schemaVersion: 2 });
  assert.equal(decided.form3SnapshotRef, "f3-1:v7");
});

test("C. version mismatch asks for reconfirm", () => {
  const rd = decideRelatedDiagramSubmit(INPUT, baseWorld({
    draft: { ...baseWorld().draft!, version: 5 },
  }));
  assert.equal(rd.ok, false);
  if (rd.ok) return;
  assert.equal(rd.error, "stale_related_diagram");

  const f3 = decideRelatedDiagramSubmit(INPUT, baseWorld({
    form3: { ...baseWorld().form3!, version: 8 },
  }));
  assert.equal(f3.ok, false);
  if (f3.ok) return;
  assert.equal(f3.error, "stale_form3");
});

test("D. other student / other org / other year / other case rejected", () => {
  const otherStudent = decideRelatedDiagramSubmit(INPUT, baseWorld({
    draft: { ...baseWorld().draft!, userId: "student-2" },
  }));
  assert.equal(otherStudent.ok, false);

  const otherOrg = decideRelatedDiagramSubmit(INPUT, baseWorld({
    actor: { ...baseWorld().actor!, organizationId: "org-2" },
  }));
  assert.equal(otherOrg.ok, false);

  const otherYear = decideRelatedDiagramSubmit(INPUT, baseWorld({
    draft: { ...baseWorld().draft!, academicYear: 2025 },
  }));
  assert.equal(otherYear.ok, false);

  const otherCase = decideRelatedDiagramSubmit(
    { ...INPUT, caseId: "OTHER" },
    baseWorld(),
  );
  assert.equal(otherCase.ok, false);
});

test("E. not yet open / closed / form2 milestone rejected", () => {
  const early = decideRelatedDiagramSubmit(
    INPUT,
    baseWorld({ nowIso: "2026-09-01T00:00:00.000Z" }),
  );
  assert.equal(early.ok, false);
  if (!early.ok) assert.equal(early.error, "not_open");

  const closed = decideRelatedDiagramSubmit(
    INPUT,
    baseWorld({
      milestone: { ...baseWorld().milestone!, status: "closed" },
    }),
  );
  assert.equal(closed.ok, false);
  if (!closed.ok) assert.equal(closed.error, "not_open");

  const form2 = decideRelatedDiagramSubmit(
    INPUT,
    baseWorld({
      milestone: { ...baseWorld().milestone!, milestoneType: "form2" },
    }),
  );
  assert.equal(form2.ok, false);
  if (!form2.ok) assert.equal(form2.error, "wrong_milestone_type");
});

test("F. at deadline is late pending; resubmit increments number", () => {
  const late = decideRelatedDiagramSubmit(
    INPUT,
    baseWorld({ nowIso: DEADLINE, latestSubmissionNumber: 2 }),
  );
  assert.equal(late.ok, true);
  if (!late.ok || late.idempotent) return;
  assert.equal(late.timingStatus, "late");
  assert.equal(late.lateReviewStatus, "pending");
  assert.equal(late.nextSubmissionNumber, 3);
});

test("G. client_request_id replay returns same submission without new number", () => {
  const replay = decideRelatedDiagramSubmit(
    INPUT,
    baseWorld({
      existingByClientRequestId: {
        id: "sub-1",
        submissionNumber: 1,
        submittedAt: NOW,
        timingStatus: "on_time",
        lateReviewStatus: null,
        diagramSnapshot: { frozen: true },
      },
      draft: { ...baseWorld().draft!, version: 99 },
    }),
  );
  assert.equal(replay.ok, true);
  if (!replay.ok || !replay.idempotent) return;
  assert.equal(replay.submissionId, "sub-1");
  assert.equal(replay.submissionNumber, 1);
});

test("I. missing saved form3 cannot submit", () => {
  const decided = decideRelatedDiagramSubmit(INPUT, baseWorld({ form3: null }));
  assert.equal(decided.ok, false);
  if (!decided.ok) {
    assert.equal(decided.error, "no_form3");
    assert.match(decided.message, /様式3を保存してから/);
  }
});

test("H. teacher cannot submit", () => {
  const decided = decideRelatedDiagramSubmit(
    INPUT,
    baseWorld({
      actor: { ...baseWorld().actor!, role: "teacher" },
    }),
  );
  assert.equal(decided.ok, false);
  if (!decided.ok) assert.equal(decided.error, "unauthorized");
});

console.log(`\n${passed} passed`);
