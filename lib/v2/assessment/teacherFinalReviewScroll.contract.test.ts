/**
 * Teacher final-review iPad scroll contract.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/teacherFinalReviewScroll.contract.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync("app/v2/teacher/reviews/[milestoneId]/page.tsx", "utf8");
const list = readFileSync("components/v2/assessment/TeacherReviewStudentsClient.tsx", "utf8");
const panel = readFileSync("components/v2/assessment/FinalCombinedAiPanel.tsx", "utf8");

assert.match(page, /flex h-dvh flex-col overflow-hidden bg-slate-50/);
assert.match(page, /min-h-full bg-slate-50/);
assert.match(page, /milestoneType === "related_diagram"/);
assert.doesNotMatch(list, /flex h-full min-h-0 flex-1 flex-col/);
assert.doesNotMatch(list, /min-h-0 flex-1 overflow-auto overscroll-contain/);
assert.match(list, /overflow-x-auto bg-white/);
assert.match(list, /評価資料の書き出し・取込/);
assert.match(list, /<details[\s\S]*TeacherAiExportDialog/);
assert.ok(list.indexOf("overflow-x-auto bg-white") < list.indexOf("<FinalCombinedAiPanel"));
assert.match(panel, /<details[\s\S]*評価資料の書き出しとJSON取込/);
assert.match(panel, /取込済み候補/);
assert.match(panel, /useEffect/);
assert.doesNotMatch(panel, /autoFinalize|autoReturn/);

console.log("teacher final review scroll contract: ok");
