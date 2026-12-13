"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import StudentFeedbackWorkspace from "@/components/v2/assessment/StudentFeedbackWorkspace";
import RelatedDiagramDevFixtureWorkspace from "@/components/v2/relatedDiagram/RelatedDiagramDevFixtureWorkspace";
import RelatedDiagramAiJudgmentPanel from "@/components/v2/relatedDiagram/RelatedDiagramAiJudgmentPanel";
import RelatedDiagramTeacherStudentDetailClient from "@/components/v2/relatedDiagram/RelatedDiagramTeacherStudentDetailClient";
import {
  EVAL_DEMO_MILESTONE_ID,
  EVAL_DEMO_STUDENT_A_ID,
  EVAL_DEMO_STUDENT_B_ID,
} from "@/lib/v2/relatedDiagram/evalDemo/evalDemoIds";
import {
  createRelatedDiagramEvalDemoStore,
  EVAL_DEMO_STUDENT_A_ACTOR,
  EVAL_DEMO_STUDENT_B_ACTOR,
  EVAL_DEMO_TEACHER_ACTOR,
  type EvalDemoActor,
  type RelatedDiagramEvalDemoStore,
} from "@/lib/v2/relatedDiagram/evalDemo/evalDemoStore";

type Role = "student-a" | "student-b" | "teacher";
type StudentPane = "editor" | "feedback";
type TeacherPane = "review" | "ai-judgment";

function actorFor(role: Role): EvalDemoActor {
  if (role === "student-a") return EVAL_DEMO_STUDENT_A_ACTOR;
  if (role === "student-b") return EVAL_DEMO_STUDENT_B_ACTOR;
  return EVAL_DEMO_TEACHER_ACTOR;
}

function studentIdFor(role: Role): string {
  return role === "student-b" ? EVAL_DEMO_STUDENT_B_ID : EVAL_DEMO_STUDENT_A_ID;
}

export default function RelatedDiagramEvalDemoWorkspace() {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  if (!mounted) {
    return (
      <div className="fixed inset-0 flex flex-col bg-[#F5F5F7]">
        <div className="shrink-0 border-b border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
          <p className="text-[15px] font-semibold">デモ・保存先は模擬データ</p>
          <p className="mt-1 text-[12px]">読み込み中…</p>
        </div>
      </div>
    );
  }
  return <RelatedDiagramEvalDemoWorkspaceReady />;
}

function RelatedDiagramEvalDemoWorkspaceReady() {
  const [store, setStore] = useState(() => createRelatedDiagramEvalDemoStore());
  useSyncExternalStore(
    store.subscribe.bind(store),
    () => store.revision,
    () => 0,
  );
  const [role, setRole] = useState<Role>("student-a");
  const [studentPane, setStudentPane] = useState<StudentPane>("editor");
  const [teacherStudentId, setTeacherStudentId] = useState(EVAL_DEMO_STUDENT_A_ID);
  const [teacherPane, setTeacherPane] = useState<TeacherPane>("review");
  const actor = actorFor(role);
  const persistIdentity = useMemo(
    () => store.persistIdentityFor(studentIdFor(role)),
    [role, store],
  );

  const submitApi = useMemo(
    () => ({
      preview: async (input: { assessmentMilestoneId: string }) =>
        store.preview(actor, input.assessmentMilestoneId),
      submit: async (input: {
        assessmentMilestoneId: string;
        expectedRelatedDiagramVersion: number;
        expectedForm3Version: number;
        clientRequestId?: string | null;
      }) => store.submit(actor, input),
    }),
    [actor, store],
  );

  const teacherAdapters = useMemo(
    () => ({
      getDetail: async (input: {
        milestoneId: string;
        studentId: string;
        viewingSubmissionId?: string | null;
      }) => store.teacherDetail(EVAL_DEMO_TEACHER_ACTOR, input),
      listRows: async (milestoneId: string) =>
        store.listTeacherRows(EVAL_DEMO_TEACHER_ACTOR, milestoneId),
      saveDraft: async (
        input: Parameters<RelatedDiagramEvalDemoStore["saveReviewDraft"]>[1],
      ) => store.saveReviewDraft(EVAL_DEMO_TEACHER_ACTOR, input),
      complete: async (
        input: Parameters<RelatedDiagramEvalDemoStore["completeReview"]>[1],
      ) => store.completeReview(EVAL_DEMO_TEACHER_ACTOR, input),
      returnReview: async (
        input: Parameters<RelatedDiagramEvalDemoStore["returnReview"]>[1],
      ) => store.returnReview(EVAL_DEMO_TEACHER_ACTOR, input),
      revoke: async (
        input: Parameters<RelatedDiagramEvalDemoStore["revokeReview"]>[1],
      ) => store.revokeReview(EVAL_DEMO_TEACHER_ACTOR, input),
      reviewLate: async (input: {
        submissionId: string;
        decision: "approved" | "rejected";
        note?: string | null;
      }) => store.reviewLate(EVAL_DEMO_TEACHER_ACTOR, input),
    }),
    [store],
  );

  const teacherDetail = store.teacherDetail(EVAL_DEMO_TEACHER_ACTOR, {
    milestoneId: EVAL_DEMO_MILESTONE_ID,
    studentId: teacherStudentId,
  });

  return (
    <div className="fixed inset-0 flex flex-col bg-[#F5F5F7]">
      <div className="shrink-0 border-b border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
        <p className="text-[15px] font-semibold">デモ・保存先は模擬データ</p>
        <p className="mt-1 text-[12px]">
          本番DBには接続・書き込みしません。様式3は架空データを事前投入してあるので、関連図を保存すれば提出できます。提出後も下書きは編集でき、受付中は再提出できます（様式2・3と同じ。正本25の
          SUBMITTED_LOCKED は未採用の提案です）。締切後は late /
          pending として受け付けます。評価中・返却後の再提出を止めるかは未決です。
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {(
            [
              ["student-a", "学生A"],
              ["student-b", "学生B"],
              ["teacher", "教員"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`min-h-11 rounded-lg px-3 text-sm ${
                role === id
                  ? "bg-amber-900 text-white"
                  : "border border-amber-300 bg-white"
              }`}
              onClick={() => setRole(id)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className="min-h-11 rounded-lg border border-amber-300 bg-white px-3 text-sm"
            onClick={() => store.setNowIso("2026-11-22T00:00:00.000Z")}
          >
            締切を過ぎたことにする
          </button>
          <button
            type="button"
            className="min-h-11 rounded-lg border border-amber-300 bg-white px-3 text-sm"
            onClick={() => {
              setStore(createRelatedDiagramEvalDemoStore());
              setRole("student-a");
              setStudentPane("editor");
              setTeacherStudentId(EVAL_DEMO_STUDENT_A_ID);
              setTeacherPane("review");
            }}
          >
            模擬データをリセット
          </button>
        </div>
      </div>

      <div className="shrink-0 flex flex-wrap gap-2 border-b border-slate-200 bg-white px-4 py-3">
      {role !== "teacher" ? (
        <>
          <button
            type="button"
            className={`min-h-11 rounded-lg px-3 text-sm ${
              studentPane === "editor"
                ? "bg-slate-900 text-white"
                : "border border-slate-300 bg-white"
            }`}
            onClick={() => setStudentPane("editor")}
          >
            関連図を編集・提出
          </button>
          <button
            type="button"
            className={`min-h-11 rounded-lg px-3 text-sm ${
              studentPane === "feedback"
                ? "bg-slate-900 text-white"
                : "border border-slate-300 bg-white"
            }`}
            onClick={() => setStudentPane("feedback")}
          >
            返却された評価
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            className={`min-h-11 rounded-lg px-3 text-sm ${
              teacherPane === "review" && teacherStudentId === EVAL_DEMO_STUDENT_A_ID
                ? "bg-slate-900 text-white"
                : "border border-slate-300 bg-white"
            }`}
            onClick={() => {
              setTeacherPane("review");
              setTeacherStudentId(EVAL_DEMO_STUDENT_A_ID);
            }}
          >
            学生Aの提出を見る
          </button>
          <button
            type="button"
            className={`min-h-11 rounded-lg px-3 text-sm ${
              teacherPane === "review" && teacherStudentId === EVAL_DEMO_STUDENT_B_ID
                ? "bg-slate-900 text-white"
                : "border border-slate-300 bg-white"
            }`}
            onClick={() => {
              setTeacherPane("review");
              setTeacherStudentId(EVAL_DEMO_STUDENT_B_ID);
            }}
          >
            学生Bの提出を見る
          </button>
          <button
            type="button"
            className={`min-h-11 rounded-lg px-3 text-sm ${
              teacherPane === "ai-judgment"
                ? "bg-slate-900 text-white"
                : "border border-slate-300 bg-white"
            }`}
            onClick={() => setTeacherPane("ai-judgment")}
          >
            AI判定の確認
          </button>
        </>
      )}
      </div>

      <div className="relative min-h-0 flex-1 overflow-auto">
      {role !== "teacher" && studentPane === "editor" ? (
        <RelatedDiagramDevFixtureWorkspace
          key={studentIdFor(role)}
          showDevIndicator={false}
          showSubmitGuide
          submitMilestoneId={EVAL_DEMO_MILESTONE_ID}
          draftStore={store}
          persistIdentity={persistIdentity}
          submitApi={submitApi}
          onBack={() => setStudentPane("feedback")}
          rootClassName="absolute inset-0 flex min-h-0 min-w-0 flex-col overflow-hidden overscroll-none bg-[#EDEDF0]"
        />
      ) : null}

      {role !== "teacher" && studentPane === "feedback" ? (
        <StudentFeedbackWorkspace
          key={studentIdFor(role)}
          skipForm2
          relatedDiagramSource={{
            list: async () => store.listStudentReturned(actor),
            detail: async (reviewId: string) =>
              store.studentReturnedDetail(actor, reviewId),
          }}
        />
      ) : null}

      {role === "teacher" && teacherPane === "ai-judgment" ? (
        <RelatedDiagramAiJudgmentPanel />
      ) : null}

      {role === "teacher" && teacherPane === "review" && teacherDetail.ok ? (
        <div className="mx-auto w-full max-w-7xl px-4 py-6">
        <RelatedDiagramTeacherStudentDetailClient
          key={teacherStudentId}
          milestoneId={EVAL_DEMO_MILESTONE_ID}
          studentId={teacherStudentId}
          milestone={teacherDetail.milestone}
          student={teacherDetail.student}
          history={teacherDetail.history}
          candidateSubmissionId={teacherDetail.candidateSubmissionId}
          viewingSubmissionId={teacherDetail.viewingSubmissionId}
          isViewingCandidate={teacherDetail.isViewingCandidate}
          review={teacherDetail.review}
          viewingSnapshot={teacherDetail.viewingSnapshot}
          adapters={teacherAdapters}
          hideAiTools
          localAiExchange
          disableRouteSync
          onNavigateList={() => undefined}
        />
        </div>
      ) : null}

      {role === "teacher" && teacherPane === "review" && !teacherDetail.ok ? (
        <p className="px-4 py-6 text-sm text-rose-800">{teacherDetail.message}</p>
      ) : null}
      </div>
    </div>
  );
}
