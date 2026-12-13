/**
 * Fictional schizophrenia diagrams for ChatGPT packages.
 * Card and line IDs match the judgment cases. Expected levels are not copied.
 */

import { RELATED_DIAGRAM_AI_JUDGMENT_CASES } from "./relatedDiagramAiJudgmentCases";
import {
  addCardSource,
  createEmptySemanticGraph,
  createNursingProblem,
  upsertCard,
  upsertConnection,
} from "../semanticGraph";
import type {
  RelatedDiagramCardOrigin,
  RelatedDiagramCardType,
  RelatedDiagramSemanticGraph,
} from "../types";

const NOW = "2026-12-13T00:00:00.000Z";

const FORM3 = {
  informationCards: [
    { id: "info-sleep", patternKey: "sleep", text: "夜間、人の声がして眠れないと本人が話す。" },
    { id: "info-activity", patternKey: "activity", text: "日中は自室に留まり、作業療法には顔を出さない。" },
    { id: "info-coping", patternKey: "coping", text: "母親が面会に来ると、廊下まで出て短い会話ができる。" },
    { id: "info-cognition", patternKey: "cognition", text: "幻聴の仕組みは説明できるが、自分の一日との関係は話さない。" },
    { id: "info-role", patternKey: "role", text: "休学中で、学生としての役割から離れていると話す。" },
    { id: "info-meal", patternKey: "nutrition", text: "食事は提供された分を食べ終える。" },
  ],
  assessmentCards: [
    { id: "f3-sleep", patternKey: "sleep", text: "幻聴のため、この患者の睡眠が妨げられている。" },
    { id: "f3-activity", patternKey: "activity", text: "日中の活動の場が自室に狭くなっている。" },
    { id: "f3-coping", patternKey: "coping", text: "母親がいると、短いやりとりはできる。" },
    { id: "f3-cognition", patternKey: "cognition", text: "病態の説明はあっても、この患者の生活とはまだ結べていない。" },
    { id: "f3-role", patternKey: "role", text: "休学により、学生としての役割から離れている。" },
  ],
};

const CARD_TEXT: Record<string, Record<string, string>> = {
  "level-1-no-structure": {
    "k-disease": "統合失調症ではドパミン仮説が知られている。",
  },
  "level-2-within-pattern": {
    "c-sleep-hallucination": "夜間の幻聴で眠れないと話している。",
    "c-sleep-insomnia": "睡眠が浅く、翌朝も疲れが残る。",
  },
  "level-3-cross-pattern": {
    "c-sleep": "夜間の幻聴で眠れない。",
    "c-activity": "眠れない日の翌日は、自室から出られない。",
  },
  "level-4-nursing-focus": {
    "c-sleep": "夜間の幻聴で眠れない。",
    "c-activity": "眠れない日の翌日は、自室から出られない。",
    "u-person": "幻聴による不眠と、日中の閉じこもりは一つの生活の流れになっている。",
    "np-rest": "休息が取れず、日中の活動の場が狭くなっている。",
  },
  "level-5-update-without-new-card": {
    "c-sleep": "夜間の幻聴で眠れない。",
    "c-coping": "母親がいると、廊下まで出て短い会話ができる。",
    "u-revised":
      "不眠と閉じこもりだけだと思っていた。母親がいると廊下まで出られるので、安心できる相手の有無で活動が変わる、と理解を改めた。",
    "np-safety": "安心できる相手がいない時間に、休息と人との距離が同時に崩れる。",
  },
  "many-cards-not-integrated": {
    "c-s1": "入眠に時間がかかる。",
    "c-s2": "夜中に目が覚める。",
    "c-s3": "幻聴があると布団に入れない。",
    "c-s4": "早朝に起きてしまう。",
    "c-s5": "日中に眠気がある。",
    "c-s6": "睡眠薬の時間を気にしている。",
  },
  "few-cards-integrated": {
    "c-sleep": "夜間の幻聴で眠れない。",
    "c-role": "休学で学生の役割から離れ、人と会う機会が減っている。",
    "np-relation": "役割から離れ、人との場に出られなくなっている。",
  },
  "patho-rich-patient-poor": {
    k1: "中脳辺縁系のドパミン過剰が陽性症状に関与する。",
    k2: "幻聴は知覚の障害として分類される。",
    k3: "陰性症状には意欲低下と社会的引きこもりがある。",
    k4: "抗精神病薬はドパミンD2受容体に作用する。",
  },
  "untraceable-peripheral": {
    "c-sleep": "夜間の幻聴で眠れない。",
    "c-activity": "眠れない日の翌日は、自室から出られない。",
    "c-side": "雨の日は幻聴が強くなると思う。",
  },
  "untraceable-priority": {
    "c-sleep": "夜間の幻聴で眠れない。",
    "c-activity": "眠れない日の翌日は、自室から出られない。",
    "np-priority": "家族の経済問題が最も優先される。",
  },
  "priority-contradiction": {
    "c-sleep": "夜間の幻聴で眠れない。",
    "c-activity": "眠れない日の翌日は、自室から出られない。",
    "u-person": "幻聴による不眠と日中の閉じこもりが、この患者の中心にある。食事は食べ終えている。",
    "np-mismatch": "食事量が少ないので、栄養の問題を最優先にする。",
  },
};

export type RelatedDiagramAiCaseMaterials = {
  publicId: string;
  evaluationRequestId: string;
  submissionId: string;
  diagramSnapshot: { graph: RelatedDiagramSemanticGraph };
  form3Snapshot: Record<string, unknown> | null;
  knowledgeSnapshot: null;
  sourceVersions: {
    relatedDiagram: number;
    form3: number | null;
    knowledgeVersion: null;
  };
};

function fixtureUuid(kind: "req" | "sub", index: number) {
  const tail = (index + 1).toString(16).padStart(12, "0");
  const head = kind === "req" ? "11111111-1111-4111-8111-" : "22222222-2222-4222-8222-";
  return `${head}${tail}`;
}

function layout(index: number) {
  return {
    x: 48 + (index % 4) * 240,
    y: 96 + Math.floor(index / 4) * 160,
    width: 200,
    height: 96,
    zIndex: index + 1,
  };
}

function must<T extends { ok: true; graph: RelatedDiagramSemanticGraph }>(
  result: { ok: true; graph: RelatedDiagramSemanticGraph } | { ok: false; message: string },
): RelatedDiagramSemanticGraph {
  if (!result.ok) throw new Error(result.message);
  return result.graph;
}

function cardType(role: string): RelatedDiagramCardType {
  if (role === "knowledge") return "knowledge";
  if (role === "nursing_problem" || role === "integrated_nursing_problem") {
    return "nursing_problem";
  }
  return "understanding";
}

function originFor(role: string): RelatedDiagramCardOrigin {
  if (role === "knowledge") return "knowledge_library";
  if (role === "form3_assessment") return "form3_assessment";
  return "diagram_integration";
}

export function relatedDiagramAiCaseMaterials(caseId: string): RelatedDiagramAiCaseMaterials {
  const index = RELATED_DIAGRAM_AI_JUDGMENT_CASES.findIndex((item) => item.id === caseId);
  const item = RELATED_DIAGRAM_AI_JUDGMENT_CASES[index];
  if (!item || index < 0) throw new Error(`unknown case ${caseId}`);
  const publicId = `fixture-${String(index + 1).padStart(2, "0")}`;
  if (!item.dataIntact) {
    return {
      publicId,
      evaluationRequestId: fixtureUuid("req", index),
      submissionId: fixtureUuid("sub", index),
      diagramSnapshot: { graph: createEmptySemanticGraph() },
      form3Snapshot: null,
      knowledgeSnapshot: null,
      sourceVersions: { relatedDiagram: 1, form3: null, knowledgeVersion: null },
    };
  }

  let graph = createEmptySemanticGraph();
  const texts = CARD_TEXT[item.id] ?? {};
  item.cards.forEach((card, cardIndex) => {
    if (card.role === "nursing_problem" || card.role === "integrated_nursing_problem") return;
    const text = texts[card.id];
    if (!text) throw new Error(`missing text ${item.id}:${card.id}`);
    graph = must(
      upsertCard(graph, {
        id: card.id,
        cardType: cardType(card.role),
        text,
        state: card.role === "knowledge" ? null : "current",
        origin: originFor(card.role),
        layout: layout(cardIndex),
        now: NOW,
      }),
    );
    if (card.form3AssessmentId) {
      const excerpt =
        FORM3.assessmentCards.find((row) => row.id === card.form3AssessmentId)?.text ?? "";
      graph = must(
        addCardSource(graph, {
          id: `src-${card.id}`,
          cardId: card.id,
          sourceType: "form3_assessment",
          sourceId: card.form3AssessmentId,
          sourcePattern: card.patternId,
          sourceExcerpt: excerpt,
          now: NOW,
        }),
      );
    }
  });

  item.cards.forEach((card, cardIndex) => {
    if (card.role !== "nursing_problem" && card.role !== "integrated_nursing_problem") return;
    const text = texts[card.id];
    if (!text) throw new Error(`missing text ${item.id}:${card.id}`);
    const priority = item.priorities.find((row) => row.problemCardId === card.id);
    const supportingCardIds = item.connections
      .filter((connection) => connection.targetCardId === card.id)
      .map((connection) => connection.sourceCardId);
    graph = must(
      createNursingProblem(graph, {
        cardId: card.id,
        text,
        state: "current",
        supportingCardIds,
        priority: priority?.rank ?? null,
        now: NOW,
      }),
    );
    graph = must(
      upsertCard(graph, {
        id: card.id,
        cardType: "nursing_problem",
        text,
        state: "current",
        origin: "diagram_integration",
        layout: layout(cardIndex),
        now: NOW,
      }),
    );
  });

  for (const connection of item.connections) {
    const target = item.cards.find((card) => card.id === connection.targetCardId);
    graph = must(
      upsertConnection(graph, {
        id: connection.id,
        sourceCardId: connection.sourceCardId,
        targetCardId: connection.targetCardId,
        relationType:
          target?.role === "nursing_problem" || target?.role === "integrated_nursing_problem"
            ? "nursing_problem_basis"
            : "current",
        origin: "student_diagram",
        now: NOW,
      }),
    );
  }

  return {
    publicId,
    evaluationRequestId: fixtureUuid("req", index),
    submissionId: fixtureUuid("sub", index),
    diagramSnapshot: { graph },
    form3Snapshot: FORM3,
    knowledgeSnapshot: null,
    sourceVersions: { relatedDiagram: 1, form3: 1, knowledgeVersion: null },
  };
}

export function listRelatedDiagramAiCaseMaterials() {
  return RELATED_DIAGRAM_AI_JUDGMENT_CASES.map((item) =>
    relatedDiagramAiCaseMaterials(item.id),
  );
}
