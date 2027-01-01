"use client";

export default function FinalReviewStudentNav({
  studentDisplayName,
  navIndex,
  total,
  prevStudentId,
  nextStudentId,
  onNavigateStudent,
  onNavigateList,
}: {
  studentDisplayName: string;
  navIndex: number;
  total: number;
  prevStudentId: string | null;
  nextStudentId: string | null;
  onNavigateStudent: (studentId: string) => void;
  onNavigateList: () => void;
}) {
  return (
    <div className="sticky top-0 z-10 shrink-0 space-y-2 border-b border-slate-100 bg-white px-3 py-2.5">
      <div className="flex flex-nowrap items-center gap-1.5">
        <button
          type="button"
          aria-label="学生提出一覧へ戻る"
          className="flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-800"
          onClick={onNavigateList}
        >
          一覧
        </button>
        <button
          type="button"
          aria-label="前の学生"
          disabled={!prevStudentId}
          className="flex h-11 shrink-0 items-center justify-center gap-0.5 rounded-lg border border-slate-300 px-2 text-sm font-semibold text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => {
            if (!prevStudentId) return;
            onNavigateStudent(prevStudentId);
          }}
        >
          <span aria-hidden>←</span>
          <span className="hidden sm:inline">前</span>
        </button>
        <div className="min-w-0 flex-1 px-1 text-center">
          <p className="truncate text-sm font-semibold text-slate-900">
            {studentDisplayName}
          </p>
          <p className="text-[11px] tabular-nums text-slate-500">
            {navIndex >= 0 ? `${navIndex + 1} / ${total}` : `— / ${total}`}
          </p>
        </div>
        <button
          type="button"
          aria-label="次の学生"
          disabled={!nextStudentId}
          className="flex h-11 shrink-0 items-center justify-center gap-0.5 rounded-lg border border-slate-300 px-2 text-sm font-semibold text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
          onClick={() => {
            if (!nextStudentId) return;
            onNavigateStudent(nextStudentId);
          }}
        >
          <span className="hidden sm:inline">次</span>
          <span aria-hidden>→</span>
        </button>
      </div>
    </div>
  );
}
