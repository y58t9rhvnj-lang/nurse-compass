/**
 * Writes the ChatGPT handoff ZIP from the existing criteria.
 * Student work is not included.
 * Run: node scripts/v2/runWithAlias.mjs scripts/v2/writeFinalCombinedChatGptPack.ts
 */
import { copyFileSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import {
  buildAiEvaluationCompassPolicy,
  buildAiEvaluationInstructions,
  buildAiEvaluationRubricBlock,
} from "@/lib/v2/assessment/aiEvaluationPackageStaticContent";
import {
  buildForm3AiEvaluationCompassPolicy,
  buildForm3AiEvaluationInstructions,
  buildForm3AiEvaluationRubricBlock,
} from "@/lib/v2/assessment/aiEvaluationPackageStaticContentForm3";
import {
  ASSESSMENT_RUBRIC_KEYS,
  ASSESSMENT_RUBRIC_LABELS,
  ASSESSMENT_RUBRIC_LEVELS,
} from "@/lib/v2/assessment/assessmentRubric";
import { FINAL_COMBINED_AI_PROMPT } from "@/lib/v2/assessment/finalCombinedEvaluation";
import { relatedDiagramAiEvaluationPrompt } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiJudgment";
import {
  relatedDiagramAiCompassPolicy,
  relatedDiagramAiEvaluationInstructions,
  relatedDiagramAiRubricBlock,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiInstructions";
import { RELATED_DIAGRAM_AI_DIMENSION_KEYS } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiResultValidate";

const dir = "/Users/taishifukushima/Desktop/最終評価67名_ChatGPT連携";
const stage = `${dir}/pack`;
mkdirSync(stage, { recursive: true });

writeFileSync(
  `${stage}/01_様式2評価基準.json`,
  JSON.stringify({
    compass_policy: buildAiEvaluationCompassPolicy(),
    rubric: buildAiEvaluationRubricBlock(),
    instructions: buildAiEvaluationInstructions(),
  }, null, 2),
);
writeFileSync(
  `${stage}/02_様式3評価基準.json`,
  JSON.stringify({
    compass_policy: buildForm3AiEvaluationCompassPolicy(),
    rubric: buildForm3AiEvaluationRubricBlock(),
    instructions: buildForm3AiEvaluationInstructions("form3_complete"),
  }, null, 2),
);
writeFileSync(
  `${stage}/03_関連図評価基準.json`,
  JSON.stringify({
    compass_policy: relatedDiagramAiCompassPolicy("latest_saved"),
    rubric: relatedDiagramAiRubricBlock(),
    instructions: relatedDiagramAiEvaluationInstructions({
      form3Missing: false,
      goldAvailable: false,
      diagramSource: "latest_saved",
    }),
    prompt: relatedDiagramAiEvaluationPrompt("latest_saved"),
    qualitative_dimensions: RELATED_DIAGRAM_AI_DIMENSION_KEYS,
    note: "関連図のAI評価は4軸の状態で返し、1〜5点へ変換しない。教員用のRD-1〜4は既存の基準であり、新しい配点は加えない。",
  }, null, 2),
);
writeFileSync(
  `${stage}/04_最終総括の既存観点.json`,
  JSON.stringify({
    keys: ASSESSMENT_RUBRIC_KEYS,
    labels: ASSESSMENT_RUBRIC_LABELS,
    levels: ASSESSMENT_RUBRIC_LEVELS,
    rule: "既存の7観点だけを候補にする。合計しない。新しい重みは作らない。未提出を理由に減点しない。未保存は0点にしない。",
  }, null, 2),
);
writeFileSync(`${stage}/05_評価プロンプト.txt`, `${FINAL_COMBINED_AI_PROMPT}\n`);
copyFileSync(
  "docs/version2/ai/schemas/final-combined-ai-result.schema.json",
  `${stage}/06_結果JSONスキーマ.json`,
);
writeFileSync(`${stage}/07_取込仕様書.md`, `# 最終評価67名の取込仕様

このZIPに学生の記述、氏名、学籍番号、匿名評価IDの対応表は含まれていません。
既存の評価基準そのものは変えていません。結果の入れ方だけを、取込処理と同じ形にしています。

## 結果ファイル

\`\`\`json
{
  "exportId": "書き出し時に控えたID",
  "results": []
}
\`\`\`

exportId と results の両方がないファイルは受け取りません。

## 様式2と様式3

既存の7観点ごとに、1〜5の score、判定理由 rationale、根拠 citations を保存します。
根拠が足りない観点は score を null にし、理由を書きます。0は使いません。

## 関連図

定性4軸は form3_visualization、cross_pattern_integration、understanding_update、nursing_focus です。
状態と理由、根拠カードID、関連線ID、様式3参照IDを残します。4軸に点数は付けません。
教員のRD-1〜4とは別の軸なので、番号では対応させません。
総合到達 level は1〜5です。これは4軸の点数化ではありません。
根拠が足りないときは level を null、reviewStatus を REQUIRED にします。
教員確認事項 teacherCheckItems も残します。

## 最終総括

同じ7観点を使います。根拠がある観点だけ score を置きます。
足りない観点は null と理由にします。合計点と重みは作りません。

## 未保存と未提出

保存されていない資料は status を unevaluable にします。点数も、存在しない内容の推測も書きません。
未提出であること自体では減点しません。
autoFinalize、autoReturn、unsubmittedPenalty は false です。

## 取込時に拒否する条件

- exportId がない、または書き出しと一致しない
- 対象外の評価ID、別課題のID
- 同じ評価IDの重複
- 全員分を取り込むときに結果が足りない
- 評価不能な資料への点数
- 関連図4軸への点数
- 教員軸とAI軸を番号で対応させた結果
- 根拠のない点数
- 合計点、新しい重み
- 自動確定、自動返却、未提出による減点

拒否したファイルは1件も保存しません。

## 保存後

結果は教員確認前の候補です。観点、理由、根拠、関連図の強調対象を再表示します。
教員が個別に採用または見送りをします。成績の確定と学生への返却は行いません。
`);

const zip = `${dir}/最終評価67名_評価基準と取込仕様.zip`;
const packed = spawnSync("python3", ["-c", `
import pathlib, zipfile
stage = pathlib.Path(${JSON.stringify(stage)})
dest = pathlib.Path(${JSON.stringify(zip)})
with zipfile.ZipFile(dest, "w", compression=zipfile.ZIP_DEFLATED) as archive:
    for path in sorted(stage.iterdir()):
        if not path.is_file():
            continue
        info = zipfile.ZipInfo(path.name)
        info.flag_bits |= 0x800
        archive.writestr(info, path.read_bytes())
`], { encoding: "utf8" });
if (packed.status !== 0) {
  throw new Error(packed.stderr || "zip failed");
}
rmSync(stage, { recursive: true, force: true });
console.log(readdirSync(dir).join("\n"));
