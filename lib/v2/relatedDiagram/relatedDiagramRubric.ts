/**
 * Related Diagram teacher rubric (human evaluation).
 * Education basis: docs/22 §19–21, docs/24 §21–24 / §40.1.
 * Not the Form2/Form3 seven-key rubric.
 */

export const RELATED_DIAGRAM_REVIEW_COMMENT_MAX_CHARS = 3000;

export const RELATED_DIAGRAM_DIAGNOSTIC_KEYS = [
  "rd1_form3_continuity",
  "rd2_relation_validity",
  "rd3_cross_pattern_integration",
  "rd4_nursing_problem_focus",
] as const;

export type RelatedDiagramDiagnosticKey =
  (typeof RELATED_DIAGRAM_DIAGNOSTIC_KEYS)[number];

export type RelatedDiagramRubricScores = Partial<
  Record<RelatedDiagramDiagnosticKey, number | null>
> & {
  overall_level?: number | null;
};

export const RELATED_DIAGRAM_RUBRIC_LABELS: Record<
  RelatedDiagramDiagnosticKey,
  string
> = {
  rd1_form3_continuity: "様式3との連続性",
  rd2_relation_validity: "関係の妥当性",
  rd3_cross_pattern_integration: "パターンを越えた統合",
  rd4_nursing_problem_focus: "看護問題への焦点化",
};

export const RELATED_DIAGRAM_OVERALL_LEVEL_LABEL = "総合到達レベル";

export const RELATED_DIAGRAM_RUBRIC_CRITERIA: Record<
  RelatedDiagramDiagnosticKey | "overall_level",
  string
> = {
  rd1_form3_continuity:
    "提出時点の様式3と図を照合し、主要な解釈がカード化され、線を様式3から追えるかを見ます。枚数は見ません。",
  rd2_relation_validity:
    "線の意味（影響・現在／潜在）が読めるか、根拠のない飛躍がないかを見ます。線の本数は見ません。",
  rd3_cross_pattern_integration:
    "Gordonパターンを越えて一人の患者として統合できているか。基本到達の中核です。",
  rd4_nursing_problem_focus:
    "情報・解釈から看護問題へ至る道筋が図から読めるか。問題の個数は見ません。",
  overall_level:
    "段階評価です。合計や平均では決めません。4以上には RD-3 と RD-4 がともに3以上必要です。",
};

export type RelatedDiagramScoreValue = 1 | 2 | 3 | 4 | 5;

/**
 * RD-1〜4 の 1〜5。docs/22 §20・docs/24 §21–22 / §40.1 の段階構造を
 * 既存4軸の判定観点へ当てたもの。新しい配点軸は増やさない。
 * 3 が各軸の基本到達。枚数・線数・配置は見ない。
 */
export const RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS: Record<
  RelatedDiagramDiagnosticKey,
  Record<RelatedDiagramScoreValue, string>
> = {
  rd1_form3_continuity: {
    1: "様式3と図の対応がほとんど見えない。",
    2: "一部の様式3内容は図にあるが、主要な解釈や線を様式3から追えにくい。",
    3: "主要な解釈がカード化され、線を様式3から追える（基本到達）。",
    4: "主要な解釈が漏れなくカード化され、線の根拠を様式3から明確に追える。",
    5: "様式3との連続を、不足や例外も含めて提出資料から一貫して追える。",
  },
  rd2_relation_validity: {
    1: "線の意味がほとんど読めない、または根拠のない飛躍が支配的。",
    2: "一部の線は読めるが、意味（影響・現在／潜在）や根拠が弱い。",
    3: "線の意味が読め、根拠のない飛躍が目立たない（基本到達）。",
    4: "線の意味と根拠が明確で、飛躍があればその限界も図から読める。",
    5: "線の妥当性と限界（根拠を追えない関係を含む）を提出資料から一貫して説明できる。",
  },
  rd3_cross_pattern_integration: {
    1: "患者全体としての統合が見えない。",
    2: "パターン内の関連はあるが、パターンを越えた統合が弱い。",
    3: "パターンを越えて一人の患者として統合できている（基本到達）。",
    4: "患者全体の重要な構造・循環・影響関係が統合されている。",
    5: "統合を通じて新しい患者理解や不確実性への気づきが図から読める。",
  },
  rd4_nursing_problem_focus: {
    1: "看護問題への道筋がほとんど見えない。",
    2: "問題カードはあるが、情報・解釈からの道筋が弱い。",
    3: "情報・解釈から看護問題へ至る道筋が図から読める（基本到達）。",
    4: "統合した患者理解から看護問題の焦点化・統合ができている。",
    5: "焦点化した看護問題と、不足・不確実性を踏まえた理解の更新が図から読める。",
  },
};

/**
 * 総合到達レベル 1〜5。docs/22 §20 および docs/24 §22 / §40.1 の到達像。
 * 合計・平均・診断合計からは決めない。
 */
export const RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS: Record<
  RelatedDiagramScoreValue,
  string
> = {
  1: "関連図としての材料・構造がほとんどなく、患者理解が見えない。",
  2: "様式3で考えた内容を図式化しているが、各パターン内の関連に留まっている。",
  3: "様式3を根拠としてパターンを越えて患者情報・状態を関連づけ、一人の患者として統合している（基本到達水準）。",
  4: "患者全体の重要な構造・循環・影響関係を捉え、看護として何を焦点化する必要があるかまでつながっている。",
  5: "関連図を作る過程で新しい患者理解、不足情報、不確実性、別の可能性に気づき、患者理解を更新できている。",
};

export const RELATED_DIAGRAM_SCORE_LEVELS: ReadonlyArray<{
  value: RelatedDiagramScoreValue;
  label: string;
}> = [
  { value: 1, label: "1" },
  { value: 2, label: "2" },
  { value: 3, label: "3（基本到達の目安）" },
  { value: 4, label: "4" },
  { value: 5, label: "5" },
];

export type RelatedDiagramReviewStatus = "draft" | "completed";

export function emptyRelatedDiagramRubricScores(): RelatedDiagramRubricScores {
  const out: RelatedDiagramRubricScores = { overall_level: null };
  for (const key of RELATED_DIAGRAM_DIAGNOSTIC_KEYS) {
    out[key] = null;
  }
  return out;
}

function readScore(raw: unknown): number | null {
  if (raw == null) return null;
  const n = typeof raw === "number" ? raw : Number(raw);
  if (Number.isInteger(n) && n >= 1 && n <= 5) return n;
  return null;
}

export function parseRelatedDiagramRubricScores(
  raw: unknown,
): RelatedDiagramRubricScores {
  const out = emptyRelatedDiagramRubricScores();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const o = raw as Record<string, unknown>;
  for (const key of RELATED_DIAGRAM_DIAGNOSTIC_KEYS) {
    out[key] = readScore(o[key]);
  }
  out.overall_level = readScore(o.overall_level);
  return out;
}

export function sanitizeRelatedDiagramComment(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, RELATED_DIAGRAM_REVIEW_COMMENT_MAX_CHARS);
}

export function countRelatedDiagramRubricScores(
  scores: RelatedDiagramRubricScores,
): number {
  let n = 0;
  for (const key of RELATED_DIAGRAM_DIAGNOSTIC_KEYS) {
    if (typeof scores[key] === "number") n += 1;
  }
  if (typeof scores.overall_level === "number") n += 1;
  return n;
}

export function relatedDiagramDiagnosticTotal(
  scores: RelatedDiagramRubricScores,
): number | null {
  let sum = 0;
  for (const key of RELATED_DIAGRAM_DIAGNOSTIC_KEYS) {
    const v = scores[key];
    if (typeof v !== "number") return null;
    sum += v;
  }
  return sum;
}

export function validateRelatedDiagramRubricInput(
  raw: unknown,
):
  | { ok: true; scores: RelatedDiagramRubricScores }
  | { ok: false; message: string } {
  if (raw == null) {
    return { ok: true, scores: emptyRelatedDiagramRubricScores() };
  }
  if (typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, message: "評価スコアの形式が正しくありません。" };
  }
  const o = raw as Record<string, unknown>;
  const allowed = new Set<string>([
    ...RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
    "overall_level",
  ]);
  for (const key of Object.keys(o)) {
    if (!allowed.has(key)) {
      return { ok: false, message: "未知の評価項目が含まれています。" };
    }
  }
  for (const key of allowed) {
    if (!(key in o)) continue;
    const v = o[key];
    if (v == null) continue;
    const n = typeof v === "number" ? v : Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 5) {
      return {
        ok: false,
        message: "評価は1〜5の整数、または未入力にしてください。",
      };
    }
  }
  return { ok: true, scores: parseRelatedDiagramRubricScores(raw) };
}

/**
 * Draft may omit scores. Complete requires all four diagnostics + overall.
 * Level 4+ requires RD-3 and RD-4 both >= 3.
 * Overall is never derived from the 4–20 total.
 */
export function validateRelatedDiagramReviewComplete(
  scores: RelatedDiagramRubricScores,
): { ok: true } | { ok: false; code: string; message: string } {
  for (const key of RELATED_DIAGRAM_DIAGNOSTIC_KEYS) {
    const v = scores[key];
    if (typeof v !== "number") {
      return {
        ok: false,
        code: "incomplete",
        message: "確定するには RD-1〜4 と総合到達レベルをすべて入力してください。",
      };
    }
  }
  const overall = scores.overall_level;
  if (typeof overall !== "number") {
    return {
      ok: false,
      code: "incomplete",
      message: "確定するには RD-1〜4 と総合到達レベルをすべて入力してください。",
    };
  }
  const rd3 = scores.rd3_cross_pattern_integration;
  const rd4 = scores.rd4_nursing_problem_focus;
  if (
    overall >= 4 &&
    (typeof rd3 !== "number" || rd3 < 3 || typeof rd4 !== "number" || rd4 < 3)
  ) {
    return {
      ok: false,
      code: "level_gate",
      message:
        "総合到達レベル4以上にするには、RD-3とRD-4がともに3以上である必要があります。",
    };
  }
  return { ok: true };
}

export function studentVisibleRelatedDiagramReview(input: {
  scores: RelatedDiagramRubricScores;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote?: string;
}): {
  rubricScores: RelatedDiagramRubricScores;
  diagnosticTotal: number | null;
  overallLevel: number | null;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
} {
  const scores = parseRelatedDiagramRubricScores(input.scores);
  return {
    rubricScores: {
      rd1_form3_continuity: scores.rd1_form3_continuity ?? null,
      rd2_relation_validity: scores.rd2_relation_validity ?? null,
      rd3_cross_pattern_integration: scores.rd3_cross_pattern_integration ?? null,
      rd4_nursing_problem_focus: scores.rd4_nursing_problem_focus ?? null,
    },
    diagnosticTotal: relatedDiagramDiagnosticTotal(scores),
    overallLevel: scores.overall_level ?? null,
    overallComment: input.overallComment,
    strengthsComment: input.strengthsComment,
    nextStepsComment: input.nextStepsComment,
    missingInformationComment: input.missingInformationComment,
  };
}
