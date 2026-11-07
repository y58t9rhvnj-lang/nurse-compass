import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function src(rel: string): string {
  return readFileSync(new URL(rel, import.meta.url), "utf8");
}

const page = src("../../../../app/dev/related-diagram-eval/page.tsx");
const workspace = src(
  "../../../../components/v2/relatedDiagram/RelatedDiagramEvalDemoWorkspace.tsx",
);
const store = src("./evalDemoStore.ts");
const guard = src("./evalDemoGuard.ts");
const student = src("../../../../app/v2/student/related-diagram/page.tsx");
const teacher = src("../../../../app/v2/teacher/reviews/[milestoneId]/[studentId]/page.tsx");
const shell = src("../../../../components/AppShell.tsx");
const rootLayout = src("../../../../app/layout.tsx");
const proxy = src("../../../../proxy.ts");

assert.match(guard, /NODE_ENV === "development"/);
assert.match(page, /isRelatedDiagramEvalDemoEnabled/);
assert.match(page, /notFound\(\)/);
assert.match(workspace, /読み込み中/);
assert.match(workspace, /setMounted\(true\)/);
assert.match(workspace, /デモ・保存先は模擬データ/);
assert.match(workspace, /RelatedDiagramDevFixtureWorkspace/);
assert.match(workspace, /RelatedDiagramTeacherStudentDetailClient/);
assert.match(workspace, /StudentFeedbackWorkspace/);
assert.match(workspace, /SUBMITTED_LOCKED/);
assert.equal(store.includes("supabase"), false);
assert.equal(store.includes("createServerSupabaseClient"), false);
assert.equal(page.includes("requireRole"), false);
assert.equal(page.includes("getCurrentProfile"), false);
assert.equal(page.includes("createServerSupabaseClient"), false);
assert.equal(page.includes("supabase"), false);
assert.equal(rootLayout.includes("supabase"), false);
assert.equal(rootLayout.includes("getCurrentProfile"), false);
assert.equal(rootLayout.includes("requireRole"), false);
assert.equal(rootLayout.includes("AppShell"), false);
assert.match(proxy, /matcher: \["\/v2", "\/v2\/:path\*"\]/);
assert.equal(proxy.includes("/dev"), false);
assert.equal(student.includes("evalDemo"), false);
assert.equal(student.includes("draftStore"), false);
assert.equal(teacher.includes("evalDemo"), false);
assert.equal(teacher.includes("adapters="), false);
assert.equal(teacher.includes("hideAiTools"), false);
assert.equal(shell.includes("evalDemo"), false);
assert.equal(shell.includes("related-diagram-eval"), false);
assert.match(workspace, /draftStore=\{store\}/);
assert.match(workspace, /submitApi=\{submitApi\}/);
assert.match(workspace, /adapters=\{teacherAdapters\}/);
assert.match(workspace, /relatedDiagramSource=/);
assert.match(workspace, /skipForm2/);
assert.match(workspace, /hideAiTools/);
console.log("ok - eval demo is dev-only, uses real screens, and never imports supabase");
