import { ASSESSMENT_RUBRIC_LABELS } from "@/lib/v2/assessment/assessmentRubric";
import { reviewCombinedAiCandidate } from "@/lib/v2/assessment/lectureReviewAdapter";
import { finalRelatedDiagramEvidenceEmphasis } from "@/lib/v2/assessment/finalRelatedDiagramCapture";

export type CombinedAiRedisplay = {
  form2: string[];
  form3: string[];
  diagram: string[];
  continuity: string;
  summative: string[];
  emphasis: { cardIds: string[]; connectionIds: string[]; form3Refs: string[] };
  reviewNotes: string[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function linesForItems(section: unknown): string[] {
  if (!isRecord(section)) return [];
  if (section.status === "unevaluable") {
    return [`評価不能：${typeof section.unevaluableReason === "string" ? section.unevaluableReason : ""}`];
  }
  if (!Array.isArray(section.items)) return [];
  return section.items.flatMap((item) => {
    if (!isRecord(item) || typeof item.rubricKey !== "string") return [];
    const label = ASSESSMENT_RUBRIC_LABELS[item.rubricKey as keyof typeof ASSESSMENT_RUBRIC_LABELS] ?? item.rubricKey;
    const score = item.score === null ? "根拠不足" : String(item.score);
    const rationale = typeof item.rationale === "string" ? item.rationale : "";
    return [`${label}：${score}。${rationale}`];
  });
}

function form3RefsFromDiagram(diagram: Record<string, unknown>): string[] {
  const refs: string[] = [];
  const seen = new Set<string>();
  const groups = [diagram.dimensionFindings, diagram.teacherCheckItems];
  for (const group of groups) {
    if (!Array.isArray(group)) continue;
    for (const item of group) {
      if (!isRecord(item) || !Array.isArray(item.form3Refs)) continue;
      for (const id of item.form3Refs) {
        if (typeof id !== "string" || !id || seen.has(id)) continue;
        seen.add(id);
        refs.push(id);
      }
    }
  }
  return refs;
}

export function redisplayCombinedAiCandidate(
  result: unknown,
  materials?: { form3?: unknown; relatedDiagram?: unknown },
): CombinedAiRedisplay {
  const row = isRecord(result) ? result : {};
  const diagram = isRecord(row.relatedDiagram) ? row.relatedDiagram : {};
  const emphasis = finalRelatedDiagramEvidenceEmphasis(diagram);
  return {
    form2: linesForItems(row.form2),
    form3: linesForItems(row.form3),
    diagram: (diagram.status === "saved"
      ? [`総合到達：${diagram.level === null ? "根拠不足" : String(diagram.level)}。${typeof diagram.levelRationale === "string" ? diagram.levelRationale : ""}`, `確認：${String(diagram.reviewStatus ?? "")}`]
      : []).concat(linesForItems(diagram)).concat(
      Array.isArray(diagram.dimensionFindings)
        ? diagram.dimensionFindings.flatMap((finding) => {
          if (!isRecord(finding)) return [];
          return [`${String(finding.key)}：${String(finding.status)}。${String(finding.reason ?? "")}`];
        })
        : [],
    ),
    continuity: isRecord(row.continuity) && typeof row.continuity.rationale === "string" ? row.continuity.rationale : "",
    summative: linesForItems({ status: "saved", items: isRecord(row.summativeProposal) ? row.summativeProposal.items : [] }),
    emphasis: { ...emphasis, form3Refs: form3RefsFromDiagram(diagram) },
    reviewNotes: materials ? reviewCombinedAiCandidate({ result: row, form3: materials.form3, relatedDiagram: materials.relatedDiagram }) : [],
  };
}
