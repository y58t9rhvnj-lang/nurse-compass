import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { BLOCKED_SUPABASE_PROJECT_REFS } from "./isolatedVerifyGuard";

const seed = readFileSync(
  new URL("../sql/related-diagram-eval-isolated-seed.sql", import.meta.url),
  "utf8",
);

assert.match(seed, /app\.compass_verify_isolated/);
assert.match(seed, /isolated seed refused: production-equivalent project/);
for (const ref of BLOCKED_SUPABASE_PROJECT_REFS) {
  assert.equal(seed.includes(`'${ref}'`), true);
}
assert.equal(/delete\s+from\s+public\./i.test(seed), false);

const spec25 = readFileSync(
  new URL("../../docs/version2/25_related_diagram_v1_implementation_design.md", import.meta.url),
  "utf8",
);
assert.match(spec25, /28_related_diagram_submit_after_lock_proposal/);
const proposal = readFileSync(
  new URL("../../docs/version2/28_related_diagram_submit_after_lock_proposal.md", import.meta.url),
  "utf8",
);
assert.match(proposal, /SUBMITTED_LOCKED/);
assert.match(proposal, /新しい `submission_number`/);
console.log("ok - isolated seed SQL refuses production project ref");
console.log("ok - spec 25 points at the submit-lock proposal");
