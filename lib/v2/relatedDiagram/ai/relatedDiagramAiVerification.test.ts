/**
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/ai/relatedDiagramAiVerification.test.ts
 */
import assert from "node:assert/strict";
import {
  assertRelatedDiagramAiChannelMatch,
  isRelatedDiagramAiVerificationStudent,
  relatedDiagramAiChannelForStudent,
} from "./relatedDiagramAiVerification";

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

test("99999991 is a verification student even without the DB flag", () => {
  assert.equal(
    isRelatedDiagramAiVerificationStudent({
      excludeFromAssessment: false,
      loginId: "99999991",
    }),
    true,
  );
  assert.equal(
    relatedDiagramAiChannelForStudent({ loginId: "99999991" }),
    "verification",
  );
});

test("production student is not verification", () => {
  assert.equal(
    isRelatedDiagramAiVerificationStudent({
      excludeFromAssessment: false,
      loginId: "12515054",
    }),
    false,
  );
});

test("exclude_from_assessment marks verification without changing the flag", () => {
  assert.equal(
    isRelatedDiagramAiVerificationStudent({
      excludeFromAssessment: true,
      loginId: "someone",
    }),
    true,
  );
});

test("production channel rejects verification accounts", () => {
  const gate = assertRelatedDiagramAiChannelMatch({
    channel: "production",
    isVerificationAccount: true,
  });
  assert.equal(gate.ok, false);
  if (!gate.ok) assert.equal(gate.kind, "verification_account_excluded");
});

test("verification channel rejects production accounts", () => {
  const gate = assertRelatedDiagramAiChannelMatch({
    channel: "verification",
    isVerificationAccount: false,
  });
  assert.equal(gate.ok, false);
  if (!gate.ok) assert.equal(gate.kind, "verification_channel_mismatch");
});

test("matching channels pass", () => {
  assert.equal(
    assertRelatedDiagramAiChannelMatch({
      channel: "verification",
      isVerificationAccount: true,
    }).ok,
    true,
  );
  assert.equal(
    assertRelatedDiagramAiChannelMatch({
      channel: "production",
      isVerificationAccount: false,
    }).ok,
    true,
  );
});

console.log(`\n${passed} passed`);
