"use client";

import {
  ASSESSMENT_RUBRIC_KEYS,
  ASSESSMENT_RUBRIC_LABELS,
  ASSESSMENT_RUBRIC_LEVELS,
} from "@/lib/v2/assessment/assessmentRubric";
import {
  FINAL_CATEGORY_LABELS,
  type StudentVisibleFormCategory,
  type StudentVisibleRelatedDiagram,
} from "@/lib/v2/assessment/finalCategoryReview";
import {
  RELATED_DIAGRAM_DIAGNOSTIC_KEYS,
  RELATED_DIAGRAM_OVERALL_LEVEL_LABEL,
  RELATED_DIAGRAM_RUBRIC_LABELS,
  RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS,
  RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";

function levelLabel(value: number | null | undefined): string {
  if (value == null) return "評価なし";
  return ASSESSMENT_RUBRIC_LEVELS.find((level) => level.value === value)?.label ?? "評価なし";
}

function scoreText(value: number | null | undefined): string {
  return typeof value === "number" ? `${value} / 5` : "評価なし";
}

function CommentBlock({ title, body }: { title: string; body: string }) {
  if (!body.trim()) return null;
  return (
    <section>
      <h3 className="text-sm font-semibold text-slate-800">{title}</h3>
      <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{body}</p>
    </section>
  );
}

export function FinalCategoryReturnView({
  review,
}: {
  review: StudentVisibleFormCategory | StudentVisibleRelatedDiagram;
}) {
  if (review.category === "related_diagram") {
    return (
      <div className="space-y-4">
        <h2 className="text-base font-semibold text-slate-900">{FINAL_CATEGORY_LABELS.related_diagram}</h2>
        <ul className="space-y-2">
          {RELATED_DIAGRAM_DIAGNOSTIC_KEYS.map((key) => (
            <li key={key} className="rounded-lg bg-slate-50 px-3 py-2">
              <p className="text-sm font-medium text-slate-900">
                {key === "rd1_form3_continuity"
                  ? "RD-1"
                  : key === "rd2_relation_validity"
                    ? "RD-2"
                    : key === "rd3_cross_pattern_integration"
                      ? "RD-3"
                      : "RD-4"}{" "}
                {RELATED_DIAGRAM_RUBRIC_LABELS[key]}
              </p>
              <p className="mt-0.5 text-sm text-slate-700">{scoreText(review.scores[key])}</p>
              {typeof review.scores[key] === "number" ? (
                <p className="mt-0.5 text-sm text-slate-700">{RELATED_DIAGRAM_DIAGNOSTIC_SCORE_DESCRIPTORS[key][review.scores[key] as 1|2|3|4|5]}</p>
              ) : null}
              {(review.studentItemRationales[key] ?? "").trim() ? (
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{review.studentItemRationales[key]}</p>
              ) : null}
            </li>
          ))}
        </ul>
        <p className="text-sm text-slate-800">
          {RELATED_DIAGRAM_OVERALL_LEVEL_LABEL}：
          {review.scores.overall_level == null ? "評価なし" : `${review.scores.overall_level} / 5`}
        </p>
        {typeof review.scores.overall_level === "number" ? (
          <p className="text-sm text-slate-700">{RELATED_DIAGRAM_OVERALL_LEVEL_DESCRIPTORS[review.scores.overall_level as 1|2|3|4|5]}</p>
        ) : null}
        <CommentBlock title="総合コメント" body={review.overallComment} />
        <CommentBlock title="良い点" body={review.strengthsComment} />
        <CommentBlock title="次の課題" body={review.nextStepsComment} />
        <CommentBlock title="不足情報" body={review.missingInformationComment} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <h2 className="text-base font-semibold text-slate-900">{review.label}</h2>
      <ul className="space-y-2">
        {ASSESSMENT_RUBRIC_KEYS.map((key) => {
          const score = review.rubricScores[key];
          const n = typeof score === "number" ? score : null;
          const reason = (review.studentItemRationales[key] ?? "").trim();
          return (
            <li key={key} className="rounded-lg bg-slate-50 px-3 py-2">
              <p className="text-sm font-medium text-slate-900">{ASSESSMENT_RUBRIC_LABELS[key]}</p>
              <p className="mt-0.5 text-sm text-slate-700">
                {n == null ? "評価なし" : `${n} / 5　${levelLabel(n)}`}
              </p>
              {reason ? (
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{reason}</p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <CommentBlock title="総合コメント" body={review.overallComment} />
      <CommentBlock title="良い点" body={review.strengthsComment} />
      <CommentBlock title="次の課題" body={review.nextStepsComment} />
      <CommentBlock title="不足情報" body={review.missingInformationComment} />
    </div>
  );
}
