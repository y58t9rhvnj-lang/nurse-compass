"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { EDITOR_TOOLBAR_HEIGHT_PX } from "@/lib/v2/relatedDiagram/editorUiState";

function ToolbarSep() {
  return (
    <span
      data-rd-toolbar-sep
      aria-hidden
      className="mx-1 hidden h-6 w-px shrink-0 bg-[#E5E5EA] min-[1280px]:block"
    />
  );
}

export default function RelatedDiagramEditorToolbar({
  percent,
  onReset100,
  onFit,
  onPrint,
  onUndo,
  onRedo,
  canUndo,
  canRedo,
  title,
  caseLabel,
  form3Open,
  onOpenForm3,
  onAddCard,
  addCardOpen = false,
  onArrange,
  canArrange = true,
  showArrange = true,
  showForm3 = true,
  showAddCard = true,
  persistStatus,
  persistLabel,
  onSave,
  canSave = false,
  onGoToSubmit,
  onBack,
  devTitle,
  renaming = false,
  renameDraft = "",
  onRenameDraftChange,
  onRenameCommit,
  onRenameCancel,
  onStartRename,
}: {
  percent: number;
  onReset100: () => void;
  onFit: () => void;
  onPrint: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  title: string;
  caseLabel: string;
  form3Open: boolean;
  onOpenForm3: () => void;
  onAddCard: () => void;
  addCardOpen?: boolean;
  onArrange: () => void;
  canArrange?: boolean;
  showArrange?: boolean;
  showForm3?: boolean;
  showAddCard?: boolean;
  persistStatus?: "unsaved" | "saving" | "saved" | "conflict" | "error" | "unsupported";
  persistLabel?: string;
  onSave?: () => void;
  canSave?: boolean;
  onGoToSubmit?: () => void;
  onBack?: () => void;
  /** DEV workspaces only. Production Student Editor omits this and does not render the badge. */
  devTitle?: string;
  renaming?: boolean;
  renameDraft?: string;
  onRenameDraftChange?: (value: string) => void;
  onRenameCommit?: () => void;
  onRenameCancel?: () => void;
  onStartRename?: () => void;
}) {
  const [overflowOpen, setOverflowOpen] = useState(false);
  const overflowRef = useRef<HTMLDivElement | null>(null);

  const addCard = () => {
    onAddCard();
    setOverflowOpen(false);
  };

  useEffect(() => {
    if (!overflowOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (overflowRef.current?.contains(target)) return;
      setOverflowOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOverflowOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [overflowOpen]);

  return (
    <header
      data-rd-toolbar
      data-rd-editor-toolbar
      className="rd-no-print relative z-50 w-full min-w-0 shrink-0 overflow-visible border-b border-[#E5E5EA] bg-white"
    >
      <div
        data-rd-toolbar-row
        className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-1 overflow-visible px-2 py-1 min-[900px]:h-[52px] min-[900px]:flex-nowrap min-[900px]:py-0 min-[1280px]:gap-2 min-[1280px]:px-3"
        style={{ minHeight: EDITOR_TOOLBAR_HEIGHT_PX }}
      >
        <div
          data-rd-toolbar-left
          className="flex shrink-0 items-center gap-2 max-[899px]:contents"
        >
        {onBack ? (
        <button
          type="button"
          data-rd-back
          onClick={onBack}
          aria-label="戻る"
          className="inline-flex h-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-0.5 rounded-xl px-2 text-[15px] font-semibold text-[#0A6CD6] hover:bg-[#F2F2F7] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0A6CD6] max-[899px]:order-1"
        >
          <ChevronLeft className="h-5 w-5 shrink-0" strokeWidth={2} aria-hidden />
          <span className="pr-1">戻る</span>
        </button>
        ) : null}
        {showForm3 ? (
        <button
          type="button"
          data-rd-form3-open
          aria-label="様式3"
          aria-expanded={form3Open}
          onClick={onOpenForm3}
          className="inline-flex h-[44px] min-h-[44px] shrink-0 items-center rounded-lg border border-[#E5E5EA] px-3 text-[14px] text-[#1D1D1F] max-[899px]:order-20 max-[1279px]:px-2"
        >
          様式3
        </button>
        ) : null}
        {showAddCard ? (
        <button
          type="button"
          data-rd-add-card
          aria-label="カードを追加"
          aria-expanded={addCardOpen}
          aria-haspopup="dialog"
          onClick={addCard}
          className="inline-flex h-[44px] min-h-[44px] shrink-0 items-center rounded-lg border border-[#E5E5EA] px-3 text-[14px] text-[#1D1D1F] max-[899px]:order-2 max-[1279px]:px-2"
        >
          ＋カード
        </button>
        ) : null}
        <ToolbarSep />
        <div
          data-rd-history-group
          className="flex shrink-0 items-center gap-1 max-[899px]:order-21"
        >
          <button
            type="button"
            data-rd-undo
            aria-label="一手戻る"
            disabled={!canUndo}
            onClick={onUndo}
            className="h-[44px] min-h-[44px] min-w-[44px] rounded-lg border border-[#E5E5EA] bg-white text-[16px] text-[#1D1D1F] disabled:opacity-40"
          >
            ↶
          </button>
          <button
            type="button"
            data-rd-redo
            aria-label="一手進む"
            disabled={!canRedo}
            onClick={onRedo}
            className="h-[44px] min-h-[44px] min-w-[44px] rounded-lg border border-[#E5E5EA] bg-white text-[16px] text-[#1D1D1F] disabled:opacity-40"
          >
            ↷
          </button>
          {showArrange ? (
          <button
            type="button"
            data-rd-arrange
            aria-label="関連図を整える"
            disabled={!canArrange}
            onClick={onArrange}
            className="inline-flex h-[44px] min-h-[44px] shrink-0 items-center rounded-lg border border-[#E5E5EA] bg-white px-3 text-[13px] text-[#1D1D1F] disabled:opacity-40 max-[1279px]:px-2"
          >
            関連図を整える
          </button>
          ) : null}
        </div>
        {onSave ? (
        <div
          data-rd-save-group
          className="flex shrink-0 items-center gap-1 max-[899px]:order-3"
        >
          <button
            type="button"
            data-rd-save
            data-rd-persist-status={persistStatus}
            aria-label="関連図を保存"
            disabled={!canSave}
            onClick={onSave}
            className="inline-flex h-[44px] min-h-[44px] min-w-[44px] shrink-0 items-center rounded-lg border border-[#E5E5EA] bg-white px-3 text-[13px] text-[#1D1D1F] disabled:opacity-40 max-[1279px]:px-2"
          >
            保存
          </button>
          {persistLabel ? (
            <span
              data-rd-persist-label
              className="max-w-[5rem] shrink-0 truncate text-[11px] text-[#6E6E73] min-[900px]:max-w-[7.5rem]"
            >
              {persistLabel}
            </span>
          ) : null}
        </div>
        ) : null}
        {onGoToSubmit ? (
        <button
          type="button"
          data-rd-go-submit
          aria-label="提出へ"
          onClick={onGoToSubmit}
          className="inline-flex h-[44px] min-h-[44px] shrink-0 items-center rounded-lg bg-[#0A5FCC] px-3 text-[13px] font-medium text-white max-[899px]:order-3 max-[1279px]:px-2"
        >
          提出へ
        </button>
        ) : null}
        </div>
        <div
          data-rd-toolbar-wrap
          aria-hidden
          className="hidden max-[899px]:order-10 max-[899px]:block max-[899px]:h-0 max-[899px]:w-full max-[899px]:basis-full"
        />
        <div
          data-rd-toolbar-title
          className="min-w-0 flex-1 overflow-hidden max-[899px]:order-4"
        >
          {renaming ? (
            <div
              data-rd-toolbar-rename
              className="flex min-w-0 items-center gap-1"
            >
              <input
                aria-label="キャンバス名"
                value={renameDraft}
                onChange={(event) => onRenameDraftChange?.(event.target.value)}
                className="h-9 min-w-0 flex-1 rounded-lg border border-[#E5E5EA] px-2 text-[14px] text-[#1D1D1F]"
              />
              <button
                type="button"
                data-rd-rename-commit
                onClick={onRenameCommit}
                className="inline-flex h-[44px] shrink-0 items-center px-2 text-[13px] font-medium text-[#0A6CD6]"
              >
                完了
              </button>
              <button
                type="button"
                data-rd-rename-cancel
                onClick={onRenameCancel}
                className="inline-flex h-[44px] shrink-0 items-center px-2 text-[13px] text-[#6E6E73]"
              >
                キャンセル
              </button>
            </div>
          ) : (
            <h1 className="truncate text-[15px] font-semibold leading-tight text-[#1D1D1F]">
              {title}
              {caseLabel ? (
                <span className="ml-2 hidden font-normal text-[#6E6E73] min-[900px]:inline">
                  {caseLabel}
                </span>
              ) : null}
              {onStartRename ? (
                <button
                  type="button"
                  data-rd-rename-start
                  aria-label="名前を変更"
                  onClick={onStartRename}
                  className="ml-2 font-normal text-[13px] text-[#0A6CD6]"
                >
                  改名
                </button>
              ) : null}
            </h1>
          )}
        </div>
        <div
          data-rd-toolbar-right
          className="flex shrink-0 items-center gap-2 max-[899px]:contents"
        >
        {devTitle ? (
          <>
            <span
              data-rd-dev-badge
              title={devTitle}
              className="hidden shrink-0 rounded bg-[#F2F2F7] px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-[#6E6E73] min-[1280px]:inline"
            >
              DEV
            </span>
            <ToolbarSep />
          </>
        ) : null}
        <div
          data-rd-zoom-group
          className="flex shrink-0 items-center gap-1 rounded-lg bg-[#F2F2F7] px-1 max-[899px]:order-22"
        >
          <span
            data-rd-zoom-percent
            className="px-1 tabular-nums text-[13px] font-medium text-[#1D1D1F]"
            aria-live="polite"
            aria-label={`現在倍率 ${percent}%`}
          >
            {percent}%
          </span>
          <button
            type="button"
            data-rd-zoom-100
            aria-label="実際の100%表示"
            onClick={onReset100}
            className="h-[44px] min-h-[44px] rounded-lg px-3 text-[13px] text-[#1D1D1F] max-[1279px]:px-2"
          >
            100%
          </button>
          <button
            type="button"
            data-rd-zoom-fit
            aria-label="A3全体を画面に合わせる"
            onClick={onFit}
            className="h-[44px] min-h-[44px] rounded-lg bg-[#0A5FCC] px-3 text-[13px] font-medium text-white max-[1279px]:px-2"
          >
            全体表示
          </button>
        </div>
        <button
          type="button"
          data-rd-print
          onClick={onPrint}
          className="hidden h-[44px] min-h-[44px] shrink-0 items-center rounded-lg border border-[#E5E5EA] px-3 text-[13px] text-[#1D1D1F] max-[1279px]:px-2 min-[900px]:inline-flex"
        >
          印刷
        </button>
        <div
          ref={overflowRef}
          className="relative z-[60] shrink-0 max-[899px]:order-5 min-[900px]:hidden"
        >
          <button
            type="button"
            data-rd-toolbar-overflow
            aria-label="その他の操作"
            aria-expanded={overflowOpen}
            aria-haspopup="menu"
            onPointerDown={(event) => {
              event.stopPropagation();
            }}
            onClick={() => setOverflowOpen((open) => !open)}
            className="inline-flex h-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-[#E5E5EA] text-[16px] text-[#1D1D1F] touch-manipulation"
          >
            ⋯
          </button>
          {overflowOpen ? (
            <div
              data-rd-toolbar-overflow-menu
              role="menu"
              className="absolute right-0 top-full z-[60] mt-1 min-w-[160px] rounded-lg border border-[#E5E5EA] bg-white p-1 shadow-lg"
            >
              <button
                type="button"
                role="menuitem"
                data-rd-print-overflow
                className="flex min-h-[44px] w-full items-center rounded-md px-3 text-left text-[14px] text-[#1D1D1F]"
                onClick={() => {
                  onPrint();
                  setOverflowOpen(false);
                }}
              >
                印刷
              </button>
            </div>
          ) : null}
        </div>
        </div>
      </div>
    </header>
  );
}
