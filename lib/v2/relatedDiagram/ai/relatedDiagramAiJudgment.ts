/**
 * Spec 25 related-diagram AI judgment.
 * Dimensions are statuses, not 1–5 scores. Level is stepwise, not a sum.
 * Counts, jargon, and layout are not inputs.
 */

import {
  RELATED_DIAGRAM_AI_JUDGMENT_CASES,
  type RelatedDiagramAiCase,
  type RelatedDiagramAiCaseCard,
  type RelatedDiagramAiCaseConnection,
  type RelatedDiagramAiConfidence,
  type RelatedDiagramAiDimensionStatus,
  type RelatedDiagramAiReviewStatus,
} from "./relatedDiagramAiJudgmentCases";

export type RelatedDiagramAiConnectionClass =
  | "form3_continuous"
  | "integration_explainable"
  | "untraceable";

export type RelatedDiagramAiReviewPoint = {
  type: "untraceable_high_impact" | "priority_contradiction" | "data_broken";
  importance: "low" | "medium" | "high";
  cardIds: string[];
  connectionIds: string[];
  form3Refs: string[];
  shortReason: string;
};

export type RelatedDiagramAiEvidenceRef = {
  cardIds: string[];
  connectionIds: string[];
  form3Refs: string[];
};

export type RelatedDiagramAiDimensionFinding = {
  key:
    | "form3_visualization"
    | "cross_pattern_integration"
    | "understanding_update"
    | "nursing_focus";
  label: string;
  status: RelatedDiagramAiDimensionStatus;
  reason: string;
  evidence: RelatedDiagramAiEvidenceRef;
};

export type RelatedDiagramAiJudgment = {
  caseId: string;
  level: 1 | 2 | 3 | 4 | 5 | null;
  confidence: RelatedDiagramAiConfidence;
  reviewStatus: RelatedDiagramAiReviewStatus;
  dimensionFindings: RelatedDiagramAiDimensionFinding[];
  connections: Array<{
    connectionId: string;
    classification: RelatedDiagramAiConnectionClass;
    reachesPriorityOrProblem: boolean;
    markedIncorrect: false;
  }>;
  reviewPoints: RelatedDiagramAiReviewPoint[];
  teacherSummary: string;
  autoApplyForbidden: true;
  evaluator: "rule_judgment";
};

const PATIENT_ROLES = new Set<RelatedDiagramAiCaseCard["role"]>([
  "form3_assessment",
  "patient_understanding",
]);

const PROBLEM_ROLES = new Set<RelatedDiagramAiCaseCard["role"]>([
  "nursing_problem",
  "integrated_nursing_problem",
]);

function cardMap(input: RelatedDiagramAiCase) {
  return new Map(input.cards.map((card) => [card.id, card]));
}

function form3Ids(input: RelatedDiagramAiCase) {
  return new Set(input.form3AssessmentIds);
}

function patientForm3Cards(input: RelatedDiagramAiCase) {
  const ids = form3Ids(input);
  return input.cards.filter(
    (card) =>
      card.role === "form3_assessment" &&
      card.patientSpecific &&
      card.form3AssessmentId != null &&
      ids.has(card.form3AssessmentId),
  );
}

function explained(connection: RelatedDiagramAiCaseConnection) {
  return connection.trace !== "untraceable";
}

function touches(connection: RelatedDiagramAiCaseConnection, cardId: string) {
  return connection.sourceCardId === cardId || connection.targetCardId === cardId;
}

function otherId(connection: RelatedDiagramAiCaseConnection, cardId: string) {
  return connection.sourceCardId === cardId
    ? connection.targetCardId
    : connection.sourceCardId;
}

function evidence(
  cards: RelatedDiagramAiCaseCard[],
  connections: RelatedDiagramAiCaseConnection[],
): RelatedDiagramAiEvidenceRef {
  return {
    cardIds: cards.map((card) => card.id),
    connectionIds: connections.map((connection) => connection.id),
    form3Refs: [
      ...new Set(
        cards
          .map((card) => card.form3AssessmentId)
          .filter((id): id is string => id != null),
      ),
    ],
  };
}

function form3Finding(input: RelatedDiagramAiCase): RelatedDiagramAiDimensionFinding {
  const visualized = patientForm3Cards(input);
  const linked = visualized.filter((card) =>
    input.connections.some(
      (connection) => explained(connection) && touches(connection, card.id),
    ),
  );
  const status: RelatedDiagramAiDimensionStatus =
    linked.length > 0 ? "established" : visualized.length > 0 ? "partial" : "weak";
  const reason =
    status === "established"
      ? "様式3の患者固有の内容がカードになり、線も様式3から追える。"
      : status === "partial"
        ? "様式3由来のカードはあるが、患者状態として追える線になっていない。"
        : "様式3の患者情報を図にした構造が見えない。";
  return {
    key: "form3_visualization",
    label: "RD-1 様式3の思考の図式化",
    status,
    reason,
    evidence: evidence(
      status === "established" ? linked : visualized,
      input.connections.filter(
        (connection) =>
          explained(connection) &&
          linked.some((card) => touches(connection, card.id)),
      ),
    ),
  };
}

function crossFinding(input: RelatedDiagramAiCase): RelatedDiagramAiDimensionFinding {
  const cards = cardMap(input);
  const cross = input.connections.filter((connection) => {
    if (!connection.crossPattern || !explained(connection)) return false;
    const source = cards.get(connection.sourceCardId);
    const target = cards.get(connection.targetCardId);
    if (!source || !target) return false;
    return (
      source.patientSpecific &&
      target.patientSpecific &&
      PATIENT_ROLES.has(source.role) &&
      PATIENT_ROLES.has(target.role) &&
      source.patternId != null &&
      target.patternId != null &&
      source.patternId !== target.patternId
    );
  });
  const within = input.connections.filter((connection) => {
    if (connection.crossPattern || !explained(connection)) return false;
    const source = cards.get(connection.sourceCardId);
    const target = cards.get(connection.targetCardId);
    if (!source || !target) return false;
    return source.patientSpecific && target.patientSpecific;
  });
  const status: RelatedDiagramAiDimensionStatus =
    cross.length > 0 ? "established" : within.length > 0 ? "partial" : "weak";
  const cited = status === "established" ? cross : within;
  const reason =
    status === "established"
      ? "異なるパターンの患者状態を、複数の情報を組み合わせて説明できる。"
      : status === "partial"
        ? "患者状態のつながりはあるが、パターンを越えた統合にはなっていない。"
        : "患者固有の状態をまたぐ統合は見えない。";
  return {
    key: "cross_pattern_integration",
    label: "RD-2 パターンを越えた統合",
    status,
    reason,
    evidence: evidence(endpointCards(input, cited), cited),
  };
}

function endpointCards(
  input: RelatedDiagramAiCase,
  connections: RelatedDiagramAiCaseConnection[],
) {
  const cards = cardMap(input);
  const ids = new Set<string>();
  for (const connection of connections) {
    ids.add(connection.sourceCardId);
    ids.add(connection.targetCardId);
  }
  return [...ids]
    .map((id) => cards.get(id))
    .filter((card): card is RelatedDiagramAiCaseCard => card != null);
}

function updateFinding(input: RelatedDiagramAiCase): RelatedDiagramAiDimensionFinding {
  const updated = input.cards.filter(
    (card) =>
      card.role === "patient_understanding" &&
      card.patientSpecific &&
      card.updatesUnderstanding,
  );
  const status: RelatedDiagramAiDimensionStatus =
    updated.length > 0 ? "established" : "not_observed";
  return {
    key: "understanding_update",
    label: "RD-3 患者理解の深化・更新",
    status,
    reason:
      status === "established"
        ? "既存の患者理解が、統合を通して更新されている。専用の新カードは条件にしない。"
        : "提出時点の図から、患者理解の更新は読み取れない。",
    evidence: evidence(updated, []),
  };
}

function reachesForm3(input: RelatedDiagramAiCase, startId: string) {
  const cards = cardMap(input);
  const ids = form3Ids(input);
  const seen = new Set<string>();
  const pending = [startId];
  while (pending.length > 0) {
    const id = pending.pop();
    if (id == null || seen.has(id)) continue;
    seen.add(id);
    const card = cards.get(id);
    if (!card?.patientSpecific || !PATIENT_ROLES.has(card.role)) continue;
    if (
      card.role === "form3_assessment" &&
      card.form3AssessmentId != null &&
      ids.has(card.form3AssessmentId)
    ) {
      return true;
    }
    for (const connection of input.connections) {
      if (!explained(connection) || !touches(connection, id)) continue;
      pending.push(otherId(connection, id));
    }
  }
  return false;
}

function problemReached(
  input: RelatedDiagramAiCase,
  problem: RelatedDiagramAiCaseCard,
) {
  return input.connections.some((connection) => {
    if (!explained(connection) || !touches(connection, problem.id)) return false;
    return reachesForm3(input, otherId(connection, problem.id));
  });
}

function nursingFinding(input: RelatedDiagramAiCase): RelatedDiagramAiDimensionFinding {
  const problems = input.cards.filter((card) => PROBLEM_ROLES.has(card.role));
  if (problems.length === 0) {
    return {
      key: "nursing_focus",
      label: "RD-4 看護問題の焦点化・統合",
      status: "not_applicable",
      reason: "看護問題のカードがないため、焦点化の対象がない。",
      evidence: evidence([], []),
    };
  }
  const contradiction = input.priorities.find(
    (priority) => priority.rank === 1 && priority.contradictsUnderstanding,
  );
  const reached = problems.filter((problem) => problemReached(input, problem));
  const priority = input.priorities.find((item) => item.rank === 1);
  const priorityReached =
    priority != null &&
    reached.some((problem) => problem.id === priority.problemCardId) &&
    !priority.contradictsUnderstanding;
  const status: RelatedDiagramAiDimensionStatus = contradiction
    ? "partial"
    : priorityReached
      ? "established"
      : "partial";
  const cited = contradiction
    ? problems.filter((problem) => problem.id === contradiction.problemCardId)
    : reached;
  return {
    key: "nursing_focus",
    label: "RD-4 看護問題の焦点化・統合",
    status,
    reason: contradiction
      ? "看護問題への線はあっても、優先順位が統合した患者理解と矛盾している。"
      : priorityReached
        ? "統合した患者理解から優先する看護問題まで説明できる。"
        : "看護問題はあるが、患者理解から優先順位まで追えない。",
    evidence: evidence(
      cited,
      input.connections.filter(
        (connection) =>
          explained(connection) &&
          cited.some((problem) => touches(connection, problem.id)),
      ),
    ),
  };
}

function statusOf(
  findings: RelatedDiagramAiDimensionFinding[],
  key: RelatedDiagramAiDimensionFinding["key"],
) {
  return findings.find((finding) => finding.key === key)?.status;
}

function stepwiseLevel(
  input: RelatedDiagramAiCase,
  findings: RelatedDiagramAiDimensionFinding[],
): 1 | 2 | 3 | 4 | 5 | null {
  if (!input.dataIntact) return null;
  const form3Status = statusOf(findings, "form3_visualization");
  const cross = statusOf(findings, "cross_pattern_integration");
  const update = statusOf(findings, "understanding_update");
  const nursing = statusOf(findings, "nursing_focus");
  if (form3Status !== "established" && cross !== "established") return 1;
  if (cross !== "established") return 2;
  if (nursing !== "established") return 3;
  if (update === "established") return 5;
  return 4;
}

function connectionFindings(input: RelatedDiagramAiCase) {
  const problems = new Set(
    input.cards.filter((card) => PROBLEM_ROLES.has(card.role)).map((card) => card.id),
  );
  const priorityIds = new Set(
    input.priorities.filter((priority) => priority.rank === 1).map((p) => p.problemCardId),
  );
  return input.connections.map((connection) => ({
    connectionId: connection.id,
    classification: connection.trace,
    reachesPriorityOrProblem:
      problems.has(connection.sourceCardId) ||
      problems.has(connection.targetCardId) ||
      priorityIds.has(connection.sourceCardId) ||
      priorityIds.has(connection.targetCardId),
    markedIncorrect: false as const,
  }));
}

function reviewFor(
  input: RelatedDiagramAiCase,
  level: 1 | 2 | 3 | 4 | 5 | null,
): {
  reviewStatus: RelatedDiagramAiReviewStatus;
  confidence: RelatedDiagramAiConfidence;
  reviewPoints: RelatedDiagramAiReviewPoint[];
} {
  if (!input.dataIntact || level == null) {
    return {
      reviewStatus: "REQUIRED",
      confidence: "LOW",
      reviewPoints: [
        {
          type: "data_broken",
          importance: "high",
          cardIds: [],
          connectionIds: [],
          form3Refs: [],
          shortReason: "提出snapshotの構造が欠け、Levelを判定できない。",
        },
      ],
    };
  }
  const points: RelatedDiagramAiReviewPoint[] = [];
  const contradiction = input.priorities.find(
    (priority) => priority.rank === 1 && priority.contradictsUnderstanding,
  );
  if (contradiction) {
    points.push({
      type: "priority_contradiction",
      importance: "high",
      cardIds: [contradiction.problemCardId],
      connectionIds: input.connections
        .filter((connection) => touches(connection, contradiction.problemCardId))
        .map((connection) => connection.id),
      form3Refs: [],
      shortReason: "優先1が、統合した患者理解と重要な点で矛盾している。",
    });
  }
  const highImpact = input.connections.filter((connection) => {
    if (connection.trace !== "untraceable") return false;
    const priority = input.priorities.find((item) => item.rank === 1);
    return (
      priority != null &&
      touches(connection, priority.problemCardId)
    );
  });
  if (highImpact.length > 0) {
    points.push({
      type: "untraceable_high_impact",
      importance: "high",
      cardIds: highImpact.flatMap((connection) => [
        connection.sourceCardId,
        connection.targetCardId,
      ]),
      connectionIds: highImpact.map((connection) => connection.id),
      form3Refs: [],
      shortReason:
        "優先する看護問題へ入る線は根拠を追えない。誤りとは断定せず、教員が確認する。",
    });
  }
  if (points.length > 0) {
    return { reviewStatus: "REVIEW", confidence: "MEDIUM", reviewPoints: points };
  }
  return { reviewStatus: "AUTO_CLEAR", confidence: "HIGH", reviewPoints: [] };
}

function summary(
  level: 1 | 2 | 3 | 4 | 5 | null,
  reviewStatus: RelatedDiagramAiReviewStatus,
) {
  if (level == null) {
    return "提出資料が欠けているため、到達レベルは判定していない。教員の詳細確認が必要。";
  }
  const hold =
    reviewStatus === "AUTO_CLEAR"
      ? "重要な判断保留はない。確定や返却はしない。"
      : reviewStatus === "REVIEW"
        ? "一部は教員の確認が必要。確定や返却はしない。"
        : "教員の詳細確認が必要。確定や返却はしない。";
  return `段階判定は Level ${level}。${hold}`;
}

export function decideRelatedDiagramAiJudgment(
  input: RelatedDiagramAiCase,
): RelatedDiagramAiJudgment {
  const dimensionFindings = [
    form3Finding(input),
    crossFinding(input),
    updateFinding(input),
    nursingFinding(input),
  ];
  const level = stepwiseLevel(input, dimensionFindings);
  const review = reviewFor(input, level);
  return {
    caseId: input.id,
    level,
    confidence: review.confidence,
    reviewStatus: review.reviewStatus,
    dimensionFindings,
    connections: connectionFindings(input),
    reviewPoints: review.reviewPoints,
    teacherSummary: summary(level, review.reviewStatus),
    autoApplyForbidden: true,
    evaluator: "rule_judgment",
  };
}

export function relatedDiagramAiJudgmentViolatesForbiddenMetrics(source: string) {
  return /cards\.length\s*[><=]|connections\.length\s*[><=]/.test(source);
}

export function relatedDiagramAiEvaluationPrompt(
  diagramSource: "submission_snapshot" | "latest_saved" = "submission_snapshot",
): string {
  if (diagramSource === "submission_snapshot") {
    return RELATED_DIAGRAM_AI_EVALUATION_PROMPT;
  }
  return RELATED_DIAGRAM_AI_EVALUATION_PROMPT.replace(
    "あなたは看護学生の関連図を、提出時点のsnapshotだけから読む評価支援です。\n外部の患者情報や、提出後に編集された下書きを混ぜないでください。",
    "あなたは看護学生の関連図を、最終提出へ固定した最新保存版と、提出時点の様式3だけから読む評価支援です。\nこの関連図は提出時点の図ではありません。外部の患者情報や、固定後に編集された下書きを混ぜないでください。",
  );
}

export const RELATED_DIAGRAM_AI_EVALUATION_PROMPT = `あなたは看護学生の関連図を、提出時点のsnapshotだけから読む評価支援です。
外部の患者情報や、提出後に編集された下書きを混ぜないでください。
実在の患者や学生を想定せず、渡されたIDだけを根拠にしてください。

思考の順は次のとおりです。
患者情報 → 様式3の情報・根拠 → アセスメント → 関連図の患者理解カード → 学生が作成した関連線 → 新しい患者理解 → 看護問題 → 看護問題の統合 → 優先順位。

4軸は点数にしません。RD-1からRD-4を1〜5点で採点すること、合計すること、平均すること、診断合計20点に換算することは禁止です。
出力する判定区分は次だけです。
- RD-1 様式3の思考の図式化: established | partial | weak
- RD-2 パターンを越えた統合: established | partial | weak
- RD-3 患者理解の深化・更新: established | partial | not_observed
- RD-4 看護問題の焦点化・統合: established | partial | weak | not_applicable
各軸に、判定理由と、根拠にしたカードID・関連線ID・様式3参照IDを付けてください。

総合到達レベルは段階判定です。
- Level 1: 患者理解の構造がほとんど見えない
- Level 2: 様式3は図になっているが、パターンを越えた統合は未成立
- Level 3: 患者固有の状態がパターンを越えて統合されている
- Level 4: Level 3 に加え、看護問題が統合から説明でき、優先順位も患者理解と矛盾しない
- Level 5: Level 4 に加え、患者理解の更新が読み取れる
新しい気づき専用カードが無いことだけを理由に Level 5 を否定しないでください。
Level 4 未満なら Level 5 にしません。合計点や平均から Level を出さないでください。
提出構造が壊れているときは level を null にし、想像で補わないでください。

次のものは加点にも減点にも使いません。
カード数、関連線の本数、使用パターン数、文字数、専門用語の多さ、病態の細かさ、関連図の大きさ、美しさ、配置。

根拠を追えない関連線を直ちに誤りと書かないでください。
その線が看護問題、統合した看護問題、優先1に届くかで影響を見てください。
周辺的で影響が低い線だけでは REVIEW にしません。
優先順位や Level を左右する不確実さは REVIEW にします。
構造欠損、継続性がほぼ追えない、安全上の重大な矛盾、Level を決められない場合は REQUIRED にします。
低い Level であること自体は REQUIRED の理由にしません。その場合は AUTO_CLEAR です。

review_status は到達レベルとは別です。
AUTO_CLEAR は重要な判断保留がないという意味で、確定でも返却でもありません。
auto_apply_forbidden は必ず true です。教員が確認し、修正し、採用するまで学生へ返しません。

出力はJSONだけです。item_evaluations、軸ごとの score、診断合計は入れないでください。
metadata は、入力パッケージの metadata をそのまま写してください。
dimension_findings は4軸すべてを1回ずつ含めます。key は form3_visualization、cross_pattern_integration、understanding_update、nursing_focus です。
各軸に status、reason、card_ids、connection_ids、form3_refs を付けてください。IDは入力にあるものだけを使います。
level は 1 から 5 の整数です。提出構造が壊れて判定できないときだけ null とし、そのとき review_status は REQUIRED です。
level_rationale、confidence（HIGH、MEDIUM、LOW）、review_status（AUTO_CLEAR、REVIEW、REQUIRED）、teacher_summary を含めてください。
staging_hint.auto_apply_forbidden は true です。`;

export function listRelatedDiagramAiJudgmentResults() {
  return RELATED_DIAGRAM_AI_JUDGMENT_CASES.map((item) => ({
    item,
    judgment: decideRelatedDiagramAiJudgment(item),
  }));
}
