import { buildCombinedAiStudentView } from "./finalCombinedAiStudentView";
import type { FinalCategoryKey } from "./finalCategoryReview";
import { compose, studentFacingReasons, type Comments } from "./studentCommentDraft";
export * from "./studentCommentDraft";

export function adoptionFeedback(result: unknown) {
  const view = buildCombinedAiStudentView(result);
  const comments: Record<FinalCategoryKey, Comments> = { form2: {}, form3: {}, summative: {}, related_diagram: {} };
  const reasons: Record<string, Record<string, string>> = {};
  const studentReasons: Record<string, Record<string, string>> = {};
  for (const category of ["form2", "form3", "summative"] as const) {
    const part = view[category];
    if (part.status !== "saved") continue;
    const entries: [string, string][] = part.items.map(item => [item.rubricKey, item.rationale]);
    reasons[category] = Object.fromEntries(entries.map(([k, v]) => [k, v.trim()]));
    studentReasons[category] = studentFacingReasons(category, entries);
    comments[category] = compose(category, entries);
  }
  const rd = view.relatedDiagram;
  if (rd.status === "saved" && /^[1-5]$/.test(rd.levelLabel)) {
    comments.related_diagram = compose("related_diagram", [
      ["level", rd.levelRationale], ...rd.findings.map((f): [string, string] => [f.key, f.reason]),
    ]);
  }
  return { ...comments, reasons, studentReasons };
}
