/**
 * Student-facing adoption comments from fictional combined AI results.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/studentCommentDraft.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adoptionFeedback, fieldKeys } from "@/lib/v2/assessment/adoptionFeedback";

const pack = JSON.parse(
  readFileSync("docs/version2/ai/final-combined-fictional-5/評価結果_匿名5件.json", "utf8"),
) as { results: unknown[] };

const banned = /教員|Level\s*[1-5]|判断した|候補にしました|4軸の点数化|AI評価|学生番号|専用欄|snapshot|needMoreInformation|という点に着目し|資料から判断できない|能力の不足とは区別|確認できないものとして扱う/;

for (const [index, result] of pack.results.entries()) {
  const feedback = adoptionFeedback(result);
  for (const category of ["form2", "form3", "related_diagram", "summative"] as const) {
    const comments = feedback[category];
    for (const key of fieldKeys) {
      const text = comments[key];
      if (!text) continue;
      assert.doesNotMatch(text, banned, `student ${index + 1} ${category} ${key}`);
      assert.match(text, /。$/);
    }
  }
  for (const category of ["form2", "form3", "summative"] as const) {
    const reasons = feedback.reasons[category] ?? {};
    const studentReasons = feedback.studentReasons[category] ?? {};
    assert.equal(Object.keys(reasons).length, 7);
    assert.ok(Object.values(reasons).every((text) => text.length > 0));
    for (const text of Object.values(studentReasons)) {
      if (!text) continue;
      assert.doesNotMatch(text, banned, `student ${index + 1} ${category} student reason`);
    }
    assert.notDeepEqual(studentReasons, reasons);
  }
}

console.log("student comment draft checks passed");
