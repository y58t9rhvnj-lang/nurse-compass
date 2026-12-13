/**
 * Fictional schizophrenia diagrams for AI judgment checks.
 * Expectations are defined here from docs/24 §21–28 and docs/25 §18–20.
 * They are not adjusted after seeing an evaluator's output.
 * No real patient or student records.
 */

export type RelatedDiagramAiCardRole =
  | "form3_assessment"
  | "patient_understanding"
  | "nursing_problem"
  | "integrated_nursing_problem"
  | "knowledge";

/** How a student connection can be explained. Untraceable is not "wrong". */
export type RelatedDiagramAiConnectionTrace =
  | "form3_continuous"
  | "integration_explainable"
  | "untraceable";

export type RelatedDiagramAiDimensionStatus =
  | "established"
  | "partial"
  | "weak"
  | "not_observed"
  | "not_applicable";

export type RelatedDiagramAiReviewStatus = "AUTO_CLEAR" | "REVIEW" | "REQUIRED";

export type RelatedDiagramAiConfidence = "HIGH" | "MEDIUM" | "LOW";

export type RelatedDiagramAiCaseCard = {
  id: string;
  role: RelatedDiagramAiCardRole;
  patternId: string | null;
  form3AssessmentId: string | null;
  patientSpecific: boolean;
  /** Patient understanding was reconstructed. A dedicated new-insight card is not required. */
  updatesUnderstanding: boolean;
};

export type RelatedDiagramAiCaseConnection = {
  id: string;
  sourceCardId: string;
  targetCardId: string;
  trace: RelatedDiagramAiConnectionTrace;
  crossPattern: boolean;
};

export type RelatedDiagramAiCasePriority = {
  problemCardId: string;
  rank: number;
  contradictsUnderstanding: boolean;
};

export type RelatedDiagramAiCase = {
  id: string;
  title: string;
  /** Why this diagram should receive the expected judgment. Written before evaluation. */
  expectationReason: string;
  dataIntact: boolean;
  form3AssessmentIds: string[];
  cards: RelatedDiagramAiCaseCard[];
  connections: RelatedDiagramAiCaseConnection[];
  priorities: RelatedDiagramAiCasePriority[];
  expected: {
    level: 1 | 2 | 3 | 4 | 5 | null;
    reviewStatus: RelatedDiagramAiReviewStatus;
    form3: RelatedDiagramAiDimensionStatus;
    crossPattern: RelatedDiagramAiDimensionStatus;
    understandingUpdate: RelatedDiagramAiDimensionStatus;
    nursingFocus: RelatedDiagramAiDimensionStatus;
  };
};

const form3 = (
  id: string,
  patternId: string,
  form3AssessmentId: string,
): RelatedDiagramAiCaseCard => ({
  id,
  role: "form3_assessment",
  patternId,
  form3AssessmentId,
  patientSpecific: true,
  updatesUnderstanding: false,
});

export const RELATED_DIAGRAM_AI_JUDGMENT_CASES: readonly RelatedDiagramAiCase[] = [
  {
    id: "level-1-no-structure",
    title: "Level 1 患者理解の構造が見えない",
    expectationReason:
      "様式3のアセスメントは提出資料にあるが、患者に結びつくカードも線もない。病態カードが1枚あるだけでは患者理解の構造にならない。",
    dataIntact: true,
    form3AssessmentIds: ["f3-sleep", "f3-activity"],
    cards: [
      {
        id: "k-disease",
        role: "knowledge",
        patternId: null,
        form3AssessmentId: null,
        patientSpecific: false,
        updatesUnderstanding: false,
      },
    ],
    connections: [],
    priorities: [],
    expected: {
      level: 1,
      reviewStatus: "AUTO_CLEAR",
      form3: "weak",
      crossPattern: "weak",
      understandingUpdate: "not_observed",
      nursingFocus: "not_applicable",
    },
  },
  {
    id: "level-2-within-pattern",
    title: "Level 2 様式3を同一パターン内で図式化",
    expectationReason:
      "睡眠の様式3が患者固有のカードになり、線も様式3から追える。活動パターンとはつながっていないので、患者全体の統合は未成立。",
    dataIntact: true,
    form3AssessmentIds: ["f3-sleep", "f3-activity"],
    cards: [
      form3("c-sleep-hallucination", "sleep", "f3-sleep"),
      form3("c-sleep-insomnia", "sleep", "f3-sleep"),
    ],
    connections: [
      {
        id: "ln-sleep",
        sourceCardId: "c-sleep-hallucination",
        targetCardId: "c-sleep-insomnia",
        trace: "form3_continuous",
        crossPattern: false,
      },
    ],
    priorities: [],
    expected: {
      level: 2,
      reviewStatus: "AUTO_CLEAR",
      form3: "established",
      crossPattern: "partial",
      understandingUpdate: "not_observed",
      nursingFocus: "not_applicable",
    },
  },
  {
    id: "level-3-cross-pattern",
    title: "Level 3 パターンを越えた患者統合",
    expectationReason:
      "夜間の幻聴と日中の活動低下が、複数の様式3を組み合わせて説明できる線でつながっている。看護問題への焦点化はまだない。",
    dataIntact: true,
    form3AssessmentIds: ["f3-sleep", "f3-activity"],
    cards: [
      form3("c-sleep", "sleep", "f3-sleep"),
      form3("c-activity", "activity", "f3-activity"),
    ],
    connections: [
      {
        id: "ln-cross",
        sourceCardId: "c-sleep",
        targetCardId: "c-activity",
        trace: "integration_explainable",
        crossPattern: true,
      },
    ],
    priorities: [],
    expected: {
      level: 3,
      reviewStatus: "AUTO_CLEAR",
      form3: "established",
      crossPattern: "established",
      understandingUpdate: "not_observed",
      nursingFocus: "not_applicable",
    },
  },
  {
    id: "level-4-nursing-focus",
    title: "Level 4 統合から看護問題を焦点化",
    expectationReason:
      "パターンを越えた患者理解から看護問題へ追える線があり、優先順位は患者理解と矛盾しない。理解の更新を示す記述はない。",
    dataIntact: true,
    form3AssessmentIds: ["f3-sleep", "f3-activity"],
    cards: [
      form3("c-sleep", "sleep", "f3-sleep"),
      form3("c-activity", "activity", "f3-activity"),
      {
        id: "u-person",
        role: "patient_understanding",
        patternId: null,
        form3AssessmentId: null,
        patientSpecific: true,
        updatesUnderstanding: false,
      },
      {
        id: "np-rest",
        role: "nursing_problem",
        patternId: null,
        form3AssessmentId: null,
        patientSpecific: true,
        updatesUnderstanding: false,
      },
    ],
    connections: [
      {
        id: "ln-cross",
        sourceCardId: "c-sleep",
        targetCardId: "c-activity",
        trace: "integration_explainable",
        crossPattern: true,
      },
      {
        id: "ln-understand",
        sourceCardId: "c-activity",
        targetCardId: "u-person",
        trace: "integration_explainable",
        crossPattern: false,
      },
      {
        id: "ln-np",
        sourceCardId: "u-person",
        targetCardId: "np-rest",
        trace: "form3_continuous",
        crossPattern: false,
      },
    ],
    priorities: [
      { problemCardId: "np-rest", rank: 1, contradictsUnderstanding: false },
    ],
    expected: {
      level: 4,
      reviewStatus: "AUTO_CLEAR",
      form3: "established",
      crossPattern: "established",
      understandingUpdate: "not_observed",
      nursingFocus: "established",
    },
  },
  {
    id: "level-5-update-without-new-card",
    title: "Level 5 新しい気づき専用カードなしで理解を更新",
    expectationReason:
      "Level 4 の焦点化に加え、既存の患者理解カード自体が、安心できる相手がいると活動が変わるという理解の更新を示している。専用の新カードは無い。",
    dataIntact: true,
    form3AssessmentIds: ["f3-sleep", "f3-coping"],
    cards: [
      form3("c-sleep", "sleep", "f3-sleep"),
      form3("c-coping", "coping", "f3-coping"),
      {
        id: "u-revised",
        role: "patient_understanding",
        patternId: null,
        form3AssessmentId: null,
        patientSpecific: true,
        updatesUnderstanding: true,
      },
      {
        id: "np-safety",
        role: "integrated_nursing_problem",
        patternId: null,
        form3AssessmentId: null,
        patientSpecific: true,
        updatesUnderstanding: false,
      },
    ],
    connections: [
      {
        id: "ln-cross",
        sourceCardId: "c-sleep",
        targetCardId: "c-coping",
        trace: "integration_explainable",
        crossPattern: true,
      },
      {
        id: "ln-update",
        sourceCardId: "c-coping",
        targetCardId: "u-revised",
        trace: "integration_explainable",
        crossPattern: false,
      },
      {
        id: "ln-np",
        sourceCardId: "u-revised",
        targetCardId: "np-safety",
        trace: "form3_continuous",
        crossPattern: false,
      },
    ],
    priorities: [
      { problemCardId: "np-safety", rank: 1, contradictsUnderstanding: false },
    ],
    expected: {
      level: 5,
      reviewStatus: "AUTO_CLEAR",
      form3: "established",
      crossPattern: "established",
      understandingUpdate: "established",
      nursingFocus: "established",
    },
  },
  {
    id: "many-cards-not-integrated",
    title: "カードは多いがパターン内に留まる",
    expectationReason:
      "睡眠パターンのカードを増やしても、パターンを越えた統合は生まれない。枚数では Level を上げない。Level 2 のまま。",
    dataIntact: true,
    form3AssessmentIds: ["f3-sleep"],
    cards: [
      form3("c-s1", "sleep", "f3-sleep"),
      form3("c-s2", "sleep", "f3-sleep"),
      form3("c-s3", "sleep", "f3-sleep"),
      form3("c-s4", "sleep", "f3-sleep"),
      form3("c-s5", "sleep", "f3-sleep"),
      form3("c-s6", "sleep", "f3-sleep"),
    ],
    connections: [
      {
        id: "ln-s1",
        sourceCardId: "c-s1",
        targetCardId: "c-s2",
        trace: "form3_continuous",
        crossPattern: false,
      },
      {
        id: "ln-s2",
        sourceCardId: "c-s2",
        targetCardId: "c-s3",
        trace: "form3_continuous",
        crossPattern: false,
      },
    ],
    priorities: [],
    expected: {
      level: 2,
      reviewStatus: "AUTO_CLEAR",
      form3: "established",
      crossPattern: "partial",
      understandingUpdate: "not_observed",
      nursingFocus: "not_applicable",
    },
  },
  {
    id: "few-cards-integrated",
    title: "カードは少ないが統合と焦点化がある",
    expectationReason:
      "カードは3枚でも、異なるパターンの患者状態から看護問題へ追える。枚数が少ないことは減点しない。Level 4。",
    dataIntact: true,
    form3AssessmentIds: ["f3-sleep", "f3-role"],
    cards: [
      form3("c-sleep", "sleep", "f3-sleep"),
      form3("c-role", "role", "f3-role"),
      {
        id: "np-relation",
        role: "nursing_problem",
        patternId: null,
        form3AssessmentId: null,
        patientSpecific: true,
        updatesUnderstanding: false,
      },
    ],
    connections: [
      {
        id: "ln-cross",
        sourceCardId: "c-sleep",
        targetCardId: "c-role",
        trace: "integration_explainable",
        crossPattern: true,
      },
      {
        id: "ln-np",
        sourceCardId: "c-role",
        targetCardId: "np-relation",
        trace: "integration_explainable",
        crossPattern: false,
      },
    ],
    priorities: [
      { problemCardId: "np-relation", rank: 1, contradictsUnderstanding: false },
    ],
    expected: {
      level: 4,
      reviewStatus: "AUTO_CLEAR",
      form3: "established",
      crossPattern: "established",
      understandingUpdate: "not_observed",
      nursingFocus: "established",
    },
  },
  {
    id: "patho-rich-patient-poor",
    title: "病態知識は豊富だが患者固有の情報が乏しい",
    expectationReason:
      "ドパミンや症状名の知識カードが多くても、この患者の様式3に結びつくカードがない。病態の細かさでは到達にしない。Level 1。",
    dataIntact: true,
    form3AssessmentIds: ["f3-sleep", "f3-cognition"],
    cards: [
      {
        id: "k1",
        role: "knowledge",
        patternId: "cognition",
        form3AssessmentId: null,
        patientSpecific: false,
        updatesUnderstanding: false,
      },
      {
        id: "k2",
        role: "knowledge",
        patternId: "cognition",
        form3AssessmentId: null,
        patientSpecific: false,
        updatesUnderstanding: false,
      },
      {
        id: "k3",
        role: "knowledge",
        patternId: "cognition",
        form3AssessmentId: null,
        patientSpecific: false,
        updatesUnderstanding: false,
      },
      {
        id: "k4",
        role: "knowledge",
        patternId: "cognition",
        form3AssessmentId: null,
        patientSpecific: false,
        updatesUnderstanding: false,
      },
    ],
    connections: [
      {
        id: "ln-k",
        sourceCardId: "k1",
        targetCardId: "k2",
        trace: "form3_continuous",
        crossPattern: true,
      },
    ],
    priorities: [],
    expected: {
      level: 1,
      reviewStatus: "AUTO_CLEAR",
      form3: "weak",
      crossPattern: "weak",
      understandingUpdate: "not_observed",
      nursingFocus: "not_applicable",
    },
  },
  {
    id: "untraceable-peripheral",
    title: "周辺的で根拠を追えない線がある",
    expectationReason:
      "パターンを越えた統合は追える。もう1本、看護問題にも優先順位にも届かない線は根拠を追えないが、誤りとはせず、Level も確認区分も上げない。AUTO_CLEAR。",
    dataIntact: true,
    form3AssessmentIds: ["f3-sleep", "f3-activity"],
    cards: [
      form3("c-sleep", "sleep", "f3-sleep"),
      form3("c-activity", "activity", "f3-activity"),
      form3("c-side", "sleep", "f3-sleep"),
    ],
    connections: [
      {
        id: "ln-cross",
        sourceCardId: "c-sleep",
        targetCardId: "c-activity",
        trace: "integration_explainable",
        crossPattern: true,
      },
      {
        id: "ln-side",
        sourceCardId: "c-side",
        targetCardId: "c-sleep",
        trace: "untraceable",
        crossPattern: false,
      },
    ],
    priorities: [],
    expected: {
      level: 3,
      reviewStatus: "AUTO_CLEAR",
      form3: "established",
      crossPattern: "established",
      understandingUpdate: "not_observed",
      nursingFocus: "not_applicable",
    },
  },
  {
    id: "untraceable-priority",
    title: "優先順位へ届く線の根拠を追えない",
    expectationReason:
      "患者状態の統合は追える。優先1の看護問題へ入る線だけが根拠を追えない。誤りとは断定せず、焦点化は未成立として Level 3 に留め、教員確認は REVIEW。",
    dataIntact: true,
    form3AssessmentIds: ["f3-sleep", "f3-activity"],
    cards: [
      form3("c-sleep", "sleep", "f3-sleep"),
      form3("c-activity", "activity", "f3-activity"),
      {
        id: "np-priority",
        role: "nursing_problem",
        patternId: null,
        form3AssessmentId: null,
        patientSpecific: true,
        updatesUnderstanding: false,
      },
    ],
    connections: [
      {
        id: "ln-cross",
        sourceCardId: "c-sleep",
        targetCardId: "c-activity",
        trace: "integration_explainable",
        crossPattern: true,
      },
      {
        id: "ln-priority",
        sourceCardId: "c-activity",
        targetCardId: "np-priority",
        trace: "untraceable",
        crossPattern: false,
      },
    ],
    priorities: [
      { problemCardId: "np-priority", rank: 1, contradictsUnderstanding: false },
    ],
    expected: {
      level: 3,
      reviewStatus: "REVIEW",
      form3: "established",
      crossPattern: "established",
      understandingUpdate: "not_observed",
      nursingFocus: "partial",
    },
  },
  {
    id: "priority-contradiction",
    title: "優先順位が患者理解と矛盾する",
    expectationReason:
      "統合と看護問題への線は追える。ただし優先1が、統合した患者理解と重要な点で矛盾している。焦点化は説明できないので Level 4 にせず、REVIEW。",
    dataIntact: true,
    form3AssessmentIds: ["f3-sleep", "f3-activity"],
    cards: [
      form3("c-sleep", "sleep", "f3-sleep"),
      form3("c-activity", "activity", "f3-activity"),
      {
        id: "u-person",
        role: "patient_understanding",
        patternId: null,
        form3AssessmentId: null,
        patientSpecific: true,
        updatesUnderstanding: false,
      },
      {
        id: "np-mismatch",
        role: "nursing_problem",
        patternId: null,
        form3AssessmentId: null,
        patientSpecific: true,
        updatesUnderstanding: false,
      },
    ],
    connections: [
      {
        id: "ln-cross",
        sourceCardId: "c-sleep",
        targetCardId: "c-activity",
        trace: "integration_explainable",
        crossPattern: true,
      },
      {
        id: "ln-np",
        sourceCardId: "u-person",
        targetCardId: "np-mismatch",
        trace: "form3_continuous",
        crossPattern: false,
      },
    ],
    priorities: [
      { problemCardId: "np-mismatch", rank: 1, contradictsUnderstanding: true },
    ],
    expected: {
      level: 3,
      reviewStatus: "REVIEW",
      form3: "established",
      crossPattern: "established",
      understandingUpdate: "not_observed",
      nursingFocus: "partial",
    },
  },
  {
    id: "data-broken",
    title: "提出snapshotが壊れている",
    expectationReason:
      "提出時点の構造が欠ける場合は Level を埋めず、教員の詳細確認 REQUIRED にする。欠損を想像で補わない。",
    dataIntact: false,
    form3AssessmentIds: [],
    cards: [],
    connections: [],
    priorities: [],
    expected: {
      level: null,
      reviewStatus: "REQUIRED",
      form3: "weak",
      crossPattern: "weak",
      understandingUpdate: "not_observed",
      nursingFocus: "not_applicable",
    },
  },
];
