/**
 * Form3 印刷／プレビュー用テキスト合成。
 * 正本は Information / Assessment カード。Final 2欄は使わない。
 * Evidence 本文は Assessment へ重複挿入しない。
 */

import { FORM3_PATTERN_KEYS, type Form3PatternKey } from "@/lib/form3/form3Types";
import type {
  Form3AssessmentCardV2,
  Form3DataV2,
  Form3InformationCardV2,
} from "@/lib/form3/v2/form3V2Types";

const KNOWN_PATTERN_KEYS = new Set<string>(FORM3_PATTERN_KEYS);

export function isForm3PrintVisibleInformationCard(
  card: Form3InformationCardV2,
): boolean {
  return card.status === "active" && card.content.trim().length > 0;
}

export function isForm3PrintVisibleAssessmentCard(
  card: Form3AssessmentCardV2,
): boolean {
  return card.status !== "archived" && card.interpretation.trim().length > 0;
}

function sortInfo(cards: Form3InformationCardV2[]): Form3InformationCardV2[] {
  return [...cards].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  );
}

function sortAssess(
  cards: Form3AssessmentCardV2[],
): Form3AssessmentCardV2[] {
  return [...cards].sort(
    (a, b) => a.order - b.order || a.id.localeCompare(b.id),
  );
}

/**
 * 印刷・プレビュー左列: 1 Information カード＝1 行。
 * `S：…` / `O：…` / `—：…` を改行のみで結合（読点・空白での連結はしない）。
 * 関連情報・Evidence 本文は含めない。
 */
export function composeForm3InformationPrintText(
  cards: Form3InformationCardV2[],
  patternKey: Form3PatternKey,
): string {
  const lines: string[] = [];
  for (const card of sortInfo(cards)) {
    if (!isForm3PrintVisibleInformationCard(card)) continue;
    if (!card.patternKeys.includes(patternKey)) continue;
    // カード内改行は空白に正規化し、カード境界の \n と混同しない
    const body = card.content.trim().replace(/\s*\n+\s*/g, " ").trim();
    if (!body) continue;
    const prefix =
      card.soType === "O" ? "O" : card.soType === "S" ? "S" : "—";
    lines.push(`${prefix}：${body}`);
  }
  return lines.join("\n");
}

/** 印刷・プレビュー右列: Assessment 本文のみ（Evidence 本文は入れない） */
export function composeForm3AssessmentPrintText(
  cards: Form3AssessmentCardV2[],
  patternKey: Form3PatternKey,
): string {
  const parts: string[] = [];
  for (const card of sortAssess(cards)) {
    if (!isForm3PrintVisibleAssessmentCard(card)) continue;
    if (card.patternKey !== patternKey) continue;
    const body = card.interpretation.trim();
    if (!body) continue;
    parts.push(body);
  }
  return parts.join("\n\n");
}

export type Form3PatternPrintTexts = {
  informationSO: string;
  interpretationAnalysisCareNeed: string;
};

export function composeForm3PatternPrintTexts(
  data: Form3DataV2,
  patternKey: Form3PatternKey,
): Form3PatternPrintTexts {
  return {
    informationSO: composeForm3InformationPrintText(
      data.informationCards,
      patternKey,
    ),
    interpretationAnalysisCareNeed: composeForm3AssessmentPrintText(
      data.assessmentCards,
      patternKey,
    ),
  };
}

/**
 * 印刷・プレビューと同じ表示対象。
 * 複数パターンに出る同じ情報カードは1件とし、patternKeys は保持する。
 */
export function selectForm3PrintVisibleCards(data: {
  informationCards?: readonly Form3InformationCardV2[] | null;
  assessmentCards?: readonly Form3AssessmentCardV2[] | null;
}): {
  informationCards: Form3InformationCardV2[];
  assessmentCards: Form3AssessmentCardV2[];
} {
  const seenInfo = new Set<string>();
  const informationCards: Form3InformationCardV2[] = [];
  for (const card of sortInfo([...(data.informationCards ?? [])])) {
    if (!isForm3PrintVisibleInformationCard(card)) continue;
    if (!card.patternKeys.some((key) => KNOWN_PATTERN_KEYS.has(key))) continue;
    if (seenInfo.has(card.id)) continue;
    seenInfo.add(card.id);
    informationCards.push(card);
  }
  const seenAssess = new Set<string>();
  const assessmentCards: Form3AssessmentCardV2[] = [];
  for (const card of sortAssess([...(data.assessmentCards ?? [])])) {
    if (!isForm3PrintVisibleAssessmentCard(card)) continue;
    if (!card.patternKey || !KNOWN_PATTERN_KEYS.has(card.patternKey)) continue;
    if (seenAssess.has(card.id)) continue;
    seenAssess.add(card.id);
    assessmentCards.push(card);
  }
  return { informationCards, assessmentCards };
}
