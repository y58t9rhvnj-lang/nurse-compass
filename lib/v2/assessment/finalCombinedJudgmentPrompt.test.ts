/**
 * Judgment-method prompt checks. Criteria and points stay unchanged.
 * Run: node scripts/v2/runWithAlias.mjs lib/v2/assessment/finalCombinedJudgmentPrompt.test.ts
 */
import assert from "node:assert/strict";
import {
  FINAL_COMBINED_AI_MATERIAL_VERSION,
  FINAL_COMBINED_AI_PROMPT,
  FINAL_COMBINED_AI_PROMPT_PREVIOUS_VERSION,
  FINAL_COMBINED_AI_PROMPT_VERSION,
} from "@/lib/v2/assessment/finalCombinedAiPrompt";
import { ASSESSMENT_RUBRIC_KEYS, ASSESSMENT_RUBRIC_LEVELS } from "@/lib/v2/assessment/assessmentRubric";

assert.equal(FINAL_COMBINED_AI_PROMPT_VERSION, "final-combined.2026.12.31.4");
assert.equal(FINAL_COMBINED_AI_PROMPT_PREVIOUS_VERSION, "final-combined.2026.12.31.3");
assert.equal(FINAL_COMBINED_AI_MATERIAL_VERSION, "final-combined.material.2026.12.31.4");
assert.equal(ASSESSMENT_RUBRIC_KEYS.length, 7);
assert.equal(ASSESSMENT_RUBRIC_LEVELS.find((level) => level.value === 3)?.label, "概ね到達");

assert.match(FINAL_COMBINED_AI_PROMPT, /compass policy 2026\.4/);
assert.match(FINAL_COMBINED_AI_PROMPT, /compass policy 2026\.6/);
assert.match(FINAL_COMBINED_AI_PROMPT, /lecture-cards\.1/);
assert.match(FINAL_COMBINED_AI_PROMPT, /rd\.2026\.1/);
assert.match(FINAL_COMBINED_AI_PROMPT, /rubric 3/);
assert.match(FINAL_COMBINED_AI_PROMPT, /各観点は独立して判定してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /点数分布の調整は禁止します/);
assert.match(FINAL_COMBINED_AI_PROMPT, /様式2の 3 は概ね到達です/);

assert.match(FINAL_COMBINED_AI_PROMPT, /中心的な患者情報と考察が一致しない場合は、その不一致が患者理解に与える影響を確認して評価してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /「かもしれない」という表現だけでは加点しないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /患者固有の情報を根拠に、別の可能性や判断の不確実性を考えている場合は、不足情報への気づきとして評価してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /別可能性の単純な列挙だけで 3 点としないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /学生自身の意味づけと統合が確認できれば基本到達を検討してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /事例情報の転記を、学生自身の解釈として扱わないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /学生自身の思考過程を確認できない場合は null にしてください。到達不足を確認できる場合のみ 1〜2 点を検討してください/);

assert.match(FINAL_COMBINED_AI_PROMPT, /存在するアセスメントの質を評価してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /未解釈のパターンがあるだけで、一律に基本到達未満としないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /中心的な患者情報の見落としが患者理解に与える影響は、該当する観点で評価してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /一部の解釈が成立しているだけで、全観点を 3 点以上にしないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /情報収集、関連づけ、解釈、根拠、不足情報への気づき、患者理解、全体統合を独立して評価してください/);

assert.match(FINAL_COMBINED_AI_PROMPT, /全11パターンの網羅は要求しないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /患者理解に必要な情報を選択して図式化できているかを評価してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /パターンの欠落だけで、様式3との連続性や form3_visualization を partial にしないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /Level 3 は、患者固有の情報がパターンを越えて意味のある関係として統合されていることです/);
assert.match(FINAL_COMBINED_AI_PROMPT, /Level 4 は、その統合から看護問題が導かれ、優先順位が患者理解と整合していることです/);
assert.match(FINAL_COMBINED_AI_PROMPT, /看護問題名や優先番号の存在だけでは Level 4 にしないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /integrations や nursingProblemSupports が空であることだけで Level 4 を否定しないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /実際のカード本文と関連線から、思考過程が説明できるか確認してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /参照欠損自体による減点は禁止します/);
assert.match(FINAL_COMBINED_AI_PROMPT, /複数の学生で文章が一致していることだけでは、事例原文の転記と断定しないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /文章一致率による自動減点は禁止します/);
assert.match(FINAL_COMBINED_AI_PROMPT, /citationCatalog/);
assert.match(FINAL_COMBINED_AI_PROMPT, /事例原文を転記した場合も、適切な情報収集として評価してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /原文に含まれる解釈を、学生自身の思考として加点しないでください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /原文と同じ結論でも、学生自身が根拠を示し、思考過程を説明していれば評価してください/);
assert.match(FINAL_COMBINED_AI_PROMPT, /提供された情報の収集/);
assert.match(FINAL_COMBINED_AI_PROMPT, /必要な情報の選択と整理/);
assert.match(FINAL_COMBINED_AI_PROMPT, /学生自身による意味づけ/);
assert.match(FINAL_COMBINED_AI_PROMPT, /複数情報の関連づけ/);
assert.match(FINAL_COMBINED_AI_PROMPT, /解釈、分析、予測/);
assert.match(FINAL_COMBINED_AI_PROMPT, /患者理解の深化と更新/);
assert.match(FINAL_COMBINED_AI_PROMPT, /必要な看護と看護問題への展開/);
assert.match(FINAL_COMBINED_AI_PROMPT, /patient-a\.sp-001\.in-app\.2026\.07\.15/);

console.log("judgment prompt: ok");
