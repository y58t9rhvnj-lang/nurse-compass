"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import {
  completeTeacherAssessmentReviewAction,
  getTeacherAssessmentReviewAction,
  reopenTeacherAssessmentReviewAction,
  returnTeacherAssessmentReviewAction,
  revokeReturnedAssessmentReviewAction,
  saveAndCompleteTeacherAssessmentReviewAction,
  saveTeacherAssessmentReviewDraftAction,
} from "@/app/v2/actions/assessmentReviewWrite";
import TeacherAiEvaluationCandidatePanel from "@/components/v2/assessment/TeacherAiEvaluationCandidatePanel";
import type { AssessmentReviewRow } from "@/lib/v2/assessment/assessmentReviewRepository";
import { isAssessmentReviewCurrentlyReturned } from "@/lib/v2/assessment/assessmentReviewStatus";
import {
  ASSESSMENT_RUBRIC_KEYS,
  ASSESSMENT_RUBRIC_LABELS,
  ASSESSMENT_RUBRIC_LEVELS,
  canCompleteAssessmentReview,
  emptyRubricScores,
  sanitizeComment,
  type AssessmentRubricKey,
  type AssessmentRubricScores,
} from "@/lib/v2/assessment/assessmentRubric";
import { formatAssessmentDateTimeJa } from "@/lib/v2/assessment/formatAssessmentDate";
import {
  buildTeacherTimingDisplayLines,
  formatTeacherTimingDisplayText,
} from "@/lib/v2/assessment/teacherReviewTimingDisplay";
import type { AssessmentTimingStatus } from "@/lib/v2/assessment/types";

type CandidateInfo = {
  submissionId: string;
  submissionNumber: number;
  submittedAt: string;
  timingStatus: AssessmentTimingStatus;
  deadlineAtAtSubmit: string | null;
};

type FormBaseline = {
  rubricScores: AssessmentRubricScores;
  overallComment: string;
  strengthsComment: string;
  nextStepsComment: string;
  missingInformationComment: string;
  privateNote: string;
};

type PendingNav =
  | { kind: "close" }
  | { kind: "student"; studentId: string }
  | { kind: "list" };

type Props = {
  milestoneId: string;
  milestoneTitle: string;
  milestoneDeadlineAt: string;
  studentId: string;
  studentDisplayName: string;
  candidate: CandidateInfo | null;
  viewingSubmissionId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentIdsOrdered: string[];
  onNavigateStudent: (studentId: string) => void;
  onNavigateList: () => void;
  /** 親が dirty を知る（一覧戻るリンク等） */
  onDirtyChange?: (dirty: boolean) => void;
  /** インクリメントで一覧へ戻る dirty 確認を開く */
  listNavRequestId?: number;
  /** overlay: 従来の開閉パネル。embedded: 最終提出の常時分割 */
  layout?: "overlay" | "embedded";
  /** 旧AI評価を初期状態で折りたたむ。学生別画面では非表示にする */
  collapseLegacyAi?: boolean;
  hideLegacyAi?: boolean;
  /** 概要以外では教員の正式評価入力を隠す（状態は保持） */
  teacherFormVisible?: boolean;
  /** 既存の提出評価を閲覧のみで保全する */
  preserveReadOnly?: boolean;
};

type SaveState =
  | { kind: "idle" }
  | { kind: "saving" }
  | { kind: "saved"; at: string }
  | { kind: "error"; message: string }
  | { kind: "conflict"; message: string };

function statusBadge(
  status: "draft" | "completed" | "returned" | "return_revoked" | null,
) {
  if (status === "returned") {
    return (
      <span className="rounded-full bg-sky-100 px-2.5 py-0.5 text-xs font-medium text-sky-900">
        返却済み
      </span>
    );
  }
  if (status === "return_revoked") {
    return (
      <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
        返却取消済み
      </span>
    );
  }
  if (status === "completed") {
    return (
      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-900">
        評価確定
      </span>
    );
  }
  if (status === "draft") {
    return (
      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
        下書き
      </span>
    );
  }
  return (
    <span className="rounded-full bg-slate-50 px-2.5 py-0.5 text-xs text-slate-500">
      未作成
    </span>
  );
}

function buildBaseline(input: FormBaseline): FormBaseline {
  return {
    rubricScores: { ...emptyRubricScores(), ...input.rubricScores },
    overallComment: sanitizeComment(input.overallComment),
    strengthsComment: sanitizeComment(input.strengthsComment),
    nextStepsComment: sanitizeComment(input.nextStepsComment),
    missingInformationComment: sanitizeComment(
      input.missingInformationComment,
    ),
    privateNote: sanitizeComment(input.privateNote),
  };
}

function baselinesEqual(a: FormBaseline, b: FormBaseline): boolean {
  for (const key of ASSESSMENT_RUBRIC_KEYS) {
    const av = a.rubricScores[key] ?? null;
    const bv = b.rubricScores[key] ?? null;
    if (av !== bv) return false;
  }
  return (
    a.overallComment === b.overallComment &&
    a.strengthsComment === b.strengthsComment &&
    a.nextStepsComment === b.nextStepsComment &&
    a.missingInformationComment === b.missingInformationComment &&
    a.privateNote === b.privateNote
  );
}

function scoreChipClass(selected: boolean): string {
  if (selected) {
    return "border-2 border-slate-900 bg-slate-900 font-semibold text-white disabled:border-slate-900 disabled:bg-slate-900 disabled:font-semibold disabled:text-white disabled:opacity-100";
  }
  return "border border-slate-300 bg-white font-semibold text-slate-900 disabled:border-slate-300 disabled:bg-white disabled:text-slate-900 disabled:opacity-100";
}

/**
 * 評価パネルを左右分割するか。
 * 分割 media 条件:
 *   (min-width: 900px) and (orientation: landscape), (min-width: 1100px)
 * iPad 横向きで lg(1024) 未満の実効幅でも split する。
 */
const SPLIT_REVIEW_MQ =
  "(min-width: 900px) and (orientation: landscape), (min-width: 1100px)";

function useSplitReviewLayout(): boolean | null {
  const [matches, setMatches] = useState<boolean | null>(null);
  useEffect(() => {
    const mq = window.matchMedia(SPLIT_REVIEW_MQ);
    const apply = () => setMatches(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    // iPad Safari: orientation / visualViewport 変化で MQ が遅れないよう補助
    window.addEventListener("orientationchange", apply);
    window.addEventListener("resize", apply);
    const vv = window.visualViewport;
    vv?.addEventListener("resize", apply);
    return () => {
      mq.removeEventListener("change", apply);
      window.removeEventListener("orientationchange", apply);
      window.removeEventListener("resize", apply);
      vv?.removeEventListener("resize", apply);
    };
  }, []);
  return matches;
}

/** 評価パネル表示中に背景スクロールを止め、閉じたら位置を復元する（狭い画面の modal 時のみ） */
function useBodyScrollLock(
  locked: boolean,
  anchorRef: React.RefObject<HTMLElement | null>,
) {
  const scrollYRef = useRef(0);
  const ancestorScrollRef = useRef<
    Array<{ el: HTMLElement; top: number; overflow: string; overscroll: string }>
  >([]);

  useEffect(() => {
    if (!locked) return;

    scrollYRef.current = window.scrollY;
    const { body, documentElement } = document;
    const previous = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      width: body.style.width,
      overscrollBehavior: body.style.overscrollBehavior,
      htmlOverscroll: documentElement.style.overscrollBehavior,
      touchAction: body.style.touchAction,
    };

    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollYRef.current}px`;
    body.style.width = "100%";
    body.style.overscrollBehavior = "none";
    body.style.touchAction = "none";
    documentElement.style.overscrollBehavior = "none";

    const lockedAncestors: typeof ancestorScrollRef.current = [];
    let cur: HTMLElement | null = anchorRef.current?.parentElement ?? null;
    while (cur && cur !== document.documentElement) {
      const cs = window.getComputedStyle(cur);
      if (
        /(auto|scroll)/.test(cs.overflowY) ||
        /(auto|scroll)/.test(cs.overflow)
      ) {
        lockedAncestors.push({
          el: cur,
          top: cur.scrollTop,
          overflow: cur.style.overflow,
          overscroll: cur.style.overscrollBehavior,
        });
        cur.style.overflow = "hidden";
        cur.style.overscrollBehavior = "none";
      }
      cur = cur.parentElement;
    }
    ancestorScrollRef.current = lockedAncestors;

    return () => {
      body.style.overflow = previous.overflow;
      body.style.position = previous.position;
      body.style.top = previous.top;
      body.style.width = previous.width;
      body.style.overscrollBehavior = previous.overscrollBehavior;
      body.style.touchAction = previous.touchAction;
      documentElement.style.overscrollBehavior = previous.htmlOverscroll;
      window.scrollTo(0, scrollYRef.current);
      for (const item of ancestorScrollRef.current) {
        item.el.style.overflow = item.overflow;
        item.el.style.overscrollBehavior = item.overscroll;
        item.el.scrollTop = item.top;
      }
      ancestorScrollRef.current = [];
    };
  }, [locked, anchorRef]);
}

export default function TeacherAssessmentReviewPanel({
  milestoneId,
  milestoneTitle,
  milestoneDeadlineAt,
  studentId,
  studentDisplayName,
  candidate,
  viewingSubmissionId,
  open,
  onOpenChange,
  studentIdsOrdered,
  onNavigateStudent,
  onNavigateList,
  onDirtyChange,
  listNavRequestId = 0,
  layout = "overlay",
  collapseLegacyAi = false,
  hideLegacyAi = true,
  teacherFormVisible = true,
  preserveReadOnly = false,
}: Props) {
  const embedded = layout === "embedded";
  const [review, setReview] = useState<AssessmentReviewRow | null>(null);
  const [rubricScores, setRubricScores] =
    useState<AssessmentRubricScores>(emptyRubricScores());
  const [overallComment, setOverallComment] = useState("");
  const [strengthsComment, setStrengthsComment] = useState("");
  const [nextStepsComment, setNextStepsComment] = useState("");
  const [missingInformationComment, setMissingInformationComment] =
    useState("");
  const [privateNote, setPrivateNote] = useState("");
  const [baseUpdatedAt, setBaseUpdatedAt] = useState<string | null>(null);
  const [completedByName, setCompletedByName] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<SaveState>({ kind: "idle" });
  const [showLegend, setShowLegend] = useState(false);
  const [pending, startTransition] = useTransition();
  const [baseline, setBaseline] = useState<FormBaseline>(() =>
    buildBaseline({
      rubricScores: emptyRubricScores(),
      overallComment: "",
      strengthsComment: "",
      nextStepsComment: "",
      missingInformationComment: "",
      privateNote: "",
    }),
  );
  const [pendingNav, setPendingNav] = useState<PendingNav | null>(null);
  const [revokeReason, setRevokeReason] = useState("");
  const [revokeDialogOpen, setRevokeDialogOpen] = useState(false);
  const panelScrollRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  /** 進行中の get を無効化するための世代。mutation 成功時に進めて stale 上書きを防ぐ */
  const fetchGenRef = useRef(0);

  const isSplitReview = useSplitReviewLayout();
  const panelOpen = embedded || open;
  // 分割表示時は body/祖先スクロールをロックしない（未計測時もロックしない）
  useBodyScrollLock(panelOpen && !embedded && isSplitReview === false, rootRef);

  const readOnly = preserveReadOnly || review?.status === "completed";
  const currentlyReturned = Boolean(
    review && isAssessmentReviewCurrentlyReturned(review),
  );
  const returnRevoked = Boolean(
    review?.returnedAt && review.returnRevokedAt,
  );
  const candidateSubmissionId = candidate?.submissionId ?? null;

  const currentForm = useMemo(
    () =>
      buildBaseline({
        rubricScores,
        overallComment,
        strengthsComment,
        nextStepsComment,
        missingInformationComment,
        privateNote,
      }),
    [
      rubricScores,
      overallComment,
      strengthsComment,
      nextStepsComment,
      missingInformationComment,
      privateNote,
    ],
  );

  const dirty = !readOnly && !baselinesEqual(baseline, currentForm);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  const viewingIsCandidate = Boolean(
    candidate &&
      viewingSubmissionId &&
      viewingSubmissionId === candidate.submissionId,
  );

  const navIndex = studentIdsOrdered.indexOf(studentId);
  const prevStudentId =
    navIndex > 0 ? studentIdsOrdered[navIndex - 1] ?? null : null;
  const nextStudentId =
    navIndex >= 0 && navIndex < studentIdsOrdered.length - 1
      ? studentIdsOrdered[navIndex + 1] ?? null
      : null;

  const applyReview = useCallback(
    (
      row: AssessmentReviewRow | null,
      names?: { completedByDisplayName?: string | null },
    ) => {
      setReview(row);
      if (names && "completedByDisplayName" in names) {
        setCompletedByName(names.completedByDisplayName ?? null);
      }
      if (row) {
        const nextScores = { ...emptyRubricScores(), ...row.rubricScores };
        setRubricScores(nextScores);
        setOverallComment(row.overallComment);
        setStrengthsComment(row.strengthsComment);
        setNextStepsComment(row.nextStepsComment);
        setMissingInformationComment(row.missingInformationComment);
        setPrivateNote(row.privateNote);
        setBaseUpdatedAt(row.updatedAt);
        setBaseline(
          buildBaseline({
            rubricScores: nextScores,
            overallComment: row.overallComment,
            strengthsComment: row.strengthsComment,
            nextStepsComment: row.nextStepsComment,
            missingInformationComment: row.missingInformationComment,
            privateNote: row.privateNote,
          }),
        );
      } else {
        const empty = emptyRubricScores();
        setRubricScores(empty);
        setOverallComment("");
        setStrengthsComment("");
        setNextStepsComment("");
        setMissingInformationComment("");
        setPrivateNote("");
        setBaseUpdatedAt(null);
        setCompletedByName(null);
        setBaseline(
          buildBaseline({
            rubricScores: empty,
            overallComment: "",
            strengthsComment: "",
            nextStepsComment: "",
            missingInformationComment: "",
            privateNote: "",
          }),
        );
      }
    },
    [],
  );

  /** Action が返した review を正本にする（進行中 fetch を無効化） */
  const commitReviewFromAction = useCallback(
    (
      row: AssessmentReviewRow,
      names?: { completedByDisplayName?: string | null },
    ) => {
      fetchGenRef.current += 1;
      applyReview(row, names);
    },
    [applyReview],
  );

  const loadReviewFromServer = useCallback(() => {
    const submissionId = candidateSubmissionId;
    if (!submissionId) {
      fetchGenRef.current += 1;
      applyReview(null);
      setLoadError(null);
      return;
    }
    const gen = ++fetchGenRef.current;
    // startTransition(async) は pending が張り付き前後ナビを常時 disabled にする
    void (async () => {
      setLoadError(null);
      const res = await getTeacherAssessmentReviewAction({
        milestoneId,
        studentId,
        submissionId,
      });
      if (gen !== fetchGenRef.current) return;
      if (!res.ok) {
        setLoadError(res.message);
        return;
      }
      applyReview(res.review, {
        completedByDisplayName: res.completedByDisplayName,
      });
      setSaveState({ kind: "idle" });
    })();
  }, [
    applyReview,
    candidateSubmissionId,
    milestoneId,
    studentId,
  ]);

  // candidate / student 変更時は前の学生の評価を残さず、サーバから再取得する
  useEffect(() => {
    applyReview(null);
    setSaveState({ kind: "idle" });
    setLoadError(null);
    loadReviewFromServer();
  }, [applyReview, loadReviewFromServer]);

  const reload = loadReviewFromServer;

  useEffect(() => {
    if (!panelOpen) return;
    panelScrollRef.current?.scrollTo({ top: 0 });
  }, [panelOpen, studentId]);

  const requestClose = useCallback(() => {
    if (pendingNav != null || revokeDialogOpen || saveState.kind === "saving") {
      return;
    }
    if (dirty) {
      setPendingNav({ kind: "close" });
      return;
    }
    onOpenChange(false);
  }, [
    dirty,
    onOpenChange,
    pendingNav,
    revokeDialogOpen,
    saveState.kind,
  ]);

  useEffect(() => {
    if (!panelOpen || embedded) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [embedded, panelOpen, requestClose]);

  useEffect(() => {
    if (!panelOpen || !dirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty, panelOpen]);

  const setScore = (key: AssessmentRubricKey, value: number | null) => {
    if (readOnly) return;
    setRubricScores((prev) => ({ ...prev, [key]: value }));
  };

  const payload = () => ({
    milestoneId,
    studentId,
    submissionId: candidate!.submissionId,
    reviewId: review?.id ?? null,
    baseUpdatedAt,
    rubricScores,
    overallComment,
    strengthsComment,
    nextStepsComment,
    missingInformationComment,
    privateNote,
  });

  const saveDraftAsync = async (): Promise<boolean> => {
    if (!candidate || readOnly) return false;
    setSaveState({ kind: "saving" });
    try {
      const res = await saveTeacherAssessmentReviewDraftAction(payload());
      if (!res.ok) {
        setSaveState(
          res.kind === "conflict"
            ? { kind: "conflict", message: res.message }
            : { kind: "error", message: res.message },
        );
        return false;
      }
      commitReviewFromAction(res.review, {
        completedByDisplayName: completedByName,
      });
      setSaveState({
        kind: "saved",
        at: formatAssessmentDateTimeJa(res.review.updatedAt),
      });
      return true;
    } catch {
      setSaveState({
        kind: "error",
        message: "下書きの保存に失敗しました。もう一度お試しください。",
      });
      return false;
    }
  };

  const onSaveDraft = () => {
    if (!candidate || readOnly || pending) return;
    startTransition(async () => {
      await saveDraftAsync();
    });
  };

  const onComplete = () => {
    if (!candidate || readOnly || pending) return;
    if (
      !canCompleteAssessmentReview({
        overallComment,
        rubricScores,
      })
    ) {
      setSaveState({
        kind: "error",
        message:
          "評価を確定するには、総合コメントまたは評価項目を1つ以上入力してください。",
      });
      return;
    }
    const ok = window.confirm(
      "この評価を確定します。\n学生への返却はまだ行われません。",
    );
    if (!ok) return;
    setSaveState({ kind: "saving" });
    startTransition(async () => {
      try {
        const res = review?.id
          ? await completeTeacherAssessmentReviewAction({
              ...payload(),
              reviewId: review.id,
              baseUpdatedAt: baseUpdatedAt!,
            })
          : await saveAndCompleteTeacherAssessmentReviewAction(payload());
        if (!res.ok) {
          setSaveState(
            res.kind === "conflict"
              ? { kind: "conflict", message: res.message }
              : { kind: "error", message: res.message },
          );
          return;
        }
        commitReviewFromAction(res.review);
        setSaveState({
          kind: "saved",
          at: formatAssessmentDateTimeJa(res.review.updatedAt),
        });
        // 確定者名のみ補完（applyReview はしない）
        const gen = fetchGenRef.current;
        const named = await getTeacherAssessmentReviewAction({
          milestoneId,
          studentId,
          submissionId: candidate.submissionId,
        });
        if (gen !== fetchGenRef.current || !named.ok) return;
        setCompletedByName(named.completedByDisplayName);
      } catch {
        setSaveState({
          kind: "error",
          message: "評価の確定に失敗しました。もう一度お試しください。",
        });
      }
    });
  };

  const onReopen = () => {
    if (!candidate || !review || review.status !== "completed" || pending) {
      return;
    }
    if (currentlyReturned) {
      setSaveState({
        kind: "error",
        message:
          "返却済みの評価は、先に返却を取り消してから下書きに戻せます。",
      });
      return;
    }
    const ok = window.confirm(
      "評価を下書きに戻して編集できるようにしますか？",
    );
    if (!ok) return;
    setSaveState({ kind: "saving" });
    startTransition(async () => {
      try {
        const res = await reopenTeacherAssessmentReviewAction({
          milestoneId,
          studentId,
          submissionId: candidate.submissionId,
          reviewId: review.id,
          baseUpdatedAt: baseUpdatedAt!,
        });
        if (!res.ok) {
          setSaveState(
            res.kind === "conflict"
              ? { kind: "conflict", message: res.message }
              : { kind: "error", message: res.message },
          );
          return;
        }
        // Action 戻り値を正本。stale get を無効化し、reload しない
        commitReviewFromAction(res.review, {
          completedByDisplayName: completedByName,
        });
        setSaveState({ kind: "idle" });
      } catch {
        setSaveState({
          kind: "error",
          message: "下書きへの戻しに失敗しました。もう一度お試しください。",
        });
      }
    });
  };

  const onReturnToStudent = () => {
    if (
      !candidate ||
      !review ||
      review.status !== "completed" ||
      currentlyReturned ||
      pending
    ) {
      return;
    }
    const ok = window.confirm(
      "この評価を学生へ返却します。\n返却後、学生は評価とコメントを閲覧できます。",
    );
    if (!ok) return;
    setSaveState({ kind: "saving" });
    startTransition(async () => {
      try {
        const res = await returnTeacherAssessmentReviewAction({
          milestoneId,
          studentId,
          submissionId: candidate.submissionId,
          reviewId: review.id,
          baseUpdatedAt: baseUpdatedAt!,
        });
        if (!res.ok) {
          setSaveState(
            res.kind === "conflict"
              ? { kind: "conflict", message: res.message }
              : { kind: "error", message: res.message },
          );
          return;
        }
        commitReviewFromAction(res.review, {
          completedByDisplayName: completedByName,
        });
        setSaveState({
          kind: "saved",
          at: formatAssessmentDateTimeJa(res.review.updatedAt),
        });
      } catch {
        setSaveState({
          kind: "error",
          message: "学生への返却に失敗しました。もう一度お試しください。",
        });
      }
    });
  };

  const onConfirmRevokeReturn = () => {
    if (
      !candidate ||
      !review ||
      !currentlyReturned ||
      pending
    ) {
      return;
    }
    const reason = revokeReason.trim();
    if (reason.length < 1 || reason.length > 1000) {
      setSaveState({
        kind: "error",
        message: "取消理由は1〜1000文字で入力してください。",
      });
      return;
    }
    setSaveState({ kind: "saving" });
    startTransition(async () => {
      try {
        const res = await revokeReturnedAssessmentReviewAction({
          milestoneId,
          studentId,
          submissionId: candidate.submissionId,
          reviewId: review.id,
          baseUpdatedAt: baseUpdatedAt!,
          reason,
        });
        if (!res.ok) {
          setSaveState(
            res.kind === "conflict"
              ? { kind: "conflict", message: res.message }
              : { kind: "error", message: res.message },
          );
          return;
        }
        commitReviewFromAction(res.review, {
          completedByDisplayName: completedByName,
        });
        setRevokeDialogOpen(false);
        setRevokeReason("");
        setSaveState({ kind: "idle" });
      } catch {
        setSaveState({
          kind: "error",
          message: "返却の取消に失敗しました。もう一度お試しください。",
        });
      }
    });
  };

  const executePendingNav = (nav: PendingNav) => {
    setPendingNav(null);
    if (nav.kind === "close") {
      onOpenChange(false);
      return;
    }
    if (nav.kind === "list") {
      onNavigateList();
      return;
    }
    onNavigateStudent(nav.studentId);
  };

  /** 確認中のナビ要求は1件に固定（差し替え禁止） */
  const navBlocked =
    pendingNav != null || revokeDialogOpen || saveState.kind === "saving";

  const requestNav = (nav: PendingNav) => {
    if (navBlocked) return;
    if (dirty) {
      setPendingNav(nav);
      return;
    }
    executePendingNav(nav);
  };

  useEffect(() => {
    if (listNavRequestId <= 0) return;
    // dirty / revoke 確認中はページ側「一覧へ戻る」からの二重要求を無視
    if (pendingNav != null || revokeDialogOpen) return;
    if (dirty) {
      setPendingNav({ kind: "list" });
      return;
    }
    onNavigateList();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signal only; lock via pendingNav/revoke
  }, [listNavRequestId]);

  const onConfirmSaveAndGo = () => {
    if (!pendingNav) return;
    const nav = pendingNav;
    startTransition(async () => {
      const ok = await saveDraftAsync();
      if (!ok) return;
      executePendingNav(nav);
    });
  };

  const onConfirmDiscardAndGo = () => {
    if (!pendingNav) return;
    const nav = pendingNav;
    applyReview(review, { completedByDisplayName: completedByName });
    // baseline を現 review に戻す（破棄）
    if (review) {
      applyReview(review, { completedByDisplayName: completedByName });
    } else {
      applyReview(null);
    }
    executePendingNav(nav);
  };

  const preserveBanner = preserveReadOnly ? (
    <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
      <p className="font-semibold">保全中の提出評価</p>
      <p className="mt-1">この内容は閲覧のみです。新しい最終総括へは転記しません。</p>
    </div>
  ) : null;

  const completedBanner =
    readOnly && review && !preserveReadOnly ? (
      <div
        className={`rounded-lg border px-3 py-2 text-xs ${
          currentlyReturned
            ? "border-sky-200 bg-sky-50 text-sky-950"
            : returnRevoked
              ? "border-amber-200 bg-amber-50 text-amber-950"
              : "border-emerald-200 bg-emerald-50 text-emerald-950"
        }`}
      >
        <p className="font-semibold">
          {currentlyReturned
            ? "学生へ返却済み"
            : returnRevoked
              ? "返却取消済み（評価確定）"
              : "評価確定済み"}
        </p>
        <p className="mt-1">
          確定日時：
          {review.completedAt
            ? formatAssessmentDateTimeJa(review.completedAt)
            : "—"}
        </p>
        <p>確定者：{completedByName ?? "—"}</p>
        {currentlyReturned && review.returnedAt ? (
          <p className="mt-1">
            返却日時：{formatAssessmentDateTimeJa(review.returnedAt)}
          </p>
        ) : null}
        {returnRevoked && review.returnRevokedAt ? (
          <p className="mt-1">
            取消日時：{formatAssessmentDateTimeJa(review.returnRevokedAt)}
          </p>
        ) : null}
        <p className="mt-1 opacity-90">
          {currentlyReturned
            ? "編集するには、先に返却を取り消してください。"
            : "この評価を編集する場合は、下書きに戻してください。"}
        </p>
      </div>
    ) : null;

  const scoreButtons = (key: AssessmentRubricKey) => (
    <div className="mt-1.5 flex flex-wrap gap-1.5">
      <button
        type="button"
        disabled={readOnly || pending}
        aria-pressed={rubricScores[key] == null}
        className={`flex h-11 min-w-11 items-center justify-center rounded-lg text-sm ${scoreChipClass(
          rubricScores[key] == null,
        )}`}
        onClick={() => setScore(key, null)}
        title="未入力"
      >
        —
      </button>
      {ASSESSMENT_RUBRIC_LEVELS.map((l) => {
        const selected = rubricScores[key] === l.value;
        return (
          <button
            key={l.value}
            type="button"
            disabled={readOnly || pending}
            aria-pressed={selected}
            title={l.label}
            className={`flex h-11 min-w-11 items-center justify-center rounded-lg text-sm ${scoreChipClass(
              selected,
            )}`}
            onClick={() => setScore(key, l.value)}
          >
            {l.value}
          </button>
        );
      })}
    </div>
  );

  const legacyAiPanel = candidate ? (
    <TeacherAiEvaluationCandidatePanel
      milestoneId={milestoneId}
      studentId={studentId}
      submissionId={candidate.submissionId}
      reviewId={review?.id ?? null}
      reviewUpdatedAt={baseUpdatedAt}
      teacherScores={rubricScores}
      readOnly={readOnly || currentlyReturned}
      onAdopted={() => {
        startTransition(async () => {
          const res = await getTeacherAssessmentReviewAction({
            milestoneId,
            studentId,
            submissionId: candidate.submissionId,
          });
          if (!res.ok) {
            setSaveState({ kind: "error", message: res.message });
            return;
          }
          applyReview(res.review, {
            completedByDisplayName: res.completedByDisplayName,
          });
          setSaveState({
            kind: "saved",
            at: new Date().toISOString(),
          });
        });
      }}
    />
  ) : null;

  const formBody: ReactNode = !candidate ? (
    <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-4 text-sm text-slate-600">
      現在、評価対象となる提出はありません。
    </p>
  ) : !teacherFormVisible ? (
    <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
      教員の正式評価、コメント、確定、返却は概要タブで行います。
    </p>
  ) : (
    <>
      {hideLegacyAi ? null : collapseLegacyAi ? (
        <details className="mb-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <summary className="cursor-pointer select-none text-sm font-medium text-slate-700">
            旧AI評価
          </summary>
          <div className="mt-2">{legacyAiPanel}</div>
        </details>
      ) : (
        legacyAiPanel
      )}

      <div
        data-teacher-evaluation-pane="assessment"
        className="mb-3 flex items-center justify-between gap-2"
      >
        <p className="text-xs font-medium text-slate-700">教員の正式評価</p>
        <button
          type="button"
          className="min-h-11 text-xs text-sky-700 underline"
          onClick={() => setShowLegend((v) => !v)}
        >
          {showLegend ? "段階の説明を閉じる" : "段階の説明"}
        </button>
      </div>
      {showLegend ? (
        <ul className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          {ASSESSMENT_RUBRIC_LEVELS.map((l) => (
            <li key={l.value}>
              {l.value}：{l.label}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="space-y-4">
        {ASSESSMENT_RUBRIC_KEYS.map((key) => (
          <div key={key}>
            <p className="text-sm font-medium text-slate-900">
              {ASSESSMENT_RUBRIC_LABELS[key]}
            </p>
            {scoreButtons(key)}
          </div>
        ))}
      </div>

      <div className="mt-6 space-y-3">
        <CommentField
          label="総合コメント"
          value={overallComment}
          onChange={setOverallComment}
          readOnly={readOnly || pending}
        />
        <CommentField
          label="良かった点"
          value={strengthsComment}
          onChange={setStrengthsComment}
          readOnly={readOnly || pending}
        />
        <CommentField
          label="次に考えてほしいこと"
          value={nextStepsComment}
          onChange={setNextStepsComment}
          readOnly={readOnly || pending}
        />
        <CommentField
          label="不足情報・再確認事項"
          value={missingInformationComment}
          onChange={setMissingInformationComment}
          readOnly={readOnly || pending}
        />
        <div>
          <label className="text-sm font-medium text-slate-900">
            教員メモ
            <span className="ml-1 text-xs font-normal text-slate-500">
              （内部専用・学生返却対象外）
            </span>
          </label>
          <textarea
            className="mt-1 min-h-24 w-full rounded-lg border border-amber-200 bg-amber-50/40 px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
            value={privateNote}
            disabled={readOnly || pending}
            maxLength={3000}
            onChange={(e) => setPrivateNote(e.target.value)}
          />
        </div>
      </div>
    </>
  );

  const timingText = candidate
    ? formatTeacherTimingDisplayText(
        buildTeacherTimingDisplayLines({
          timingStatus: candidate.timingStatus,
          submittedAt: candidate.submittedAt,
          currentDeadlineAt: milestoneDeadlineAt,
          deadlineAtAtSubmit: candidate.deadlineAtAtSubmit,
        }),
      )
    : null;

  const footerActions: ReactNode = (
    <div className="sticky bottom-0 shrink-0 space-y-2 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      {saveState.kind === "saving" || pending ? (
        <p className="text-xs text-slate-500">保存中…</p>
      ) : null}
      {saveState.kind === "saved" ? (
        <p className="text-xs text-emerald-800">保存済み（{saveState.at}）</p>
      ) : null}
      {review && saveState.kind === "idle" && review.status === "draft" ? (
        <p className="text-xs text-slate-500">
          最終保存：{formatAssessmentDateTimeJa(review.updatedAt)}
        </p>
      ) : null}
      {saveState.kind === "error" || saveState.kind === "conflict" ? (
        <p className="text-xs text-rose-800">{saveState.message}</p>
      ) : null}
      {saveState.kind === "conflict" ? (
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 text-sm"
          onClick={() => reload()}
        >
          再読み込み
        </button>
      ) : null}

      {candidate && !readOnly ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            disabled={pending}
            className="flex min-h-11 flex-1 items-center justify-center rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-800 disabled:opacity-50"
            onClick={onSaveDraft}
          >
            下書き保存
          </button>
          <button
            type="button"
            disabled={pending}
            className="flex min-h-11 flex-1 items-center justify-center rounded-lg bg-emerald-700 text-sm font-medium text-white disabled:opacity-50"
            onClick={onComplete}
          >
            評価を確定
          </button>
        </div>
      ) : null}
      {candidate && readOnly && !preserveReadOnly && !currentlyReturned ? (
        <button
          type="button"
          disabled={pending}
          className="flex min-h-11 w-full items-center justify-center rounded-lg bg-sky-700 text-sm font-medium text-white disabled:opacity-50"
          onClick={onReturnToStudent}
        >
          学生へ返却
        </button>
      ) : null}
      {candidate && readOnly && !preserveReadOnly && currentlyReturned ? (
        <button
          type="button"
          disabled={pending}
          className="flex min-h-11 w-full items-center justify-center rounded-lg border border-amber-400 bg-amber-50 text-sm font-medium text-amber-950 disabled:opacity-50"
          onClick={() => {
            setRevokeReason("");
            setRevokeDialogOpen(true);
          }}
        >
          返却を取り消す
        </button>
      ) : null}
      {candidate && readOnly && !preserveReadOnly && !currentlyReturned ? (
        <button
          type="button"
          disabled={pending}
          className="flex min-h-11 w-full items-center justify-center rounded-lg border border-slate-300 text-sm font-medium disabled:opacity-50"
          onClick={onReopen}
        >
          下書きに戻して編集
        </button>
      ) : null}
    </div>
  );

  const revokeDialog =
    revokeDialogOpen ? (
      <div className="absolute inset-0 z-30 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center">
        <div
          role="alertdialog"
          aria-labelledby="revoke-return-title"
          className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl"
        >
          <p
            id="revoke-return-title"
            className="text-sm font-semibold text-slate-900"
          >
            学生への返却を取り消します。
            <br />
            学生画面ではこの評価が表示されなくなります。
          </p>
          <label className="mt-3 block text-xs font-medium text-slate-700">
            取消理由（必須）
            <textarea
              className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              maxLength={1000}
              value={revokeReason}
              onChange={(e) => setRevokeReason(e.target.value)}
              placeholder="取消理由を入力"
            />
          </label>
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={pending || revokeReason.trim().length < 1}
              className="flex min-h-11 items-center justify-center rounded-lg bg-amber-700 text-sm font-medium text-white disabled:opacity-50"
              onClick={onConfirmRevokeReturn}
            >
              返却を取り消す
            </button>
            <button
              type="button"
              className="flex min-h-11 items-center justify-center rounded-lg text-sm text-slate-600"
              onClick={() => {
                setRevokeDialogOpen(false);
                setRevokeReason("");
              }}
            >
              キャンセル
            </button>
          </div>
        </div>
      </div>
    ) : null;

  const dirtyDialog =
    pendingNav != null ? (
      <div className="absolute inset-0 z-20 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center">
        <div
          role="alertdialog"
          aria-labelledby="dirty-nav-title"
          className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl"
        >
          <p id="dirty-nav-title" className="text-sm font-semibold text-slate-900">
            保存していない評価内容があります。
            <br />
            このまま移動すると入力内容は失われます。
          </p>
          <div className="mt-4 flex flex-col gap-2">
            {candidate && !readOnly ? (
              <button
                type="button"
                disabled={pending}
                className="flex min-h-11 items-center justify-center rounded-lg bg-slate-900 text-sm font-medium text-white disabled:opacity-50"
                onClick={onConfirmSaveAndGo}
              >
                下書き保存して移動
              </button>
            ) : null}
            <button
              type="button"
              className="flex min-h-11 items-center justify-center rounded-lg border border-slate-300 text-sm font-medium"
              onClick={onConfirmDiscardAndGo}
            >
              保存せず移動
            </button>
            <button
              type="button"
              className="flex min-h-11 items-center justify-center rounded-lg text-sm text-slate-600"
              onClick={() => setPendingNav(null)}
            >
              キャンセル
            </button>
          </div>
        </div>
      </div>
    ) : null;

  const reviewDisplayStatus:
    | "draft"
    | "completed"
    | "returned"
    | "return_revoked"
    | null = !review
    ? null
    : currentlyReturned
      ? "returned"
      : returnRevoked
        ? "return_revoked"
        : review.status === "completed"
          ? "completed"
          : "draft";

  return (
    <div ref={rootRef} className={embedded ? "flex min-h-0 flex-col" : undefined}>
      {!embedded ? (
        <div className="flex flex-wrap items-center gap-2">
          {open ? (
            <button
              type="button"
              className="flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800"
              onClick={requestClose}
            >
              評価を閉じる
            </button>
          ) : (
            <button
              type="button"
              className="flex min-h-11 items-center rounded-lg bg-slate-900 px-4 text-sm font-medium text-white"
              onClick={() => onOpenChange(true)}
            >
              評価を開く
            </button>
          )}
          {!candidate ? (
            <span className="rounded-full bg-slate-50 px-2.5 py-0.5 text-xs text-slate-500">
              評価対象なし
            </span>
          ) : (
            statusBadge(reviewDisplayStatus)
          )}
          {loadError ? (
            <span className="text-xs text-rose-700">{loadError}</span>
          ) : null}
        </div>
      ) : null}
      {!embedded && !open && !candidate ? (
        <p className="mt-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
          現在、評価対象となる提出はありません。
        </p>
      ) : null}

      <div
        className={
          embedded
            ? "flex min-h-0 flex-col"
            : !open
              ? "pointer-events-none fixed inset-0 z-50 hidden"
              : isSplitReview === false
                ? "fixed inset-0 z-50 flex flex-col"
                : "pointer-events-none fixed inset-0 z-50 flex flex-row"
        }
        aria-hidden={!panelOpen}
      >
        {/* modal 時のみ backdrop（split / 未計測時は左提出物操作のためスモークなし） */}
        {!embedded && isSplitReview === false ? (
          <button
            type="button"
            aria-label="評価パネルを閉じる"
            className="absolute inset-0 bg-slate-900/40"
            onClick={requestClose}
          />
        ) : null}

        <aside
          role={!embedded && isSplitReview === false ? "dialog" : "complementary"}
          aria-modal={!embedded && isSplitReview === false ? true : undefined}
          aria-label="評価入力"
          className={
            embedded
              ? "relative flex min-h-0 flex-col bg-white"
              : isSplitReview === false
                ? "pointer-events-auto relative z-10 ml-auto mt-auto flex h-[min(92dvh,100%)] w-full flex-col rounded-t-2xl border-slate-200 bg-white shadow-xl"
                : "pointer-events-auto relative z-10 ml-auto flex h-dvh w-[clamp(26.25rem,42vw,35rem)] min-w-[26.25rem] max-w-[35rem] flex-col border-l border-slate-200 bg-white shadow-xl"
          }
          onClick={(e) => e.stopPropagation()}
          onTouchMove={
            !embedded && isSplitReview === false ? (e) => e.stopPropagation() : undefined
          }
        >
          <div className="sticky top-0 z-10 shrink-0 space-y-2 border-b border-slate-100 bg-white px-3 py-2.5 sm:px-4">
            {/* 1行目: 閉じる + 前後ナビ + 学生 */}
            <div className="flex flex-nowrap items-center gap-1.5">
              {!embedded ? (
              <button
                type="button"
                className="flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={navBlocked}
                onClick={requestClose}
              >
                閉じる
              </button>
              ) : null}
              <button
                type="button"
                aria-label="学生提出一覧へ戻る"
                className="flex h-11 shrink-0 items-center justify-center rounded-lg border border-slate-300 px-2.5 text-sm font-medium text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={navBlocked}
                onClick={() => requestNav({ kind: "list" })}
              >
                一覧
              </button>
              <button
                type="button"
                aria-label="前の学生"
                disabled={!prevStudentId || navBlocked}
                className="flex h-11 shrink-0 items-center justify-center gap-0.5 rounded-lg border border-slate-300 px-2 text-sm font-semibold text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                onClick={() => {
                  if (!prevStudentId) return;
                  requestNav({ kind: "student", studentId: prevStudentId });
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
                  {navIndex >= 0
                    ? `${navIndex + 1} / ${studentIdsOrdered.length}`
                    : `— / ${studentIdsOrdered.length}`}
                </p>
              </div>
              <button
                type="button"
                aria-label="次の学生"
                disabled={!nextStudentId || navBlocked}
                className="flex h-11 shrink-0 items-center justify-center gap-0.5 rounded-lg border border-slate-300 px-2 text-sm font-semibold text-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
                onClick={() => {
                  if (!nextStudentId) return;
                  requestNav({ kind: "student", studentId: nextStudentId });
                }}
              >
                <span className="hidden sm:inline">次</span>
                <span aria-hidden>→</span>
              </button>
            </div>

            {/* 2行目: 状態・課題・提出回 */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
              {!candidate ? (
                <span className="rounded-full bg-slate-50 px-2 py-0.5 text-slate-500">
                  評価対象なし
                </span>
              ) : (
                statusBadge(reviewDisplayStatus)
              )}
              <span className="truncate">{milestoneTitle}</span>
              {candidate ? (
                <span className="shrink-0 text-slate-500">
                  第{candidate.submissionNumber}回
                </span>
              ) : null}
            </div>

            {candidate ? (
              <details className="text-xs text-slate-600">
                <summary className="cursor-pointer select-none text-slate-500">
                  評価対象の詳細
                </summary>
                <dl className="mt-1.5 space-y-1 rounded-lg bg-slate-50 px-2.5 py-2">
                  <div>
                    <dt className="inline text-slate-500">提出日時：</dt>
                    <dd className="inline">
                      {formatAssessmentDateTimeJa(candidate.submittedAt)}
                    </dd>
                  </div>
                  <div className="break-all">
                    <dt className="inline text-slate-500">提出ID：</dt>
                    <dd className="inline font-mono text-[11px]">
                      {candidate.submissionId}
                    </dd>
                  </div>
                  {timingText ? (
                    <dd className="whitespace-pre-line leading-snug text-slate-700">
                      {timingText}
                    </dd>
                  ) : null}
                </dl>
              </details>
            ) : null}

            {candidate && !viewingIsCandidate ? (
              <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs text-amber-950">
                現在閲覧中の提出は評価対象ではありません。
                <br />
                評価は第{candidate.submissionNumber}
                回提出に対して記録されます。
              </p>
            ) : null}
            {preserveBanner}
            {candidate && readOnly && !preserveReadOnly ? completedBanner : null}
          </div>

          <div
            ref={panelScrollRef}
            className={
              embedded
                ? "px-4 py-3"
                : "min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-3 [-webkit-overflow-scrolling:touch]"
            }
            style={embedded ? undefined : { touchAction: "pan-y" }}
          >
            {formBody}
          </div>

          {teacherFormVisible ? footerActions : null}
          {dirtyDialog}
          {revokeDialog}
        </aside>
      </div>
    </div>
  );
}

/** 親から一覧へ戻る前に dirty 確認させるためのヘルパー型 */
export type ReviewPanelNavRequest = PendingNav;

function CommentField({
  label,
  value,
  onChange,
  readOnly,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  readOnly: boolean;
}) {
  return (
    <div>
      <label className="text-sm font-medium text-slate-900">{label}</label>
      <textarea
        className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-900 disabled:bg-slate-50"
        value={value}
        disabled={readOnly}
        maxLength={3000}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}
