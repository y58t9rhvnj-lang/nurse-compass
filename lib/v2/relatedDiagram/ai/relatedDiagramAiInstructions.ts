/**
 * Related-diagram AI evaluation instructions.
 * Teacher 1–5 descriptors stay in the package as teacher reference.
 * The model is told not to assign them (docs/25 §18.1).
 */

import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS,
  RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS,
  RELATED_DIAGRAM_OVERALL_LEVEL_LABEL,
  RELATED_DIAGRAM_RUBRIC_CRITERIA,
  RELATED_DIAGRAM_RUBRIC_LABELS,
} from "../relatedDiagramRubric";
import { relatedDiagramAiEvaluationPrompt } from "./relatedDiagramAiJudgment";
import { RELATED_DIAGRAM_AI_POLICY_VERSION } from "./relatedDiagramAiVersions";

export function relatedDiagramAiCompassPolicy(
  diagramSource: "submission_snapshot" | "latest_saved" = "submission_snapshot",
): Record<string, unknown> {
  return {
    version: RELATED_DIAGRAM_AI_POLICY_VERSION,
    mission:
      diagramSource === "latest_saved"
        ? "最終提出へ固定した最新保存版の関連図と、提出時点の様式3から、到達の様子を教員が確認できる評価案を作る。関連図を提出時点の図と呼ばない。自動確定・自動公開はしない。"
        : "提出時点の関連図と様式3から、到達の様子を教員が確認できる評価案を作る。自動確定・自動公開はしない。",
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
    teacher_diagnostic_scores: {
      role: "teacher_only",
      score_range: { min: 1, max: 5 },
      note: "教員が画面で1〜5を付ける欄。AIは軸ごとに点数を付けない。",
    },
    ai_must_not_assign_diagnostic_scores: true,
    diagnostic_total: {
      max: 20,
      role: "teacher_reference_only",
      note: "教員の4軸をアプリが足し合わせる参考値。AIの到達レベルには使わない。",
    },
    overall_level_gate:
      "教員の4軸採点では、総合到達レベル4以上に RD-3 と RD-4 がともに3以上必要。AIの段階判定はこの点数ゲートを使わない。",
    source:
      "教員採点は docs/22 §20 と docs/24 §40.1。AI判定は docs/24 §21–28 と docs/25 §18–20。",
  };
}

export function relatedDiagramAiEvaluationInstructions(input: {
  form3Missing: boolean;
  goldAvailable: boolean;
  diagramSource?: "submission_snapshot" | "latest_saved";
}): Record<string, unknown> {
  const diagramSource = input.diagramSource ?? "submission_snapshot";
  return {
    language: "ja-JP",
    auto_apply_forbidden: true,
    prompt: relatedDiagramAiEvaluationPrompt(diagramSource),
    scoring: [
      diagramSource === "latest_saved"
        ? "固定した最新保存版の図と、提出時点の様式3だけを見る。この関連図は提出時点の図ではない。現在の下書きは対象外。"
        : "提出snapshotの図と様式3だけを見る。現在の下書きheadや現在の様式3は対象外。",
      "RD-1〜4を1〜5点で採点しない。判定区分と根拠IDだけを返す。",
      "総合到達レベルは Level 1〜5 の段階判定にする。合計・平均・診断合計から計算しない。",
      "教員用の4軸1〜5と、総合4以上にRD-3・RD-4が3以上という点数ゲートは使わない。",
      "各判定に、提出資料上のカードID・関連線ID・様式3参照IDを付ける。",
      "カード数・線数・パターン数・文字数・専門用語・病態の細かさ・配置の美しさを加点減点にしない。",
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
    item_scores: "forbidden",
    dimension_statuses: {
      form3_visualization: ["established", "partial", "weak"],
      cross_pattern_integration: ["established", "partial", "weak"],
      understanding_update: ["established", "partial", "not_observed"],
      nursing_focus: ["established", "partial", "weak", "not_applicable"],
    },
    level: { stepwise: [1, 2, 3, 4, 5], null_when_undeterminable: true },
    review_status: ["AUTO_CLEAR", "REVIEW", "REQUIRED"],
    staging_hint: { auto_apply_forbidden: true },
    teacher_observation: { student_visible: false },
  };
}
