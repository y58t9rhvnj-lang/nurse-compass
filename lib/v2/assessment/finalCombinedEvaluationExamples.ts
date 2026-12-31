import { ASSESSMENT_RUBRIC_KEYS } from "@/lib/v2/assessment/assessmentRubric";
import { RELATED_DIAGRAM_AI_DIMENSION_KEYS } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiResultValidate";
import { expectedCombinedAiImportIdentity } from "@/lib/v2/assessment/finalCombinedEvaluation";

function rubricItems(score: number | null, fieldPath: string) {
  return ASSESSMENT_RUBRIC_KEYS.map((rubricKey) => ({
    rubricKey,
    score,
    rationale: score === null
      ? "この観点を支える記述が資料にありません。"
      : "提出された記述から既存の観点で候補にしました。",
    citations: score === null ? [] : [{ fieldPath }],
  }));
}

function dimensions(status: string, cardIds: string[]) {
  return RELATED_DIAGRAM_AI_DIMENSION_KEYS.map((key) => ({
    key,
    status: key === "understanding_update" && status === "weak" ? "not_observed" : status,
    reason: "固定した関連図に書かれた関係から判定しました。",
    cardIds,
    connectionIds: cardIds.length ? ["line-1"] : [],
    form3Refs: cardIds.length ? ["sleep_rest"] : [],
  }));
}

const flags = { autoFinalize: false, autoReturn: false, unsubmittedPenalty: false };

export function exampleFinalCombinedMaterials() {
  return [
    {
      anonymousEvalId: "pending",
      source: "submitted" as const,
      form2: { basicInformation: { diagnosis: "架空の診断" }, history: { schoolHistory: "架空高校" } },
      form3: { patterns: { sleep_rest: { interpretation: "睡眠の解釈" } } },
      informationCards: [{ content: "夜間に目が覚める" }],
      evidenceLinks: [],
      fieldReflections: {
        availability: "present" as const,
        status: "saved" as const,
        body: [{ form2_field_key: "history.currentLife", reflection_text: "眠れないことが日中の活動に影響している可能性がある" }],
        reason: null,
      },
      patientUnderstanding: { overviewText: "生活のリズムが乱れやすい人" },
      relatedDiagram: { graph: { cards: [{ id: "card-complete", text: "睡眠" }] } },
      redact: ["架空高校"],
    },
    {
      anonymousEvalId: "pending",
      source: "unsubmitted_teacher_capture" as const,
      form2: { basicInformation: { diagnosis: "保存済みの診断" }, history: { familyBackground: "母：花子", employmentHistory: "株式会社南" } },
      form3: null,
      informationCards: [],
      evidenceLinks: [],
      fieldReflections: {
        availability: "unavailable" as const,
        status: "unavailable" as const,
        body: null,
        reason: "未提出者の取得資料に各項目の考察が含まれていません。追加取得が必要です。",
      },
      patientUnderstanding: null,
      relatedDiagram: null,
      redact: ["花子"],
    },
    {
      anonymousEvalId: "pending",
      source: "submitted" as const,
      form2: { basicInformation: { diagnosis: "確認が必要な診断" } },
      form3: { patterns: { coping_stress_tolerance: { interpretation: "対処の解釈" } } },
      informationCards: [],
      evidenceLinks: [],
      fieldReflections: {
        availability: "empty" as const,
        status: "not_saved" as const,
        body: [],
        reason: "提出snapshotに考察キーはありますが、考察本文はありません。",
      },
      patientUnderstanding: null,
      relatedDiagram: { graph: { cards: [{ id: "card-review", text: "対処" }] } },
      redact: [],
    },
  ];
}

export function exampleFinalCombinedAiImport(ids: { complete: string; form2Only: string; teacherReview: string }) {
  const identity = expectedCombinedAiImportIdentity({
    exportId: "example-export",
    materials: exampleFinalCombinedMaterials().map((material, index) => ({
      ...material,
      anonymousEvalId: [ids.complete, ids.form2Only, ids.teacherReview][index] ?? material.anonymousEvalId,
    })),
  });
  return {
    ...identity,
    results: [
      {
        anonymousEvalId: ids.complete,
        ...flags,
        form2: { status: "saved", items: rubricItems(3, "form2.basicInformation.diagnosis") },
        form3: { status: "saved", items: rubricItems(3, "form3.patterns.sleep_rest.interpretation") },
        relatedDiagram: {
          status: "saved",
          level: 3,
          levelRationale: "様式3と図の関係が追えます。4軸の点数化ではありません。",
          reviewStatus: "AUTO_CLEAR",
          dimensionFindings: dimensions("established", ["card-complete"]),
          teacherCheckItems: [],
        },
        continuity: { rationale: "様式2、様式3、関連図の見方がつながっています。" },
        summativeProposal: { items: rubricItems(3, "form2.basicInformation.diagnosis") },
      },
      {
        anonymousEvalId: ids.form2Only,
        ...flags,
        form2: { status: "saved", items: rubricItems(2, "form2.basicInformation.diagnosis") },
        form3: { status: "unevaluable", unevaluableReason: "様式3は保存されていません。推測しません。" },
        relatedDiagram: { status: "unevaluable", unevaluableReason: "関連図は保存されていません。推測しません。" },
        continuity: { rationale: "様式2以外は保存されていないため、連続性は確認できません。" },
        summativeProposal: {
          items: rubricItems(null, "form2.basicInformation.diagnosis").map((item, index) => index === 0
            ? { ...item, score: 2, citations: [{ fieldPath: "form2.basicInformation.diagnosis" }], rationale: "様式2の記述だけを根拠にしました。" }
            : item),
        },
      },
      {
        anonymousEvalId: ids.teacherReview,
        ...flags,
        form2: { status: "saved", items: rubricItems(3, "form2.history.currentCondition") },
        form3: { status: "saved", items: rubricItems(3, "form3.patterns.sleep_rest.interpretation") },
        relatedDiagram: {
          status: "saved",
          level: null,
          levelRationale: "総合到達を支える根拠が図の一部に限られ、教員の確認が必要です。",
          reviewStatus: "REQUIRED",
          dimensionFindings: dimensions("weak", ["card-review"]),
          teacherCheckItems: [{
            reason: "看護問題への線を教員が確認してください。",
            cardIds: ["card-review"],
            connectionIds: ["line-review"],
            form3Refs: ["coping_stress_tolerance"],
          }],
        },
        continuity: { rationale: "様式3と図の対応に確認が残っています。" },
        summativeProposal: { items: rubricItems(3, "form3.patterns.sleep_rest.interpretation") },
      },
    ],
  };
}
