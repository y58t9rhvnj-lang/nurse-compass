"use client";

import { useMemo } from "react";
import { useSearchParams } from "next/navigation";
import AppShell from "@/components/AppShell";
import SideNav, { STUDENT_NAV_ITEMS } from "@/components/SideNav";
import StudentAnnouncementOverlay from "@/components/v2/announcements/StudentAnnouncementOverlay";
import AnnouncementPlainText from "@/components/v2/announcements/AnnouncementPlainText";
import AssessmentSubmitDialog from "@/components/v2/assessment/AssessmentSubmitDialog";
import FreeCanvasDeleteConfirm from "@/components/v2/freeCanvas/FreeCanvasDeleteConfirm";
import RelatedDiagramDevFixtureWorkspace from "@/components/v2/relatedDiagram/RelatedDiagramDevFixtureWorkspace";
import RelatedDiagramEditorToolbar from "@/components/v2/relatedDiagram/RelatedDiagramEditorToolbar";
import RelatedDiagramLegend from "@/components/v2/relatedDiagram/RelatedDiagramLegend";
import type { Form2Snapshot, Form3Snapshot } from "@/lib/v2/notebook/types";
import type { RelatedDiagramForm3ReadModel } from "@/lib/v2/relatedDiagram/form3AssessmentReadModel";
import type { AssessmentSubmitPreview } from "@/lib/v2/assessment/types";
import { LECTURE_DEMO_USER_ID } from "@/lib/v2/lecture/lectureDemo";

const CAPTURE_IDENTITY = {
  name: "学生",
  subtitle: "撮影用表示",
} as const;

const SAMPLE_ANNOUNCEMENT = {
  id: "manual-capture-announcement",
  title: "実習前の提出について",
  body: "様式2を保存してから、提出画面で提出してください。",
  publishedAt: "2026-09-01T00:00:00.000Z",
  readAt: null,
};

const SAMPLE_PREVIEW: AssessmentSubmitPreview = {
  assessmentMilestoneId: "manual-capture-milestone",
  assessmentCycleId: "manual-capture-cycle",
  cycleTitle: "患者A",
  milestoneTitle: "様式2",
  milestoneType: "form2",
  evaluationType: "formative",
  deadlineAt: "2026-10-10T15:00:00.000Z",
  serverNow: "2026-10-02T09:00:00.000Z",
  wouldBeLate: false,
  submissionScope: {
    includeForm2: true,
    includeForm3: false,
    includeInformationCards: false,
    includeEvidenceLinks: false,
    includeFieldReflections: false,
    includePatientUnderstanding: false,
  },
};

function ShellFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-dvh min-h-0 bg-[#F2F2F7]">
      <aside className="hidden w-[220px] shrink-0 border-r border-[#E5E5EA] bg-white md:block">
        <SideNav
          activeView="ward"
          onNavigate={() => undefined}
          items={STUDENT_NAV_ITEMS}
          identity={CAPTURE_IDENTITY}
          selectedPatientName="患者A"
        />
      </aside>
      <div className="min-w-0 flex-1 overflow-auto">{children}</div>
    </div>
  );
}

export default function ManualCaptureStudio({
  initialForm2,
  initialForm3,
  form3Model,
  canvasTitles,
}: {
  initialForm2: Form2Snapshot | null;
  initialForm3: Form3Snapshot | null;
  form3Model: RelatedDiagramForm3ReadModel;
  canvasTitles: string[];
}) {
  const params = useSearchParams();
  const scene = params.get("scene") ?? "shell";
  const firstTitle = canvasTitles[0] ?? "練習用キャンバス";

  const submitPreview = useMemo(() => SAMPLE_PREVIEW, []);

  if (scene === "rd") {
    return (
      <div data-manual-capture-scene="rd" className="h-dvh">
        <style>{`
          [data-manual-capture-scene="rd"] [data-rd-persist-label] { visibility: hidden !important; }
        `}</style>
        <RelatedDiagramDevFixtureWorkspace
          form3Model={form3Model}
          showDevIndicator={false}
          localCloneOnly
          includeStyleDemo
        />
      </div>
    );
  }

  if (scene === "legend") {
    return (
      <div
        data-manual-capture-scene="legend"
        className="relative h-[320px] w-[280px] bg-white"
      >
        <RelatedDiagramLegend />
      </div>
    );
  }

  if (scene === "toolbar-saved") {
    return (
      <div data-manual-capture-scene="toolbar-saved" className="bg-white">
        <RelatedDiagramEditorToolbar
          percent={100}
          onReset100={() => undefined}
          onFit={() => undefined}
          onPrint={() => undefined}
          onUndo={() => undefined}
          onRedo={() => undefined}
          canUndo
          canRedo={false}
          title="関連図"
          caseLabel="統合失調症の事例"
          form3Open={false}
          onOpenForm3={() => undefined}
          onAddCard={() => undefined}
          onArrange={() => undefined}
          showArrange={false}
          persistStatus="saved"
          persistLabel="保存済み"
          onSave={() => undefined}
          canSave={false}
          onBack={() => undefined}
        />
      </div>
    );
  }

  if (scene === "toolbar-undo") {
    return (
      <div data-manual-capture-scene="toolbar-undo" className="bg-white">
        <RelatedDiagramEditorToolbar
          percent={100}
          onReset100={() => undefined}
          onFit={() => undefined}
          onPrint={() => undefined}
          onUndo={() => undefined}
          onRedo={() => undefined}
          canUndo
          canRedo
          title="関連図"
          caseLabel="統合失調症の事例"
          form3Open={false}
          onOpenForm3={() => undefined}
          onAddCard={() => undefined}
          onArrange={() => undefined}
          showArrange={false}
          persistStatus="unsaved"
          persistLabel=""
          onSave={() => undefined}
          canSave={false}
          onBack={() => undefined}
        />
      </div>
    );
  }

  if (scene === "toolbar-rename") {
    return (
      <div data-manual-capture-scene="toolbar-rename" className="bg-white">
        <RelatedDiagramEditorToolbar
          percent={100}
          onReset100={() => undefined}
          onFit={() => undefined}
          onPrint={() => undefined}
          onUndo={() => undefined}
          onRedo={() => undefined}
          canUndo={false}
          canRedo={false}
          title={firstTitle}
          caseLabel=""
          form3Open={false}
          onOpenForm3={() => undefined}
          onAddCard={() => undefined}
          onArrange={() => undefined}
          showArrange={false}
          showForm3={false}
          persistStatus="saved"
          persistLabel="保存済み"
          onSave={() => undefined}
          canSave={false}
          onBack={() => undefined}
          onStartRename={() => undefined}
        />
      </div>
    );
  }

  if (scene === "toolbar-rename-editing") {
    return (
      <div data-manual-capture-scene="toolbar-rename-editing" className="bg-white">
        <RelatedDiagramEditorToolbar
          percent={100}
          onReset100={() => undefined}
          onFit={() => undefined}
          onPrint={() => undefined}
          onUndo={() => undefined}
          onRedo={() => undefined}
          canUndo={false}
          canRedo={false}
          title={firstTitle}
          caseLabel=""
          form3Open={false}
          onOpenForm3={() => undefined}
          onAddCard={() => undefined}
          onArrange={() => undefined}
          showArrange={false}
          showForm3={false}
          persistStatus="saved"
          persistLabel="保存済み"
          onSave={() => undefined}
          canSave={false}
          onBack={() => undefined}
          renaming
          renameDraft={firstTitle}
          onRenameDraftChange={() => undefined}
          onRenameCommit={() => undefined}
          onRenameCancel={() => undefined}
        />
      </div>
    );
  }

  if (scene === "announce") {
    return (
      <div data-manual-capture-scene="announce" className="relative h-dvh">
        <AppShell
          mode="v2"
          lectureMode
          userId={LECTURE_DEMO_USER_ID}
          identity={CAPTURE_IDENTITY}
          fixedPatientId="A"
          inspectorEnabled
          initialForm2={initialForm2}
          initialForm3={initialForm3}
          initialPatientOverviewText=""
          initialEvidence={[]}
          initialNotes={[]}
        />
        <StudentAnnouncementOverlay
          item={SAMPLE_ANNOUNCEMENT}
          remainingCount={1}
          error={null}
          busy={false}
          onConfirm={() => undefined}
          onDefer={() => undefined}
        />
      </div>
    );
  }

  if (scene === "announce-list") {
    return (
      <ShellFrame>
        <main
          data-manual-capture-scene="announce-list"
          className="min-h-dvh bg-[#F2F2F7] px-5 py-6"
        >
          <h1 className="text-[22px] font-bold text-[#1D1D1F]">お知らせ</h1>
          <ul className="mt-5 space-y-3">
            <li className="rounded-2xl border border-[#EBEBF0] bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[16px] font-semibold text-[#1D1D1F]">
                  {SAMPLE_ANNOUNCEMENT.title}
                </h2>
                <span className="text-[11px] text-[#8E8E93]">確認済み</span>
              </div>
              <div className="mt-2">
                <AnnouncementPlainText text={SAMPLE_ANNOUNCEMENT.body} />
              </div>
            </li>
          </ul>
        </main>
      </ShellFrame>
    );
  }

  if (scene === "canvas-list" || scene === "canvas-rename") {
    const renaming = scene === "canvas-rename";
    return (
      <ShellFrame>
        <main
          data-manual-capture-scene={scene}
          className="mx-auto w-full max-w-3xl px-6 py-10"
        >
          <p className="text-sm text-slate-500">← 病棟ホーム</p>
          <h1 className="mt-2 text-2xl font-bold text-slate-900">
            自由キャンバス
          </h1>
          <div className="mb-6 mt-6 flex items-center justify-between gap-3">
            <p className="text-sm text-slate-600">
              患者Aの関連図とは別です。提出・教員評価の対象にはなりません。
            </p>
            <button
              type="button"
              className="inline-flex min-h-[44px] items-center rounded-lg bg-sky-600 px-4 text-sm font-medium text-white"
            >
              新規作成
            </button>
          </div>
          <ul className="space-y-2">
            {canvasTitles.map((title) => (
              <li
                key={title}
                className="rounded-xl border border-slate-200 bg-white px-4 py-3"
              >
                {renaming ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      defaultValue={title}
                      className="min-h-[44px] flex-1 rounded-lg border border-slate-200 px-3"
                    />
                    <button
                      type="button"
                      className="min-h-[44px] rounded-lg bg-slate-900 px-4 text-sm text-white"
                    >
                      保存
                    </button>
                    <button
                      type="button"
                      className="min-h-[44px] px-3 text-sm text-slate-500"
                    >
                      キャンセル
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      className="min-h-[44px] text-left font-medium text-slate-900"
                    >
                      {title}
                    </button>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="min-h-[44px] text-sm text-slate-500"
                      >
                        名前を変更
                      </button>
                      <button
                        type="button"
                        className="min-h-[44px] text-sm text-rose-600"
                      >
                        削除
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </main>
      </ShellFrame>
    );
  }

  if (scene === "canvas-delete") {
    return (
      <div data-manual-capture-scene="canvas-delete" className="relative h-dvh bg-[#F2F2F7]">
        <FreeCanvasDeleteConfirm
          open
          title={firstTitle}
          onCancel={() => undefined}
          onConfirm={() => undefined}
        />
      </div>
    );
  }

  if (scene === "submit" || scene === "submit-confirm") {
    const confirm = scene === "submit-confirm";
    return (
      <ShellFrame>
        <main
          data-manual-capture-scene={scene}
          className="min-h-dvh bg-[#F2F2F7]"
        >
          <header className="border-b border-[#E5E5EA] bg-white px-5 py-4">
            <h1 className="text-[20px] font-bold text-[#1D1D1F]">提出</h1>
          </header>
          <div className="mx-auto max-w-2xl px-4 py-4">
            <li className="list-none rounded-2xl border border-[#E5E5EA] bg-white p-4">
              <p className="text-[11px] font-medium text-[#6E86A8]">患者A</p>
              <h3 className="mt-0.5 text-[15px] font-semibold">様式2</h3>
              <div className="mt-3 flex flex-col gap-1.5">
                <button
                  type="button"
                  className="flex h-11 w-full items-center justify-center rounded-xl border border-[#E5E5EA] bg-white text-[13px] font-medium text-[#0A84FF]"
                >
                  様式2を確認する
                </button>
                <button
                  type="button"
                  className="flex h-11 w-full items-center justify-center rounded-xl bg-[#0A84FF] text-[13px] font-semibold text-white"
                >
                  提出する
                </button>
              </div>
            </li>
          </div>
          <AssessmentSubmitDialog
            open={confirm}
            preview={submitPreview}
            submitting={false}
            onCancel={() => undefined}
            onConfirm={() => undefined}
          />
        </main>
      </ShellFrame>
    );
  }

  if (scene === "feedback") {
    return (
      <ShellFrame>
        <main
          data-manual-capture-scene="feedback"
          className="min-h-dvh bg-white"
        >
          <header className="border-b border-slate-200 px-4 py-4">
            <h1 className="text-xl font-bold text-slate-900">フィードバック</h1>
          </header>
          <div className="px-4 py-4">
            <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-6 text-sm text-slate-600">
              まだ返却されたフィードバックはありません。
            </p>
          </div>
        </main>
      </ShellFrame>
    );
  }

  return (
    <div data-manual-capture-scene="shell" className="h-dvh">
      <AppShell
        mode="v2"
        lectureMode
        userId={LECTURE_DEMO_USER_ID}
        identity={CAPTURE_IDENTITY}
        fixedPatientId="A"
        inspectorEnabled
        initialForm2={initialForm2}
        initialForm3={initialForm3}
        initialPatientOverviewText=""
        initialEvidence={[]}
        initialNotes={[]}
      />
    </div>
  );
}
