/**
 * Student-facing adoption comments from fictional combined AI results.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/studentCommentDraft.test.ts
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adoptionFeedback, fieldKeys } from "@/lib/v2/assessment/adoptionFeedback";
import { hasStandaloneVague } from "@/lib/v2/assessment/studentCommentDraft";

const pack = JSON.parse(
  readFileSync("docs/version2/ai/final-combined-fictional-5/評価結果_匿名5件.json", "utf8"),
) as { results: unknown[] };

const banned = /教員|Level\s*[1-5]|判断した|候補にしました|4軸の点数化|AI評価|学生番号|専用欄|snapshot|needMoreInformation|という点に着目し|資料から判断できない|能力の不足とは区別|確認できないものとして扱う/;
const weakStrength = /専門用語に置き換|一般論/;
const form2OutOfScope = /看護の優先順位|看護計画|看護問題の優先/;

for (const [index, result] of pack.results.entries()) {
  const feedback = adoptionFeedback(result);
  for (const category of ["form2", "form3", "related_diagram", "summative"] as const) {
    const comments = feedback[category];
    for (const key of fieldKeys) {
      const text = comments[key];
      if (!text) continue;
      assert.doesNotMatch(text, banned, `student ${index + 1} ${category} ${key}`);
      assert.equal(hasStandaloneVague(text), false, `student ${index + 1} ${category} ${key} vague`);
      assert.match(text, /。$/);
    }
    if (comments.strengths_comment) {
      assert.doesNotMatch(comments.strengths_comment, weakStrength, `student ${index + 1} ${category} strength`);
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
      assert.equal(hasStandaloneVague(text), false, `student ${index + 1} ${category} student reason vague`);
      if (category === "form2") {
        assert.doesNotMatch(text, form2OutOfScope, `student ${index + 1} form2 student reason scope`);
      }
    }
    assert.notDeepEqual(studentReasons, reasons);
  }
  for (const text of Object.values(feedback.form2)) {
    if (!text) continue;
    assert.doesNotMatch(text, form2OutOfScope, `student ${index + 1} form2 comment scope`);
  }
}

const first = adoptionFeedback(pack.results[0]);
assert.match(first.form2.next_steps_comment ?? "", /ここにいる方が安心/);
assert.match(first.form2.next_steps_comment ?? "", /回復の手がかりと退院への不安のどちら/);
assert.doesNotMatch(first.form2.next_steps_comment ?? "", /^どちら/);

const second = adoptionFeedback(pack.results[1]);
assert.match(second.form2.next_steps_comment ?? "", /声と不眠のつながり、眠れなさと関係の不安/);
assert.doesNotMatch(second.form2.next_steps_comment ?? "", /^二つ/);
assert.doesNotMatch(second.related_diagram.overall_comment ?? "", /二つの根拠/);

const fourth = adoptionFeedback(pack.results[3]);
assert.match(fourth.form2.next_steps_comment ?? "", /陽性症状と陰性症状/);
assert.doesNotMatch(fourth.form3.strengths_comment ?? "", /専門用語に置き換/);

const fifth = adoptionFeedback(pack.results[4]);
assert.match(fifth.form2.next_steps_comment ?? "", /声、覚醒、翌朝の眠気、作業療法の辞退/);
assert.doesNotMatch(fifth.form2.next_steps_comment ?? "", /それら/);

console.log("student comment draft checks passed");
