/**
 * Structured read model for one student's combined final AI candidate.
 * Display only. Does not change scores, criteria, or official teacher reviews.
 */

import {
  ASSESSMENT_RUBRIC_KEYS,
  ASSESSMENT_RUBRIC_LABELS,
  type AssessmentRubricKey,
} from "@/lib/v2/assessment/assessmentRubric";
import { RELATED_DIAGRAM_AI_DIMENSION_KEYS } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiResultValidate";

export const COMBINED_AI_DIMENSION_LABELS: Record<string, string> = {
  form3_visualization: "様式3の図式化",
  cross_pattern_integration: "パターンを越えた統合",
  understanding_update: "患者理解の更新",
  nursing_focus: "看護問題の焦点化",
};

export const COMBINED_AI_DIMENSION_STATUS_LABELS: Record<string, string> = {
  established: "成立",
  partial: "一部",
  weak: "弱い",
  not_observed: "観察なし",
  not_applicable: "該当なし",
};

export const COMBINED_AI_REVIEW_STATUS_LABELS: Record<string, string> = {
  AUTO_CLEAR: "自動確認可",
  REVIEW: "教員確認",
  REQUIRED: "教員確認必須",
};

export type CombinedAiCitationView = {
  fieldPath: string | null;
  anonymousObjectId: string | null;
  excerpt: string | null;
};

export type CombinedAiRubricItemView = {
  rubricKey: AssessmentRubricKey;
  label: string;
  scoreLabel: string;
  rationale: string;
  citations: CombinedAiCitationView[];
};

export type CombinedAiSectionView = {
  status: "saved" | "unevaluable" | "missing";
  unevaluableReason: string | null;
  items: CombinedAiRubricItemView[];
};

export type CombinedAiCheckItemView = {
  reason: string;
  cardIds: string[];
  connectionIds: string[];
  form3Refs: string[];
};

export type CombinedAiDiagramFindingView = {
  key: string;
  label: string;
  status: string;
  statusLabel: string;
  reason: string;
  cardIds: string[];
  connectionIds: string[];
  form3Refs: string[];
};

export type CombinedAiDiagramView = {
  status: "saved" | "unevaluable" | "missing";
  unevaluableReason: string | null;
  levelLabel: string;
  levelRationale: string;
  reviewStatus: string;
  reviewStatusLabel: string;
  findings: CombinedAiDiagramFindingView[];
  teacherCheckItems: CombinedAiCheckItemView[];
};

export type CombinedAiForm3CorrespondenceView = {
  rubricKey: AssessmentRubricKey | null;
  label: string;
  citations: CombinedAiCitationView[];
  form3Refs: string[];
  cardIds: string[];
};

export type CombinedAiStudentView = {
  form2: CombinedAiSectionView;
  form3: CombinedAiSectionView;
  relatedDiagram: CombinedAiDiagramView;
  continuity: string;
  summative: CombinedAiSectionView;
  form2MissingInfo: CombinedAiRubricItemView | null;
  teacherCheckItems: CombinedAiCheckItemView[];
  form3Correspondence: CombinedAiForm3CorrespondenceView[];
  feedbackDraft: string[];
  summaries: {
    form2: string;
    form3: string;
    relatedDiagram: string;
    summative: string;
  };
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.length > 0);
}

function citationsOf(value: unknown): CombinedAiCitationView[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item)) return [];
    const fieldPath = typeof item.fieldPath === "string" ? item.fieldPath : null;
    const anonymousObjectId =
      typeof item.anonymousObjectId === "string" ? item.anonymousObjectId : null;
    const excerpt = typeof item.excerpt === "string" ? item.excerpt : null;
    if (!fieldPath && !anonymousObjectId && !excerpt) return [];
    return [{ fieldPath, anonymousObjectId, excerpt }];
  });
}

function scoreLabel(score: unknown): string {
  if (score === null) return "根拠不足";
  if (typeof score === "number" && Number.isFinite(score)) return String(score);
  return "—";
}

function rubricItemsOf(section: unknown): CombinedAiRubricItemView[] {
  if (!isRecord(section) || !Array.isArray(section.items)) return [];
  const byKey = new Map<string, CombinedAiRubricItemView>();
  for (const item of section.items) {
    if (!isRecord(item) || typeof item.rubricKey !== "string") continue;
    if (!(ASSESSMENT_RUBRIC_KEYS as readonly string[]).includes(item.rubricKey)) continue;
    const rubricKey = item.rubricKey as AssessmentRubricKey;
    byKey.set(rubricKey, {
      rubricKey,
      label: ASSESSMENT_RUBRIC_LABELS[rubricKey],
      scoreLabel: scoreLabel(item.score),
      rationale: typeof item.rationale === "string" ? item.rationale : "",
      citations: citationsOf(item.citations),
    });
  }
  return ASSESSMENT_RUBRIC_KEYS.flatMap((key) => {
    const item = byKey.get(key);
    return item ? [item] : [];
  });
}

function sectionOf(section: unknown): CombinedAiSectionView {
  if (!isRecord(section)) {
    return { status: "missing", unevaluableReason: null, items: [] };
  }
  if (section.status === "unevaluable") {
    return {
      status: "unevaluable",
      unevaluableReason:
        typeof section.unevaluableReason === "string" && section.unevaluableReason
          ? section.unevaluableReason
          : "この資料は評価できません。",
      items: [],
    };
  }
  if (section.status === "saved" || Array.isArray(section.items)) {
    return {
      status: "saved",
      unevaluableReason: null,
      items: rubricItemsOf(section),
    };
  }
  return { status: "missing", unevaluableReason: null, items: [] };
}

function checkItemsOf(value: unknown): CombinedAiCheckItemView[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!isRecord(item) || typeof item.reason !== "string" || !item.reason) return [];
    return [{
      reason: item.reason,
      cardIds: stringList(item.cardIds),
      connectionIds: stringList(item.connectionIds),
      form3Refs: stringList(item.form3Refs),
    }];
  });
}

function diagramOf(section: unknown): CombinedAiDiagramView {
  if (!isRecord(section)) {
    return {
      status: "missing",
      unevaluableReason: null,
      levelLabel: "—",
      levelRationale: "",
      reviewStatus: "",
      reviewStatusLabel: "",
      findings: [],
      teacherCheckItems: [],
    };
  }
  if (section.status === "unevaluable") {
    return {
      status: "unevaluable",
      unevaluableReason:
        typeof section.unevaluableReason === "string" && section.unevaluableReason
          ? section.unevaluableReason
          : "関連図は評価できません。",
      levelLabel: "—",
      levelRationale: "",
      reviewStatus: "",
      reviewStatusLabel: "",
      findings: [],
      teacherCheckItems: [],
    };
  }
  const findingsRaw = Array.isArray(section.dimensionFindings) ? section.dimensionFindings : [];
  const byKey = new Map<string, CombinedAiDiagramFindingView>();
  for (const finding of findingsRaw) {
    if (!isRecord(finding) || typeof finding.key !== "string") continue;
    const status = typeof finding.status === "string" ? finding.status : "";
    byKey.set(finding.key, {
      key: finding.key,
      label: COMBINED_AI_DIMENSION_LABELS[finding.key] ?? finding.key,
      status,
      statusLabel: COMBINED_AI_DIMENSION_STATUS_LABELS[status] ?? status,
      reason: typeof finding.reason === "string" ? finding.reason : "",
      cardIds: stringList(finding.cardIds),
      connectionIds: stringList(finding.connectionIds),
      form3Refs: stringList(finding.form3Refs),
    });
  }
  const reviewStatus = typeof section.reviewStatus === "string" ? section.reviewStatus : "";
  return {
    status: section.status === "saved" ? "saved" : "missing",
    unevaluableReason: null,
    levelLabel: scoreLabel(section.level),
    levelRationale: typeof section.levelRationale === "string" ? section.levelRationale : "",
    reviewStatus,
    reviewStatusLabel: COMBINED_AI_REVIEW_STATUS_LABELS[reviewStatus] ?? reviewStatus,
    findings: RELATED_DIAGRAM_AI_DIMENSION_KEYS.flatMap((key) => {
      const finding = byKey.get(key);
      return finding ? [finding] : [];
    }),
    teacherCheckItems: checkItemsOf(section.teacherCheckItems),
  };
}

function compactSectionSummary(section: CombinedAiSectionView): string {
  if (section.status === "unevaluable") {
    return `評価不能：${section.unevaluableReason ?? ""}`;
  }
  if (section.status === "missing" || section.items.length === 0) return "候補なし";
  return section.items.map((item) => `${item.label} ${item.scoreLabel}`).join(" / ");
}

function compactDiagramSummary(diagram: CombinedAiDiagramView): string {
  if (diagram.status === "unevaluable") {
    return `評価不能：${diagram.unevaluableReason ?? ""}`;
  }
  if (diagram.status === "missing") return "候補なし";
  const axes = diagram.findings
    .map((finding) => `${finding.label} ${finding.statusLabel}`)
    .join(" / ");
  return `総合到達 ${diagram.levelLabel}${axes ? ` ／ ${axes}` : ""}`;
}

function form3CorrespondenceOf(
  form3: CombinedAiSectionView,
  diagram: CombinedAiDiagramView,
): CombinedAiForm3CorrespondenceView[] {
  const rows: CombinedAiForm3CorrespondenceView[] = form3.items.map((item) => ({
    rubricKey: item.rubricKey,
    label: item.label,
    citations: item.citations,
    form3Refs: [],
    cardIds: [],
  }));
  for (const finding of diagram.findings) {
    if (finding.form3Refs.length === 0 && finding.cardIds.length === 0) continue;
    rows.push({
      rubricKey: null,
      label: finding.label,
      citations: [],
      form3Refs: finding.form3Refs,
      cardIds: finding.cardIds,
    });
  }
  for (const item of diagram.teacherCheckItems) {
    if (item.form3Refs.length === 0 && item.cardIds.length === 0) continue;
    rows.push({
      rubricKey: null,
      label: "教員確認事項",
      citations: [],
      form3Refs: item.form3Refs,
      cardIds: item.cardIds,
    });
  }
  return rows;
}

function feedbackDraftOf(
  summative: CombinedAiSectionView,
  continuity: string,
  teacherCheckItems: CombinedAiCheckItemView[],
): string[] {
  const lines: string[] = [];
  if (summative.status === "saved") {
    for (const item of summative.items) {
      if (!item.rationale) continue;
      lines.push(`${item.label}：${item.rationale}`);
    }
  }
  if (continuity) lines.push(`思考過程の連続性：${continuity}`);
  for (const item of teacherCheckItems) {
    lines.push(`確認事項：${item.reason}`);
  }
  return lines;
}

export function buildCombinedAiStudentView(result: unknown): CombinedAiStudentView {
  const row = isRecord(result) ? result : {};
  const form2 = sectionOf(row.form2);
  const form3 = sectionOf(row.form3);
  const relatedDiagram = diagramOf(row.relatedDiagram);
  const continuity =
    isRecord(row.continuity) && typeof row.continuity.rationale === "string"
      ? row.continuity.rationale
      : "";
  const summative = sectionOf(
    isRecord(row.summativeProposal)
      ? { status: "saved", items: row.summativeProposal.items }
      : null,
  );
  const form2MissingInfo =
    form2.items.find((item) => item.rubricKey === "awareness_of_gaps") ?? null;
  return {
    form2,
    form3,
    relatedDiagram,
    continuity,
    summative,
    form2MissingInfo,
    teacherCheckItems: relatedDiagram.teacherCheckItems,
    form3Correspondence: form3CorrespondenceOf(form3, relatedDiagram),
    feedbackDraft: feedbackDraftOf(summative, continuity, relatedDiagram.teacherCheckItems),
    summaries: {
      form2: compactSectionSummary(form2),
      form3: compactSectionSummary(form3),
      relatedDiagram: compactDiagramSummary(relatedDiagram),
      summative: compactSectionSummary(summative),
    },
  };
}
