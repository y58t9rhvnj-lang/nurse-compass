/**
 * Related Diagram review transitions.
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/relatedDiagramReviewDecision.test.ts
 */

import assert from "node:assert/strict";
import {
  canCompleteRelatedDiagramReview,
  canReturnRelatedDiagramReview,
  canReviewLateRelatedDiagramSubmission,
  canRevokeRelatedDiagramReview,
  canSaveRelatedDiagramReviewDraft,
  isRelatedDiagramEvaluationCandidate,
  isRelatedDiagramReviewVisibleToStudent,
  pickRelatedDiagramEvaluationCandidateId,
} from "./relatedDiagramReviewDecision";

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

const draft = {
  id: "rev-1",
  organizationId: "org-1",
  studentUserId: "student-1",
  relatedDiagramSubmissionId: "sub-1",
  status: "draft" as const,
  updatedAt: "t1",
  returnedAt: null,
  returnRevokedAt: null,
};

const scores = {
  rd1_form3_continuity: 3,
  rd2_relation_validity: 3,
  rd3_cross_pattern_integration: 3,
  rd4_nursing_problem_focus: 3,
  overall_level: 3,
};

test("A. unpublished / draft is not student-visible", () => {
  assert.equal(
    isRelatedDiagramReviewVisibleToStudent({
      status: "completed",
      returnedAt: null,
      returnRevokedAt: null,
    }),
    false,
  );
  assert.equal(
    isRelatedDiagramReviewVisibleToStudent({
      status: "draft",
      returnedAt: "t",
      returnRevokedAt: null,
    }),
    false,
  );
  assert.equal(
    isRelatedDiagramReviewVisibleToStudent({
      status: "completed",
      returnedAt: "t",
      returnRevokedAt: "r",
    }),
    false,
  );
  assert.equal(
    isRelatedDiagramReviewVisibleToStudent({
      status: "completed",
      returnedAt: "t",
      returnRevokedAt: null,
    }),
    true,
  );
});

test("B. complete blocked for pending late; allowed after approve", () => {
  assert.equal(
    isRelatedDiagramEvaluationCandidate({
      timingStatus: "late",
      lateReviewStatus: "pending",
    }),
    false,
  );
  assert.equal(
    isRelatedDiagramEvaluationCandidate({
      timingStatus: "late",
      lateReviewStatus: "rejected",
    }),
    false,
  );
  assert.equal(
    isRelatedDiagramEvaluationCandidate({
      timingStatus: "late",
      lateReviewStatus: "approved",
    }),
    true,
  );
  const blocked = canCompleteRelatedDiagramReview({
    existing: draft,
    baseUpdatedAt: "t1",
    scores,
    isEvaluationCandidate: false,
  });
  assert.equal(blocked.ok, false);
});

test("C. complete conflict on stale updatedAt", () => {
  const conflict = canCompleteRelatedDiagramReview({
    existing: draft,
    baseUpdatedAt: "old",
    scores,
    isEvaluationCandidate: true,
  });
  assert.equal(conflict.ok, false);
  if (!conflict.ok) assert.equal(conflict.code, "conflict");
});

test("D. return requires completed; revoke requires currently returned", () => {
  const notCompleted = canReturnRelatedDiagramReview({
    existing: draft,
    baseUpdatedAt: "t1",
  });
  assert.equal(notCompleted.ok, false);

  const completed = {
    ...draft,
    status: "completed" as const,
  };
  const canReturn = canReturnRelatedDiagramReview({
    existing: completed,
    baseUpdatedAt: "t1",
  });
  assert.equal(canReturn.ok, true);

  const returned = {
    ...completed,
    returnedAt: "t2",
    returnRevokedAt: null,
  };
  const revoke = canRevokeRelatedDiagramReview({
    existing: returned,
    baseUpdatedAt: "t1",
    reason: "誤公開",
  });
  assert.equal(revoke.ok, true);

  const draftSave = canSaveRelatedDiagramReviewDraft({
    existing: returned,
    baseUpdatedAt: "t1",
  });
  assert.equal(draftSave.ok, false);

  const completedSave = canSaveRelatedDiagramReviewDraft({
    existing: completed,
    baseUpdatedAt: "t1",
  });
  assert.equal(completedSave.ok, false);
});

test("E2. VIEW candidate is one id; on_time and approved-late stay eligible separately", () => {
  const olderOnTime = {
    id: "s1",
    timingStatus: "on_time" as const,
    lateReviewStatus: null,
    submissionNumber: 1,
    submittedAt: "2026-10-01T00:00:00.000Z",
  };
  const newerOnTime = {
    id: "s2",
    timingStatus: "on_time" as const,
    lateReviewStatus: null,
    submissionNumber: 2,
    submittedAt: "2026-10-02T00:00:00.000Z",
  };
  const pendingLate = {
    id: "s3",
    timingStatus: "late" as const,
    lateReviewStatus: "pending" as const,
    submissionNumber: 3,
    submittedAt: "2026-10-03T00:00:00.000Z",
  };
  const approvedLate = {
    id: "s4",
    timingStatus: "late" as const,
    lateReviewStatus: "approved" as const,
    submissionNumber: 4,
    submittedAt: "2026-10-04T00:00:00.000Z",
  };
  assert.equal(
    pickRelatedDiagramEvaluationCandidateId([olderOnTime, newerOnTime, pendingLate]),
    "s2",
  );
  assert.equal(
    pickRelatedDiagramEvaluationCandidateId([
      olderOnTime,
      newerOnTime,
      pendingLate,
      approvedLate,
    ]),
    "s4",
  );
  assert.equal(isRelatedDiagramEvaluationCandidate(olderOnTime), true);
  assert.equal(isRelatedDiagramEvaluationCandidate(pendingLate), false);
});

test("E. late review other org / already reviewed", () => {
  const otherOrg = canReviewLateRelatedDiagramSubmission({
    timingStatus: "late",
    lateReviewStatus: "pending",
    organizationId: "org-1",
    actorOrganizationId: "org-2",
  });
  assert.equal(otherOrg.ok, false);

  const twice = canReviewLateRelatedDiagramSubmission({
    timingStatus: "late",
    lateReviewStatus: "approved",
    organizationId: "org-1",
    actorOrganizationId: "org-1",
  });
  assert.equal(twice.ok, false);
});

console.log(`\n${passed} passed`);
