/**
 * Related-diagram AI evaluation instructions.
 * Based on relatedDiagramRubric.ts (docs/22 §19–21, docs/24 §21–24 / §40.1).
 */

import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS,
  RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS,
  RELATED_DIAGRAM_OVERALL_LEVEL_LABEL,
  RELATED_DIAGRAM_RUBRIC_CRITERIA,
  RELATED_DIAGRAM_RUBRIC_LABELS,
} from "../relatedDiagramRubric";
import { RELATED_DIAGRAM_AI_POLICY_VERSION } from "./relatedDiagramAiVersions";

export function relatedDiagramAiCompassPolicy(): Record<string, unknown> {
  return {
    version: RELATED_DIAGRAM_AI_POLICY_VERSION,
    mission:
      "提出時点の関連図と様式3から、到達の様子を教員が確認できる評価案を作る。自動確定・自動公開はしない。",
    education_principles: [
      "様式2／様式3の7項目ルーブリックは使わない。",
      "RD-1〜4と総合到達レベルは独立する。診断合計から総合を計算しない。",
      "資料にない患者情報を補わない。不足は不足として書く。",
      "origin は出典ラベルであり、学生の貢献の証明ではない。",
      "初期Knowledgeとの差分が取れない場合は、その限界を明示する。",
      "カード数・線数・配置の美しさを点数の根拠にしない。",
      "invented_patient_facts などの自己申告だけでは、内容の正しさは検証できない。",
      "参照資料の症例事実を、学生の提出内容や成果として加点しない。",
      "提出資料にない情報を補完しない。不足は不足として書く。",
    ],
  };
}

export function relatedDiagramAiRubricBlock(): Record<string, unknown> {
  return {
    version: "rd-1",
    diagnostic_keys: [...RELATED_DIAGRAM_DIAGNOSTIC_KEYS],
    labels: { ...RELATED_DIAGRAM_RUBRIC_LABELS },
    overall_level_label: RELATED_DIAGRAM_OVERALL_LEVEL_LABEL,
    criteria: { ...RELATED_DIAGRAM_RUBRIC_CRITERIA },
    diagnostic_score_descriptors: {
      ...RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS,
    },
    overall_level_descriptors: {
      ...RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS,
    },
    score_range: { min: 1, max: 5 },
    diagnostic_total: {
      max: 20,
      role: "reference_only",
      note: "アプリが再計算する。総合到達レベルには使わない。",
    },
    overall_level_gate:
      "総合到達レベル4以上には、RD-3 と RD-4 がともに3以上必要。",
    source: "docs/22 §20, docs/24 §21–22 / §40.1。新しい配点軸は追加しない。",
  };
}

export function relatedDiagramAiEvaluationInstructions(input: {
  form3Missing: boolean;
  goldAvailable: boolean;
}): Record<string, unknown> {
  return {
    language: "ja-JP",
    auto_apply_forbidden: true,
    scoring: [
      "提出snapshotの図と様式3だけを見る。現在の下書きheadや現在の様式3は対象外。",
      "RD-1〜4を1〜5で独立に付ける。欠落させない。重複させない。",
      "総合到達レベルを独立に付ける。合計・平均・診断合計から計算しない。",
      "総合4以上にする場合のみ、RD-3とRD-4がともに3以上であることを確認する。",
      "各点数に、提出資料上の根拠と citation（実在ID）を付ける。",
      "点数は rubric.diagnostic_score_descriptors と rubric.overall_level_descriptors の段階に合わせる。独自基準を作らない。",
      "カード数・線数・配置の美しさ・余白を根拠にしない。",
    ],
    evidence: [
      "引用IDは package の citation_index にあるものだけを使う。",
      "資料に無い患者事実を補わない。補った場合は invented_patient_facts を true にする（取込時に拒否される）。",
      "false と自己申告しても、アプリはそれを正しさの証明に使わない。",
      "参照資料（gold_standard）の症例事実を、学生の提出内容や成果として加点しない。",
      "提出資料にない情報を、参照資料から補完して加点しない。不足は不足として書く。",
      input.form3Missing
        ? "様式3が欠けている。RD-1 は資料不足を明示し、欠けた情報を想像で埋めない。"
        : "様式3は提出時点のsnapshotだけを使う。",
      input.goldAvailable
        ? "gold_standard は患者Aの症例事実参照（patient-a/1）である。関連図の模範図・模範答案ではない。assessment_criteria や患者理解文は評価入力に含めない。"
        : "この提出に紐づく実在の gold_standard は無い。架空の基準版を仮定しない。",
    ],
    student_feedback_draft: [
      "全体コメント、よい点、次に考えること、不足情報・不確実性を学生向けの案として書く。",
      "teacher_observation は教員向け。学生向け文面を混ぜない。内部メモへ転記されない。",
    ],
    forbidden: [
      "自動確定・自動公開を指示しない。",
      "private_note キーを出力しない。",
      "様式7項目キーを出力しない。",
    ],
  };
}

export function relatedDiagramAiOutputSchemaHint(): Record<string, unknown> {
  return {
    evaluation_kind: "related_diagram",
    required_item_keys: [...RELATED_DIAGRAM_DIAGNOSTIC_KEYS],
    overall_level: { independent: true, min: 1, max: 5 },
    staging_hint: { auto_apply_forbidden: true },
    teacher_observation: { student_visible: false },
  };
}
