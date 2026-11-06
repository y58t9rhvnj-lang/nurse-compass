import type { AssessmentSubmissionListItem } from "@/lib/v2/assessment/types";
import type { RelatedDiagramSubmissionRow } from "./relatedDiagramSubmissionRepository";
import { pickRelatedDiagramEvaluationCandidateId } from "./relatedDiagramReviewDecision";

export function relatedDiagramRowToTaskSubmission(
  row: RelatedDiagramSubmissionRow,
  meta?: {
    milestoneTitle?: string | null;
    cycleTitle?: string | null;
    evaluationType?: AssessmentSubmissionListItem["evaluationType"];
  },
): AssessmentSubmissionListItem | null {
  if (!row.assessmentMilestoneId) return null;
  const timing = row.timingStatus === "late" ? "late" : "on_time";
  return {
    id: row.id,
    submissionNumber: row.submissionNumber,
    submittedAt: row.submittedAt,
    timingStatus: timing,
    lateReviewStatus: row.lateReviewStatus,
    isEvaluationCandidate: false,
    assessmentMilestoneId: row.assessmentMilestoneId,
    milestoneTitle: meta?.milestoneTitle ?? null,
    cycleTitle: meta?.cycleTitle ?? null,
    evaluationType: meta?.evaluationType ?? null,
  };
}

/** VIEW と同じ規則で、milestone ごとに評価候補バッジを1件だけ付ける。 */
export function markRelatedDiagramEvaluationCandidates(
  items: AssessmentSubmissionListItem[],
): AssessmentSubmissionListItem[] {
  const byMilestone = new Map<string, AssessmentSubmissionListItem[]>();
  for (const item of items) {
    const list = byMilestone.get(item.assessmentMilestoneId) ?? [];
    list.push(item);
    byMilestone.set(item.assessmentMilestoneId, list);
  }
  const candidateIds = new Set<string>();
  for (const list of byMilestone.values()) {
    const id = pickRelatedDiagramEvaluationCandidateId(list);
    if (id) candidateIds.add(id);
  }
  return items.map((item) => ({
    ...item,
    isEvaluationCandidate: candidateIds.has(item.id),
  }));
}
