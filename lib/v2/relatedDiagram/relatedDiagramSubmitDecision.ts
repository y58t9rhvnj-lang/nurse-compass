/**
 * Pure submit-gate contract for related_diagram_submissions.
 * Mirrors submit_related_diagram_submission. Tests cover this function;
 * the SQL RPC is the transactional implementation.
 */

export type RelatedDiagramSubmitError =
  | "unauthorized"
  | "validation"
  | "not_found"
  | "not_open"
  | "conflict"
  | "stale_related_diagram"
  | "stale_form3"
  | "wrong_milestone_type"
  | "no_related_diagram"
  | "no_form3";

export type RelatedDiagramSubmitInput = {
  milestoneId: string;
  caseId: string;
  expectedRelatedDiagramVersion: number;
  expectedForm3Version: number;
  clientRequestId?: string | null;
};

export type RelatedDiagramSubmitWorld = {
  nowIso: string;
  actor: {
    userId: string;
    role: string;
    organizationId: string;
    academicYear: number;
    isActive: boolean;
  } | null;
  milestone: {
    id: string;
    organizationId: string;
    cycleId: string;
    milestoneType: string;
    status: string;
    opensAt: string | null;
    deadlineAt: string;
    caseId: string;
    cycleOrganizationId: string;
  } | null;
  draft: {
    id: string;
    userId: string;
    organizationId: string;
    academicYear: number;
    caseId: string;
    version: number;
    status: string;
    canvasSchemaVersion: string;
    knowledgeGroupId: string | null;
    knowledgeVersion: string | null;
    semanticGraph: unknown;
    routeScene: unknown | null;
  } | null;
  form3: {
    id: string;
    userId: string;
    caseId: string;
    version: number;
    payload: unknown;
  } | null;
  existingByClientRequestId: {
    id: string;
    submissionNumber: number;
    submittedAt: string;
    timingStatus: "on_time" | "late";
    lateReviewStatus: "pending" | "approved" | "rejected" | null;
    diagramSnapshot: unknown;
  } | null;
  latestSubmissionNumber: number;
};

export type RelatedDiagramSubmitDecision =
  | {
      ok: true;
      idempotent: true;
      submissionId: string;
      submissionNumber: number;
      submittedAt: string;
      timingStatus: "on_time" | "late";
      lateReviewStatus: "pending" | "approved" | "rejected" | null;
    }
  | {
      ok: true;
      idempotent: false;
      nextSubmissionNumber: number;
      timingStatus: "on_time" | "late";
      lateReviewStatus: "pending" | null;
      sourceVersions: {
        relatedDiagram: number;
        form3: number;
        knowledgeVersion: string | null;
      };
      form3Snapshot: unknown | null;
      form3SnapshotRef: string | null;
      relatedDiagramId: string;
      routeScene: unknown | null;
      graph: unknown;
    }
  | {
      ok: false;
      error: RelatedDiagramSubmitError;
      message: string;
    };

/** Editor UI only. Not a server-side security check. */
export function canOpenRelatedDiagramSubmitDialog(persistStatus: string): boolean {
  return persistStatus === "saved";
}

export function decideRelatedDiagramSubmit(
  input: RelatedDiagramSubmitInput,
  world: RelatedDiagramSubmitWorld,
): RelatedDiagramSubmitDecision {
  const actor = world.actor;
  if (
    !actor ||
    !actor.isActive ||
    actor.role !== "student" ||
    !actor.organizationId
  ) {
    return { ok: false, error: "unauthorized", message: "student login required" };
  }
  if (
    !input.milestoneId ||
    !input.caseId.trim() ||
    !Number.isInteger(input.expectedRelatedDiagramVersion) ||
    input.expectedRelatedDiagramVersion < 1
  ) {
    return { ok: false, error: "validation", message: "提出内容を確認してください。" };
  }
  if (
    !Number.isInteger(input.expectedForm3Version) ||
    input.expectedForm3Version < 1
  ) {
    return {
      ok: false,
      error: "no_form3",
      message: "様式3を保存してから、関連図を提出してください。",
    };
  }

  const milestone = world.milestone;
  if (!milestone || milestone.id !== input.milestoneId) {
    return {
      ok: false,
      error: "not_found",
      message: "提出課題が見つかりません",
    };
  }
  if (milestone.organizationId !== actor.organizationId) {
    return { ok: false, error: "unauthorized", message: "unauthorized" };
  }
  if (milestone.milestoneType !== "related_diagram") {
    return {
      ok: false,
      error: "wrong_milestone_type",
      message: "この課題は関連図提出から提出してください。",
    };
  }
  if (
    milestone.cycleOrganizationId !== actor.organizationId ||
    milestone.caseId !== input.caseId
  ) {
    return { ok: false, error: "unauthorized", message: "unauthorized" };
  }
  if (milestone.status !== "open") {
    return {
      ok: false,
      error: "not_open",
      message: "この提出課題は現在受付を終了しています。",
    };
  }
  const now = Date.parse(world.nowIso);
  if (milestone.opensAt && now < Date.parse(milestone.opensAt)) {
    return {
      ok: false,
      error: "not_open",
      message: "この提出課題はまだ受付開始前です。",
    };
  }

  const requestId = input.clientRequestId?.trim() || null;
  if (requestId && world.existingByClientRequestId) {
    const existing = world.existingByClientRequestId;
    return {
      ok: true,
      idempotent: true,
      submissionId: existing.id,
      submissionNumber: existing.submissionNumber,
      submittedAt: existing.submittedAt,
      timingStatus: existing.timingStatus,
      lateReviewStatus: existing.lateReviewStatus,
    };
  }

  const draft = world.draft;
  if (!draft) {
    return {
      ok: false,
      error: "no_related_diagram",
      message: "関連図が保存されていません。先に保存してください。",
    };
  }
  if (
    draft.userId !== actor.userId ||
    draft.organizationId !== actor.organizationId ||
    draft.academicYear !== actor.academicYear ||
    draft.caseId !== input.caseId
  ) {
    return { ok: false, error: "unauthorized", message: "unauthorized" };
  }
  if (draft.version !== input.expectedRelatedDiagramVersion) {
    return {
      ok: false,
      error: "stale_related_diagram",
      message: "関連図が更新されています。内容を保存し、提出内容を再確認してください。",
    };
  }

  const form3 = world.form3;
  if (!form3) {
    return {
      ok: false,
      error: "no_form3",
      message: "様式3を保存してから、関連図を提出してください。",
    };
  }
  if (form3.userId !== actor.userId || form3.caseId !== input.caseId) {
    return { ok: false, error: "unauthorized", message: "unauthorized" };
  }
  if (form3.version !== input.expectedForm3Version) {
    return {
      ok: false,
      error: "stale_form3",
      message: "様式3が更新されています。提出内容を再確認してください。",
    };
  }

  const late = now >= Date.parse(milestone.deadlineAt);
  return {
    ok: true,
    idempotent: false,
    nextSubmissionNumber: world.latestSubmissionNumber + 1,
    timingStatus: late ? "late" : "on_time",
    lateReviewStatus: late ? "pending" : null,
    sourceVersions: {
      relatedDiagram: draft.version,
      form3: form3.version,
      knowledgeVersion: draft.knowledgeVersion,
    },
    form3Snapshot: form3?.payload ?? null,
    form3SnapshotRef: form3 ? `${form3.id}:v${form3.version}` : null,
    relatedDiagramId: draft.id,
    routeScene: draft.routeScene,
    graph: draft.semanticGraph,
  };
}
