/**
 * Pre-submit warnings from docs/24 §17.4.
 * These are warnings only — they must not become new submit-blocking rules.
 */
import { A3_HEIGHT_PX, A3_WIDTH_PX } from "./a3Canvas";

export const RELATED_DIAGRAM_SUBMIT_WARNING_CODES = [
  "card_outside_a3",
  "empty_card_text",
  "incomplete_connection",
  "untitled_nursing_problem",
] as const;

export type RelatedDiagramSubmitWarningCode =
  (typeof RELATED_DIAGRAM_SUBMIT_WARNING_CODES)[number];

export type RelatedDiagramSubmitWarning = {
  code: RelatedDiagramSubmitWarningCode;
  message: string;
  count: number;
};

type LooseCard = {
  id?: unknown;
  cardType?: unknown;
  text?: unknown;
  layout?: { x?: unknown; y?: unknown; width?: unknown; height?: unknown };
};

type LooseConnection = {
  sourceCardId?: unknown;
  targetCardId?: unknown;
  relationType?: unknown;
};

export type RelatedDiagramSubmitWarningGraph = {
  cards?: LooseCard[];
  connections?: LooseConnection[];
};

const WARNING_COPY: Record<RelatedDiagramSubmitWarningCode, string> = {
  card_outside_a3: "A3印刷範囲の外にあるカードがあります。提出はできます。",
  empty_card_text: "本文が空のカードがあります。提出はできます。",
  incomplete_connection:
    "端点が欠けている、または種類が未設定の線があります。提出はできます。",
  untitled_nursing_problem:
    "名称が未入力の看護問題カードがあります。提出はできます。",
};

function isInsideA3(layout: LooseCard["layout"]): boolean {
  const x = typeof layout?.x === "number" ? layout.x : 0;
  const y = typeof layout?.y === "number" ? layout.y : 0;
  const width = typeof layout?.width === "number" ? layout.width : 0;
  const height = typeof layout?.height === "number" ? layout.height : 0;
  return (
    x >= 0 &&
    y >= 0 &&
    x + width <= A3_WIDTH_PX &&
    y + height <= A3_HEIGHT_PX
  );
}

export function collectRelatedDiagramSubmitWarnings(
  graph: unknown,
): RelatedDiagramSubmitWarning[] {
  const obj =
    graph && typeof graph === "object"
      ? (graph as RelatedDiagramSubmitWarningGraph)
      : undefined;
  const cards = Array.isArray(obj?.cards) ? obj.cards : [];
  const connections = Array.isArray(obj?.connections) ? obj.connections : [];
  const cardIds = new Set(
    cards
      .map((c) => (typeof c.id === "string" ? c.id : ""))
      .filter((id) => id.length > 0),
  );

  let outsideA3 = 0;
  let emptyText = 0;
  let untitledNp = 0;
  for (const card of cards) {
    if (!isInsideA3(card.layout)) outsideA3 += 1;
    const text = typeof card.text === "string" ? card.text.trim() : "";
    if (!text) emptyText += 1;
    if (card.cardType === "nursing_problem" && !text) untitledNp += 1;
  }

  let incomplete = 0;
  for (const conn of connections) {
    const source =
      typeof conn.sourceCardId === "string" ? conn.sourceCardId : "";
    const target =
      typeof conn.targetCardId === "string" ? conn.targetCardId : "";
    const relation =
      typeof conn.relationType === "string" ? conn.relationType.trim() : "";
    if (!source || !target || !cardIds.has(source) || !cardIds.has(target) || !relation) {
      incomplete += 1;
    }
  }

  const out: RelatedDiagramSubmitWarning[] = [];
  const push = (code: RelatedDiagramSubmitWarningCode, count: number) => {
    if (count <= 0) return;
    out.push({ code, count, message: WARNING_COPY[code] });
  };
  push("card_outside_a3", outsideA3);
  push("empty_card_text", emptyText);
  push("incomplete_connection", incomplete);
  push("untitled_nursing_problem", untitledNp);
  return out;
}

export function relatedDiagramSubmitWarningsBlockSubmit(
  _warnings: RelatedDiagramSubmitWarning[],
): boolean {
  return false;
}
