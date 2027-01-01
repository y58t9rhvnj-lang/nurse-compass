"use client";

import { useMemo, useRef, useState } from "react";
import FinalCategoryWorkspace from "@/components/v2/assessment/FinalCategoryWorkspace";
import type { FinalReviewTabKey } from "@/components/v2/assessment/FinalCombinedAiStudentPane";
import { adoptionFeedback, fieldKeys, props, type Comments } from "@/lib/v2/assessment/adoptionFeedback";
import { ASSESSMENT_RUBRIC_KEYS, emptyRubricScores, parseRubricScores } from "@/lib/v2/assessment/assessmentRubric";
import {
  emptyFormCategoryDraft,
  emptyItemRationales,
  parseItemRationales,
  studentVisibleFormCategory,
  studentVisibleRelatedDiagramCategory,
  type FinalFormCategoryDraft,
  type FinalFormCategoryKey,
} from "@/lib/v2/assessment/finalCategoryReview";
import { buildCombinedAiStudentView } from "@/lib/v2/assessment/finalCombinedAiStudentView";
import {
  emptyRelatedDiagramRubricScores,
  parseRelatedDiagramRubricScores,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import fictionalPack from "@/docs/version2/ai/final-combined-fictional-5/評価結果_匿名5件.json";
import fictionalRdPack from "@/docs/version2/ai/final-combined-fictional-5/関連図RD追加評価_匿名5件.json";
import { RELATED_DIAGRAM_DIAGNOSTIC_KEYS } from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import { parseRdItemRationales, type FinalRdItemAiNormalized } from "@/lib/v2/assessment/finalRelatedDiagramRdAi";
import { FinalCategoryReturnView } from "@/components/v2/assessment/FinalCategoryReturnView";

type FormState = FinalFormCategoryDraft & { reviewId: string | null };
type RelatedState = {
  id: string;
  scores: ReturnType<typeof emptyRelatedDiagramRubricScores>;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
  adoptedComments: Comments;
  adoptedLevel: number | null;
  itemRationales: Record<string, string>;
  studentItemRationales: Record<string, string>;
  adoptedRdSnapshot: { rubricScores: RelatedState["scores"]; itemRationales: Record<string, string>; studentItemRationales: Record<string, string> } | null;
  status: "draft" | "completed";
  returnedAt: string | null;
  returnRevokedAt: string | null;
};
type Adoption = {
  id: string;
  before: Record<string, unknown>;
  after: Record<string, unknown>;
};
type StudentStore = {
  forms: Record<FinalFormCategoryKey, FormState>;
  related: RelatedState;
  adoption: Adoption | null;
};

const STUDENTS = fictionalPack.results.map((result, index) => ({
  id: `fictional-${index + 1}`,
  label: `架空学生${index + 1}`,
  result,
}));

function emptyForm(): FormState {
  return { ...emptyFormCategoryDraft(), reviewId: null };
}

function emptyRelated(): RelatedState {
  return {
    id: "related-local",
    scores: emptyRelatedDiagramRubricScores(),
    overallComment: "",
    strengthsComment: "",
    nextStepsComment: "",
    missingInformationComment: "",
    privateNote: "",
    adoptedComments: {},
    adoptedLevel: null,
    itemRationales: parseRdItemRationales({}),
    studentItemRationales: parseRdItemRationales({}),
    adoptedRdSnapshot: null,
    status: "draft",
    returnedAt: null,
    returnRevokedAt: null,
  };
}

function emptyStore(): StudentStore {
  return {
    forms: { form2: emptyForm(), form3: emptyForm(), summative: emptyForm() },
    related: emptyRelated(),
    adoption: null,
  };
}

function commentRecord(draft: {
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
}): Comments {
  return {
    overall_comment: draft.overallComment,
    strengths_comment: draft.strengthsComment,
    next_steps_comment: draft.nextStepsComment,
    missing_information_comment: draft.missingInformationComment,
  };
}

function relatedRecord(related: RelatedState) {
  return {
    id: related.id,
    captureId: "capture-local",
    unsubmittedMaterialId: null,
    scores: related.scores,
    overallComment: related.overallComment,
    strengthsComment: related.strengthsComment,
    nextStepsComment: related.nextStepsComment,
    missingInformationComment: related.missingInformationComment,
    privateNote: related.privateNote,
    adoptedComments: related.adoptedComments,
    adoptedLevel: related.adoptedLevel,
    itemRationales: related.itemRationales,
    studentItemRationales: related.studentItemRationales,
    adoptedRdSnapshot: related.adoptedRdSnapshot,
    status: related.status,
    returnedAt: related.returnedAt,
    returnRevokedAt: related.returnRevokedAt,
  };
}

export default function FinalAdoptionVerifyWorkspace() {
  const [studentId, setStudentId] = useState(STUDENTS[0].id);
  const [tab, setTab] = useState<FinalReviewTabKey>("form2");
  const [stores, setStores] = useState<Record<string, StudentStore>>(() =>
    Object.fromEntries(STUDENTS.map((student) => [student.id, emptyStore()])),
  );
  const storesRef = useRef(stores);
  storesRef.current = stores;
  const student = STUDENTS.find((row) => row.id === studentId) ?? STUDENTS[0];
  const aiView = useMemo(() => buildCombinedAiStudentView(student.result), [student.result]);

  const runtime = useMemo(() => {
    const current = () => storesRef.current[student.id] ?? emptyStore();
    const write = (next: StudentStore) => {
      storesRef.current = { ...storesRef.current, [student.id]: next };
      setStores(storesRef.current);
    };
    return {
      getBundle: async () => {
        const latest = current();
        const formRow = (category: FinalFormCategoryKey) => {
          const draft = latest.forms[category];
          if (!draft.reviewId) return undefined;
          return {
            ...draft,
            id: draft.reviewId,
            category,
            studentUserId: student.id,
            assessmentSubmissionId: student.id,
            unsubmittedMaterialId: null,
            updatedAt: "",
          };
        };
        return {
          ok: true as const,
          captureId: "capture-local",
          forms: {
            form2: formRow("form2"),
            form3: formRow("form3"),
            summative: formRow("summative"),
          },
          related: relatedRecord(latest.related),
          rdAi: (fictionalRdPack.results.find((row) => row.anonymousEvalId === (student.result as { anonymousEvalId?: string }).anonymousEvalId) ?? null) as FinalRdItemAiNormalized | null,
          latestAdoptionId: latest.adoption?.id ?? null,
          missingTable: false,
        };
      },
      adopt: async (input: {
        stagingId: string;
        scope: "item" | "category" | "student";
        category?: "form2" | "form3" | "related_diagram" | "summative" | null;
        keys?: (typeof ASSESSMENT_RUBRIC_KEYS)[number][];
        mode?: "fill_empty" | "replace";
        confirmReplace?: boolean;
        commentsOnly?: boolean;
        rdOnly?: boolean;
        relatedWhole?: boolean;
        rdKeys?: string[];
      }) => {
        const latest = current();
        const feedback = adoptionFeedback(student.result);
        const view = buildCombinedAiStudentView(student.result);
        const mode = input.mode ?? "fill_empty";
        if (mode === "replace" && input.confirmReplace !== true) {
          return { ok: false as const, message: "AI評価を採用できませんでした。" };
        }
        const next: StudentStore = {
          forms: {
            form2: { ...latest.forms.form2, rubricScores: { ...latest.forms.form2.rubricScores }, itemRationales: { ...latest.forms.form2.itemRationales }, studentItemRationales: { ...latest.forms.form2.studentItemRationales } },
            form3: { ...latest.forms.form3, rubricScores: { ...latest.forms.form3.rubricScores }, itemRationales: { ...latest.forms.form3.itemRationales }, studentItemRationales: { ...latest.forms.form3.studentItemRationales } },
            summative: { ...latest.forms.summative, rubricScores: { ...latest.forms.summative.rubricScores }, itemRationales: { ...latest.forms.summative.itemRationales }, studentItemRationales: { ...latest.forms.summative.studentItemRationales } },
          },
          related: { ...latest.related, scores: { ...latest.related.scores }, adoptedComments: { ...latest.related.adoptedComments } },
          adoption: latest.adoption,
        };
        const before: Record<string, unknown> = {};
        const after: Record<string, unknown> = {};
        const categories = input.scope === "student"
          ? (["form2", "form3", "summative"] as const)
          : input.category && input.category !== "related_diagram"
            ? [input.category]
            : [];
        for (const category of categories) {
          const draft = next.forms[category];
          const section = view[category];
          if (section.status !== "saved" || draft.status !== "draft") continue;
          const priorComments = commentRecord(draft);
          const snapshot = draft.adoptedSnapshot ?? { rubricScores: emptyRubricScores(), itemRationales: emptyItemRationales(), studentItemRationales: emptyItemRationales(), comments: {} };
          const adoptedComments = { ...(snapshot.comments ?? {}) };
          let changed = false;
          if (input.scope !== "item") {
            for (const key of fieldKeys) {
              const text = feedback[category][key];
              const prop = props[key];
              if (!text) continue;
              if (mode === "fill_empty" && (draft[prop] || adoptedComments[key] !== undefined)) continue;
              if (draft[prop] === text) continue;
              draft[prop] = text;
              adoptedComments[key] = text;
              changed = true;
            }
          }
          for (const item of section.items) {
            if (input.scope === "item" && !(input.keys ?? []).includes(item.rubricKey)) continue;
            if (!/^[1-5]$/.test(item.scoreLabel)) continue;
            const score = Number(item.scoreLabel);
            const rationale = feedback.reasons[category]?.[item.rubricKey] ?? item.rationale;
            const studentRationale = feedback.studentReasons[category]?.[item.rubricKey] ?? "";
            if (!(mode === "fill_empty" && (draft.rubricScores[item.rubricKey] != null || (draft.itemRationales[item.rubricKey] ?? "") !== "" || snapshot.rubricScores[item.rubricKey] != null))) {
              draft.rubricScores[item.rubricKey] = score;
              draft.itemRationales[item.rubricKey] = rationale;
              snapshot.rubricScores[item.rubricKey] = score;
              snapshot.itemRationales[item.rubricKey] = rationale;
              changed = true;
            }
            if (studentRationale && (mode === "replace" || !(draft.studentItemRationales[item.rubricKey] ?? "").trim())) {
              draft.studentItemRationales[item.rubricKey] = studentRationale;
              snapshot.studentItemRationales[item.rubricKey] = studentRationale;
              changed = true;
            }
          }
          if (!changed) continue;
          draft.reviewId = draft.reviewId ?? `${category}-local`;
          draft.adoptedSnapshot = { ...snapshot, comments: adoptedComments };
          before[category] = {
            comments: priorComments,
            snapshot: latest.forms[category].adoptedSnapshot,
            rubricScores: latest.forms[category].rubricScores,
            itemRationales: latest.forms[category].itemRationales,
            studentItemRationales: latest.forms[category].studentItemRationales,
          };
          after[category] = { comments: commentRecord(draft), rubricScores: draft.rubricScores, itemRationales: draft.itemRationales, studentItemRationales: draft.studentItemRationales };
        }
        if (input.scope === "student" || input.category === "related_diagram") {
          const related = next.related;
          const rdAi = fictionalRdPack.results.find((row) => row.anonymousEvalId === (student.result as { anonymousEvalId?: string }).anonymousEvalId);
          const adoptRd = Boolean(input.rdOnly || input.relatedWhole || input.scope === "student" || (input.scope === "item" && (input.rdKeys ?? []).some((key) => (RELATED_DIAGRAM_DIAGNOSTIC_KEYS as readonly string[]).includes(key))));
          if (adoptRd && rdAi?.status === "saved" && related.status === "draft") {
            const beforeScores = { ...related.scores };
            let rdChanged = false;
            for (const item of rdAi.items) {
              const key = item.rubricKey as (typeof RELATED_DIAGRAM_DIAGNOSTIC_KEYS)[number];
              if (input.scope === "item" && !(input.rdKeys ?? []).includes(key)) continue;
              if (item.score == null) continue;
              if (mode === "fill_empty" && (related.scores[key] != null || (related.itemRationales[key] ?? "") !== "")) continue;
              related.scores[key] = item.score;
              related.itemRationales[key] = item.rationale;
              related.studentItemRationales[key] = item.studentReason;
              rdChanged = true;
            }
            if (rdChanged) {
              related.adoptedRdSnapshot = {
                rubricScores: { ...related.scores },
                itemRationales: { ...related.itemRationales },
                studentItemRationales: { ...related.studentItemRationales },
              };
              before.related_diagram = { ...(before.related_diagram as object ?? {}), rdScores: beforeScores, itemRationales: latest.related.itemRationales, studentItemRationales: latest.related.studentItemRationales };
              after.related_diagram = { ...(after.related_diagram as object ?? {}), rdScores: related.scores, itemRationales: related.itemRationales, studentItemRationales: related.studentItemRationales };
            }
          }
          if (!input.rdOnly && !(input.scope === "item" && adoptRd) && view.relatedDiagram.status === "saved" && /^[1-5]$/.test(view.relatedDiagram.levelLabel) && related.status === "draft") {
            const priorComments = commentRecord(related);
            const adoptedComments = { ...related.adoptedComments };
            let changed = false;
            if (input.scope !== "item") {
              for (const key of fieldKeys) {
                const text = feedback.related_diagram[key];
                const prop = props[key];
                if (!text) continue;
                if (mode === "fill_empty" && (related[prop] || adoptedComments[key] !== undefined)) continue;
                if (related[prop] === text) continue;
                related[prop] = text;
                adoptedComments[key] = text;
                changed = true;
              }
            }
            const beforeLevel = related.scores.overall_level ?? null;
            if (!input.commentsOnly && (mode === "replace" || (related.scores.overall_level == null && related.adoptedLevel == null))) {
              related.scores.overall_level = Number(view.relatedDiagram.levelLabel);
              related.adoptedLevel = related.scores.overall_level;
              changed = true;
            }
            if (changed) {
              related.adoptedComments = adoptedComments;
              before.related_diagram = {
                ...(before.related_diagram as object ?? {}),
                comments: priorComments,
                snapshot: { comments: latest.related.adoptedComments },
                adoptedLevel: latest.related.adoptedLevel,
                overall_level: beforeLevel,
              };
              after.related_diagram = { ...(after.related_diagram as object ?? {}), comments: commentRecord(related), overall_level: related.scores.overall_level ?? null };
            }
          }
        }
        if (Object.keys(after).length === 0) {
          return { ok: false as const, message: "変更できる空欄がないか、既に同じ内容です。" };
        }
        next.adoption = { id: `adopt-${Date.now()}`, before, after };
        write(next);
        return { ok: true as const, adoptionId: next.adoption.id, before, after };
      },
      cancel: async (adoptionId: string) => {
        const latest = current();
        if (!latest.adoption || latest.adoption.id !== adoptionId) {
          return { ok: false as const, message: "採用を取り消せませんでした。" };
        }
        const next: StudentStore = {
          forms: {
            form2: { ...latest.forms.form2, rubricScores: { ...latest.forms.form2.rubricScores }, itemRationales: { ...latest.forms.form2.itemRationales }, studentItemRationales: { ...latest.forms.form2.studentItemRationales } },
            form3: { ...latest.forms.form3, rubricScores: { ...latest.forms.form3.rubricScores }, itemRationales: { ...latest.forms.form3.itemRationales }, studentItemRationales: { ...latest.forms.form3.studentItemRationales } },
            summative: { ...latest.forms.summative, rubricScores: { ...latest.forms.summative.rubricScores }, itemRationales: { ...latest.forms.summative.itemRationales }, studentItemRationales: { ...latest.forms.summative.studentItemRationales } },
          },
          related: { ...latest.related, scores: { ...latest.related.scores }, adoptedComments: { ...latest.related.adoptedComments } },
          adoption: null,
        };
        for (const category of ["form2", "form3", "summative"] as const) {
          const prev = latest.adoption.before[category] as { comments?: Comments; rubricScores?: Record<string, number | null>; itemRationales?: Record<string, string>; studentItemRationales?: Record<string, string> } | undefined;
          const applied = latest.adoption.after[category] as { comments?: Comments; rubricScores?: Record<string, number | null>; itemRationales?: Record<string, string>; studentItemRationales?: Record<string, string> } | undefined;
          if (!prev || !applied) continue;
          const draft = next.forms[category];
          for (const key of ASSESSMENT_RUBRIC_KEYS) {
            if (prev.rubricScores?.[key] !== applied.rubricScores?.[key] && draft.rubricScores[key] === applied.rubricScores?.[key]) {
              draft.rubricScores[key] = prev.rubricScores?.[key] ?? null;
            }
            if ((prev.itemRationales?.[key] ?? "") !== (applied.itemRationales?.[key] ?? "") && (draft.itemRationales[key] ?? "") === (applied.itemRationales?.[key] ?? "")) {
              draft.itemRationales[key] = prev.itemRationales?.[key] ?? "";
            }
            if ((prev.studentItemRationales?.[key] ?? "") !== (applied.studentItemRationales?.[key] ?? "") && (draft.studentItemRationales[key] ?? "") === (applied.studentItemRationales?.[key] ?? "")) {
              draft.studentItemRationales[key] = prev.studentItemRationales?.[key] ?? "";
            }
          }
          for (const key of fieldKeys) {
            const prop = props[key];
            if ((prev.comments?.[key] ?? "") !== (applied.comments?.[key] ?? "") && draft[prop] === (applied.comments?.[key] ?? "")) {
              draft[prop] = prev.comments?.[key] ?? "";
              if (draft.adoptedSnapshot?.comments) {
                const comments = { ...draft.adoptedSnapshot.comments };
                delete comments[key];
                draft.adoptedSnapshot = { ...draft.adoptedSnapshot, comments };
              }
            }
          }
        }
        const prevRd = latest.adoption.before.related_diagram as { comments?: Comments; adoptedLevel?: number | null; overall_level?: number | null; rdScores?: Record<string, number | null>; itemRationales?: Record<string, string>; studentItemRationales?: Record<string, string> } | undefined;
        const appliedRd = latest.adoption.after.related_diagram as { comments?: Comments; overall_level?: number | null; rdScores?: Record<string, number | null>; itemRationales?: Record<string, string>; studentItemRationales?: Record<string, string> } | undefined;
        if (prevRd && appliedRd) {
          for (const key of fieldKeys) {
            const prop = props[key];
            if ((prevRd.comments?.[key] ?? "") !== (appliedRd.comments?.[key] ?? "") && next.related[prop] === (appliedRd.comments?.[key] ?? "")) {
              next.related[prop] = prevRd.comments?.[key] ?? "";
              const comments = { ...next.related.adoptedComments };
              delete comments[key];
              next.related.adoptedComments = comments;
            }
          }
          if (prevRd.overall_level !== appliedRd.overall_level && next.related.scores.overall_level === appliedRd.overall_level) {
            next.related.scores.overall_level = prevRd.overall_level ?? null;
            next.related.adoptedLevel = prevRd.adoptedLevel ?? null;
          }
          for (const key of RELATED_DIAGRAM_DIAGNOSTIC_KEYS) {
            if (prevRd.rdScores?.[key] !== appliedRd.rdScores?.[key] && next.related.scores[key] === appliedRd.rdScores?.[key]) {
              next.related.scores[key] = prevRd.rdScores?.[key] ?? null;
            }
            if ((prevRd.itemRationales?.[key] ?? "") !== (appliedRd.itemRationales?.[key] ?? "") && (next.related.itemRationales[key] ?? "") === (appliedRd.itemRationales?.[key] ?? "")) {
              next.related.itemRationales[key] = prevRd.itemRationales?.[key] ?? "";
            }
            if ((prevRd.studentItemRationales?.[key] ?? "") !== (appliedRd.studentItemRationales?.[key] ?? "") && (next.related.studentItemRationales[key] ?? "") === (appliedRd.studentItemRationales?.[key] ?? "")) {
              next.related.studentItemRationales[key] = prevRd.studentItemRationales?.[key] ?? "";
            }
          }
        }
        write(next);
        return { ok: true as const };
      },
      saveForm: async (input: {
        category: FinalFormCategoryKey;
        rubricScores: unknown;
        itemRationales: unknown;
        studentItemRationales?: unknown;
        overallComment: unknown;
        strengthsComment: unknown;
        nextStepsComment: unknown;
        missingInformationComment: unknown;
        privateNote: unknown;
        complete: boolean;
      }) => {
        const latest = current();
        const draft = latest.forms[input.category];
        write({
          ...latest,
          forms: {
            ...latest.forms,
            [input.category]: {
              ...draft,
              reviewId: draft.reviewId ?? `${input.category}-local`,
              rubricScores: parseRubricScores(input.rubricScores),
              itemRationales: parseItemRationales(input.itemRationales),
              studentItemRationales: parseItemRationales(input.studentItemRationales),
              overallComment: String(input.overallComment ?? ""),
              strengthsComment: String(input.strengthsComment ?? ""),
              nextStepsComment: String(input.nextStepsComment ?? ""),
              missingInformationComment: String(input.missingInformationComment ?? ""),
              privateNote: String(input.privateNote ?? ""),
              status: input.complete ? "completed" : "draft",
            },
          },
        });
        return { ok: true as const, reviewId: draft.reviewId ?? `${input.category}-local` };
      },
      saveRelated: async (input: {
        scores: unknown;
        overallComment: unknown;
        strengthsComment: unknown;
        nextStepsComment: unknown;
        missingInformationComment: unknown;
        privateNote: unknown;
        complete: boolean;
        itemRationales?: unknown;
        studentItemRationales?: unknown;
      }) => {
        const latest = current();
        write({
          ...latest,
          related: {
            ...latest.related,
            scores: parseRelatedDiagramRubricScores(input.scores),
            itemRationales: parseRdItemRationales(input.itemRationales),
            studentItemRationales: parseRdItemRationales(input.studentItemRationales),
            overallComment: String(input.overallComment ?? ""),
            strengthsComment: String(input.strengthsComment ?? ""),
            nextStepsComment: String(input.nextStepsComment ?? ""),
            missingInformationComment: String(input.missingInformationComment ?? ""),
            privateNote: String(input.privateNote ?? ""),
            status: input.complete ? "completed" : "draft",
          },
        });
        return { ok: true as const, reviewId: latest.related.id };
      },
      preview: async (input: {
        category: "form2" | "form3" | "related_diagram" | "summative";
        rubricScores?: unknown;
        itemRationales?: unknown;
        studentItemRationales?: unknown;
        relatedScores?: unknown;
        overallComment: string;
        strengthsComment: string;
        nextStepsComment: string;
        missingInformationComment: string;
      }) => {
        if (input.category === "related_diagram") {
          return {
            ok: true as const,
            preview: studentVisibleRelatedDiagramCategory({
              scores: input.relatedScores,
              studentItemRationales: input.studentItemRationales,
              overallComment: input.overallComment,
              strengthsComment: input.strengthsComment,
              nextStepsComment: input.nextStepsComment,
              missingInformationComment: input.missingInformationComment,
            }),
          };
        }
        return {
          ok: true as const,
          preview: studentVisibleFormCategory({
            category: input.category,
            rubricScores: input.rubricScores,
            studentItemRationales: input.studentItemRationales,
            overallComment: input.overallComment,
            strengthsComment: input.strengthsComment,
            nextStepsComment: input.nextStepsComment,
            missingInformationComment: input.missingInformationComment,
          }),
        };
      },
      returnReview: async () => ({ ok: false as const, message: "検証画面では返却しません。" }),
    };
  }, [student.id, student.result]);

  return (
    <main className="mx-auto max-w-5xl space-y-3 p-3">
      <p className="text-sm font-semibold text-slate-800">架空学生の採用確認（開発専用）</p>
      <p className="text-xs text-slate-600">本番データには接続しません。返却操作は行わず、返却プレビューで学生画面と同じ表示を確認します。</p>
      <div className="flex flex-wrap gap-2">
        {STUDENTS.map((row) => (
          <button
            key={row.id}
            type="button"
            className={"min-h-11 rounded-lg border px-3 text-sm " + (row.id === student.id ? "bg-slate-900 text-white" : "bg-white")}
            onClick={() => setStudentId(row.id)}
          >
            {row.label}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {([
          ["overview", "最終総括"],
          ["form2", "様式2"],
          ["form3", "様式3"],
          ["related-diagram", "関連図"],
        ] as const).map(([key, label]) => (
          <button
            key={label}
            type="button"
            className={"min-h-11 rounded-lg border px-3 text-sm " + (tab === key ? "bg-slate-900 text-white" : "bg-white")}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <FinalCategoryWorkspace
        milestoneId="verify-milestone"
        studentId={student.id}
        submissionId={student.id}
        materialId={null}
        stagingId={student.id}
        tab={tab}
        aiView={aiView}
        aiResult={student.result}
        materialMissing={false}
        runtime={runtime}
      />
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
        <p className="text-sm font-semibold text-slate-800">学生返却画面の確認</p>
        <p className="text-xs text-slate-600">返却操作は行いません。現在の下書きから、学生に返す内容だけを表示します。</p>
        {tab === "related-diagram" ? (
          <FinalCategoryReturnView
            review={studentVisibleRelatedDiagramCategory({
              scores: stores[student.id]?.related.scores ?? emptyRelatedDiagramRubricScores(),
              studentItemRationales: stores[student.id]?.related.studentItemRationales ?? {},
              overallComment: stores[student.id]?.related.overallComment ?? "",
              strengthsComment: stores[student.id]?.related.strengthsComment ?? "",
              nextStepsComment: stores[student.id]?.related.nextStepsComment ?? "",
              missingInformationComment: stores[student.id]?.related.missingInformationComment ?? "",
            })}
          />
        ) : (
          <FinalCategoryReturnView
            review={studentVisibleFormCategory({
              category: tab === "form3" ? "form3" : tab === "form2" ? "form2" : "summative",
              rubricScores: stores[student.id]?.forms[tab === "form3" ? "form3" : tab === "form2" ? "form2" : "summative"].rubricScores ?? emptyForm().rubricScores,
              studentItemRationales: stores[student.id]?.forms[tab === "form3" ? "form3" : tab === "form2" ? "form2" : "summative"].studentItemRationales ?? emptyForm().studentItemRationales,
              overallComment: stores[student.id]?.forms[tab === "form3" ? "form3" : tab === "form2" ? "form2" : "summative"].overallComment ?? "",
              strengthsComment: stores[student.id]?.forms[tab === "form3" ? "form3" : tab === "form2" ? "form2" : "summative"].strengthsComment ?? "",
              nextStepsComment: stores[student.id]?.forms[tab === "form3" ? "form3" : tab === "form2" ? "form2" : "summative"].nextStepsComment ?? "",
              missingInformationComment: stores[student.id]?.forms[tab === "form3" ? "form3" : tab === "form2" ? "form2" : "summative"].missingInformationComment ?? "",
            })}
          />
        )}
      </section>
    </main>
  );
}
