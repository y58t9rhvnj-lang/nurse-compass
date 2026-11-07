/**
 * In-memory related-diagram submit/review store for local demo.
 * Uses the same decision and snapshot functions as production.
 * Never talks to Supabase.
 */
import type {
  TeacherReviewMilestoneSummary,
  TeacherStudentProfile,
  TeacherStudentSubmissionRow,
  TeacherSubmissionHistoryItem,
} from "@/lib/v2/assessment/teacherReviewRepository";
import { defaultScopeForType } from "@/lib/v2/assessment/submissionScope";
import type { RelatedDiagramReviewRow } from "@/lib/v2/relatedDiagram/relatedDiagramReviewRepository";
import type { RelatedDiagramSubmitWarning } from "@/lib/v2/relatedDiagram/relatedDiagramSubmitWarnings";
import type {
  RelatedDiagramDraftStore,
  RelatedDiagramDraftStoreResult,
} from "@/lib/v2/relatedDiagram/relatedDiagramDraftPersistence";
import type {
  RelatedDiagramInsertValues,
  RelatedDiagramRow,
  RelatedDiagramUpdateParams,
} from "@/lib/v2/relatedDiagram/relatedDiagramRecord";
import {
  canCompleteRelatedDiagramReview,
  canReturnRelatedDiagramReview,
  canReviewLateRelatedDiagramSubmission,
  canRevokeRelatedDiagramReview,
  canSaveRelatedDiagramReviewDraft,
  isRelatedDiagramReviewVisibleToStudent,
  pickRelatedDiagramEvaluationCandidateId,
} from "@/lib/v2/relatedDiagram/relatedDiagramReviewDecision";
import {
  relatedDiagramDiagnosticTotal,
  sanitizeRelatedDiagramComment,
  studentVisibleRelatedDiagramReview,
  validateRelatedDiagramRubricInput,
  type RelatedDiagramRubricScores,
} from "@/lib/v2/relatedDiagram/relatedDiagramRubric";
import { collectRelatedDiagramSubmitWarnings } from "@/lib/v2/relatedDiagram/relatedDiagramSubmitWarnings";
import {
  decideRelatedDiagramSubmit,
  type RelatedDiagramSubmitWorld,
} from "@/lib/v2/relatedDiagram/relatedDiagramSubmitDecision";
import {
  buildRelatedDiagramSubmitArtifacts,
  buildRelatedDiagramSubmitDiagramSnapshot,
} from "@/lib/v2/relatedDiagram/relatedDiagramSubmitSnapshot";
import { createEmptySemanticGraph } from "@/lib/v2/relatedDiagram/semanticGraph";
import {
  EVAL_DEMO_CASE_ID,
  EVAL_DEMO_CYCLE_ID,
  EVAL_DEMO_MILESTONE_ID,
  EVAL_DEMO_ORG_ID,
  EVAL_DEMO_STUDENT_A_ID,
  EVAL_DEMO_STUDENT_B_ID,
  EVAL_DEMO_STUDENTS,
  EVAL_DEMO_TEACHER_ID,
} from "./evalDemoIds";

export type EvalDemoActor = {
  userId: string;
  role: "student" | "teacher" | "admin";
  organizationId: string;
  academicYear: number;
  isActive: boolean;
};

export const EVAL_DEMO_STUDENT_A_ACTOR: EvalDemoActor = {
  userId: EVAL_DEMO_STUDENT_A_ID,
  role: "student",
  organizationId: EVAL_DEMO_ORG_ID,
  academicYear: 2026,
  isActive: true,
};

export const EVAL_DEMO_STUDENT_B_ACTOR: EvalDemoActor = {
  userId: EVAL_DEMO_STUDENT_B_ID,
  role: "student",
  organizationId: EVAL_DEMO_ORG_ID,
  academicYear: 2026,
  isActive: true,
};

export const EVAL_DEMO_TEACHER_ACTOR: EvalDemoActor = {
  userId: EVAL_DEMO_TEACHER_ID,
  role: "teacher",
  organizationId: EVAL_DEMO_ORG_ID,
  academicYear: 2026,
  isActive: true,
};

export const EVAL_DEMO_OTHER_TEACHER_ACTOR: EvalDemoActor = {
  userId: "demo-teacher-other",
  role: "teacher",
  organizationId: "other-org",
  academicYear: 2026,
  isActive: true,
};

type DemoForm3 = { id: string; version: number; payload: unknown };

type DemoSubmission = {
  id: string;
  relatedDiagramId: string;
  organizationId: string;
  studentUserId: string;
  academicYear: number;
  caseId: string;
  assessmentCycleId: string;
  assessmentMilestoneId: string;
  submissionNumber: number;
  submittedAt: string;
  timingStatus: "on_time" | "late";
  lateReviewStatus: "pending" | "approved" | "rejected" | null;
  diagramSnapshot: unknown;
  form3Snapshot: unknown;
  form3SnapshotRef: string | null;
  knowledgeSnapshot: unknown;
  sourceVersions: unknown;
  clientRequestId: string | null;
};

export type EvalDemoSubmitPreview = {
  assessmentMilestoneId: string;
  cycleTitle: string;
  milestoneTitle: string;
  relatedDiagramVersion: number | null;
  form3Version: number | null;
  hasRelatedDiagram: boolean;
  hasForm3: boolean;
  cardCount: number;
  connectionCount: number;
  deadlineAt: string;
  opensAt: string | null;
  status: string;
  serverNow: string;
  wouldBeLate: boolean;
  milestoneType: string;
  warnings: RelatedDiagramSubmitWarning[];
};

export type EvalDemoStudentReviewListItem = {
  reviewId: string;
  cycleTitle: string;
  milestoneTitle: string;
  evaluationType: "formative" | "summative";
  submissionNumber: number;
  latestSubmissionNumber: number | null;
  isLatestSubmission: boolean;
  returnedAt: string;
};

type Fail = { ok: false; kind: string; message: string };

function fail(kind: string, message: string): Fail {
  return { ok: false, kind, message };
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function reviewDisplayStatus(row: RelatedDiagramReviewRow) {
  if (row.status === "draft") return "draft" as const;
  if (row.returnedAt && !row.returnRevokedAt) return "returned" as const;
  if (row.returnedAt && row.returnRevokedAt) return "return_revoked" as const;
  return "completed" as const;
}

function commentsOf(input: {
  overallComment?: unknown;
  strengthsComment?: unknown;
  nextStepsComment?: unknown;
  missingInformationComment?: unknown;
  privateNote?: unknown;
}) {
  return {
    overallComment: sanitizeRelatedDiagramComment(input.overallComment),
    strengthsComment: sanitizeRelatedDiagramComment(input.strengthsComment),
    nextStepsComment: sanitizeRelatedDiagramComment(input.nextStepsComment),
    missingInformationComment: sanitizeRelatedDiagramComment(
      input.missingInformationComment,
    ),
    privateNote: sanitizeRelatedDiagramComment(input.privateNote),
  };
}

export class RelatedDiagramEvalDemoStore implements RelatedDiagramDraftStore {
  nowIso: string;
  deadlineAt: string;
  private seq = 0;
  private _revision = 0;
  private records = new Map<string, RelatedDiagramRow>();
  private form3 = new Map<string, DemoForm3>();
  private submissions: DemoSubmission[] = [];
  private reviews: RelatedDiagramReviewRow[] = [];
  private listeners = new Set<() => void>();

  constructor(nowIso = "2026-11-07T00:00:00.000Z") {
    this.nowIso = nowIso;
    this.deadlineAt = "2026-11-21T00:00:00.000Z";
    for (const student of EVAL_DEMO_STUDENTS) {
      this.form3.set(student.id, {
        id: `demo-form3-${student.id}`,
        version: 1,
        payload: { schemaVersion: 2, note: `架空の様式3（${student.displayName}）` },
      });
    }
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  getSnapshot(): this {
    return this;
  }

  get revision(): number {
    return this._revision;
  }

  private emit() {
    this._revision += 1;
    for (const listener of this.listeners) listener();
  }

  private nextId(prefix: string): string {
    this.seq += 1;
    return `${prefix}-${this.seq}`;
  }

  private recordKey(userId: string, caseId: string): string {
    return `${userId}:${caseId}`;
  }

  private requireStaff(actor: EvalDemoActor): Fail | null {
    if (
      !actor.isActive ||
      (actor.role !== "teacher" && actor.role !== "admin")
    ) {
      return fail("unauthorized", "staff login required");
    }
    if (actor.organizationId !== EVAL_DEMO_ORG_ID) {
      return fail("unauthorized", "担当範囲外です。");
    }
    return null;
  }

  async get(userId: string, caseId: string): Promise<RelatedDiagramDraftStoreResult> {
    return {
      row: this.records.get(this.recordKey(userId, caseId)) ?? null,
      error: null,
    };
  }

  async insert(values: RelatedDiagramInsertValues): Promise<RelatedDiagramDraftStoreResult> {
    const key = this.recordKey(values.user_id, values.case_id);
    if (this.records.has(key)) {
      return { row: null, error: { code: "conflict", message: "already exists" } };
    }
    const now = this.nowIso;
    const row: RelatedDiagramRow = {
      id: this.nextId("rd"),
      user_id: values.user_id,
      organization_id: values.organization_id,
      academic_year: values.academic_year,
      case_id: values.case_id,
      assessment_cycle_id: values.assessment_cycle_id ?? EVAL_DEMO_CYCLE_ID,
      status: values.status ?? "draft",
      canvas_schema_version: values.canvas_schema_version ?? "1",
      knowledge_group_id: values.knowledge_group_id ?? "demo-kg",
      knowledge_version: values.knowledge_version ?? "2026.1",
      semantic_graph: clone(values.semantic_graph ?? createEmptySemanticGraph()),
      route_scene: values.route_scene == null ? null : clone(values.route_scene),
      version: 1,
      created_at: now,
      updated_at: now,
    };
    this.records.set(key, row);
    this.emit();
    return { row: clone(row), error: null };
  }

  async update(params: RelatedDiagramUpdateParams): Promise<RelatedDiagramDraftStoreResult> {
    const key = this.recordKey(params.userId, params.caseId);
    const existing = this.records.get(key);
    if (!existing) return { row: null, error: null };
    if (existing.version !== params.expectedVersion) {
      return { row: null, error: null };
    }
    const next: RelatedDiagramRow = {
      ...existing,
      semantic_graph: clone(params.semanticGraph),
      route_scene:
        params.routeScene === undefined
          ? existing.route_scene
          : clone(params.routeScene),
      version: existing.version + 1,
      updated_at: this.nowIso,
      status: params.status ?? existing.status,
    };
    this.records.set(key, next);
    this.emit();
    return { row: clone(next), error: null };
  }

  persistIdentityFor(studentId: string) {
    return {
      userId: studentId,
      organizationId: EVAL_DEMO_ORG_ID,
      academicYear: 2026,
      caseId: EVAL_DEMO_CASE_ID,
    };
  }

  milestoneSummary(): TeacherReviewMilestoneSummary {
    const submitted = new Set(this.submissions.map((s) => s.studentUserId));
    return {
      milestoneId: EVAL_DEMO_MILESTONE_ID,
      cycleId: EVAL_DEMO_CYCLE_ID,
      cycleTitle: "デモ・患者A関連図",
      caseId: EVAL_DEMO_CASE_ID,
      title: "デモ・関連図提出",
      description: "保存先は模擬データです。本番DBには書き込みません。",
      milestoneType: "related_diagram",
      evaluationType: "formative",
      deadlineAt: this.deadlineAt,
      status: "open",
      sequenceNumber: 1,
      submissionScope: defaultScopeForType("related_diagram"),
      realStudentCount: 0,
      submittedStudentCount: submitted.size,
      unsubmittedStudentCount: EVAL_DEMO_STUDENTS.length - submitted.size,
      lateStudentCount: this.submissions.filter((s) => s.timingStatus === "late")
        .length,
      candidateStudentCount: 0,
      unevaluatedStudentCount: 0,
      verificationStudentCount: EVAL_DEMO_STUDENTS.length,
    };
  }

  studentProfile(studentId: string): TeacherStudentProfile | null {
    const found = EVAL_DEMO_STUDENTS.find((s) => s.id === studentId);
    if (!found) return null;
    return { ...found };
  }

  preview(
    actor: EvalDemoActor,
    assessmentMilestoneId: string,
  ):
    | { ok: true; data: EvalDemoSubmitPreview }
    | Fail {
    if (!actor.isActive || actor.role !== "student") {
      return fail("unauthorized", "student login required");
    }
    if (assessmentMilestoneId !== EVAL_DEMO_MILESTONE_ID) {
      return fail("not_found", "提出課題が見つかりません");
    }
    const draft = this.records.get(this.recordKey(actor.userId, EVAL_DEMO_CASE_ID));
    const form3 = this.form3.get(actor.userId) ?? null;
    const graph = draft?.semantic_graph;
    const warnings = collectRelatedDiagramSubmitWarnings(graph);
    const wouldBeLate = Date.parse(this.nowIso) >= Date.parse(this.deadlineAt);
    return {
      ok: true,
      data: {
        assessmentMilestoneId,
        cycleTitle: "デモ・患者A関連図",
        milestoneTitle: "デモ・関連図提出",
        relatedDiagramVersion: draft?.version ?? null,
        form3Version: form3?.version ?? null,
        hasRelatedDiagram: Boolean(draft),
        hasForm3: Boolean(form3),
        cardCount: Array.isArray(graph?.cards) ? graph.cards.length : 0,
        connectionCount: Array.isArray(graph?.connections)
          ? graph.connections.length
          : 0,
        deadlineAt: this.deadlineAt,
        opensAt: "2026-11-01T00:00:00.000Z",
        status: "open",
        serverNow: this.nowIso,
        wouldBeLate,
        milestoneType: "related_diagram",
        warnings,
      },
    };
  }

  submit(
    actor: EvalDemoActor,
    input: {
      assessmentMilestoneId: string;
      expectedRelatedDiagramVersion: number;
      expectedForm3Version: number;
      clientRequestId?: string | null;
    },
  ):
    | {
        ok: true;
        data: {
          submissionId: string;
          submissionNumber: number;
          submittedAt: string;
          timingStatus: "on_time" | "late";
          lateReviewStatus: "pending" | "approved" | "rejected" | null;
          idempotent?: boolean;
        };
      }
    | Fail {
    const draft = this.records.get(this.recordKey(actor.userId, EVAL_DEMO_CASE_ID));
    const form3 = this.form3.get(actor.userId) ?? null;
    const existingByClientRequestId = input.clientRequestId
      ? this.submissions.find(
          (s) =>
            s.studentUserId === actor.userId &&
            s.clientRequestId === input.clientRequestId,
        ) ?? null
      : null;
    const world: RelatedDiagramSubmitWorld = {
      nowIso: this.nowIso,
      actor,
      milestone: {
        id: EVAL_DEMO_MILESTONE_ID,
        organizationId: EVAL_DEMO_ORG_ID,
        cycleId: EVAL_DEMO_CYCLE_ID,
        milestoneType: "related_diagram",
        status: "open",
        opensAt: "2026-11-01T00:00:00.000Z",
        deadlineAt: this.deadlineAt,
        caseId: EVAL_DEMO_CASE_ID,
        cycleOrganizationId: EVAL_DEMO_ORG_ID,
      },
      draft: draft
        ? {
            id: draft.id,
            userId: draft.user_id,
            organizationId: draft.organization_id,
            academicYear: draft.academic_year,
            caseId: draft.case_id,
            version: draft.version,
            status: draft.status,
            canvasSchemaVersion: draft.canvas_schema_version,
            knowledgeGroupId: draft.knowledge_group_id,
            knowledgeVersion: draft.knowledge_version,
            semanticGraph: draft.semantic_graph,
            routeScene: draft.route_scene,
          }
        : null,
      form3: form3
        ? {
            id: form3.id,
            userId: actor.userId,
            caseId: EVAL_DEMO_CASE_ID,
            version: form3.version,
            payload: form3.payload,
          }
        : null,
      existingByClientRequestId: existingByClientRequestId
        ? {
            id: existingByClientRequestId.id,
            submissionNumber: existingByClientRequestId.submissionNumber,
            submittedAt: existingByClientRequestId.submittedAt,
            timingStatus: existingByClientRequestId.timingStatus,
            lateReviewStatus: existingByClientRequestId.lateReviewStatus,
            diagramSnapshot: existingByClientRequestId.diagramSnapshot,
          }
        : null,
      latestSubmissionNumber: this.submissions.filter(
        (s) =>
          s.studentUserId === actor.userId &&
          s.assessmentMilestoneId === EVAL_DEMO_MILESTONE_ID,
      ).length,
    };
    const decided = decideRelatedDiagramSubmit(
      {
        milestoneId: input.assessmentMilestoneId,
        caseId: EVAL_DEMO_CASE_ID,
        expectedRelatedDiagramVersion: input.expectedRelatedDiagramVersion,
        expectedForm3Version: input.expectedForm3Version,
        clientRequestId: input.clientRequestId,
      },
      world,
    );
    if (!decided.ok) {
      return fail(decided.error, decided.message);
    }
    if (decided.idempotent) {
      return {
        ok: true,
        data: {
          submissionId: decided.submissionId,
          submissionNumber: decided.submissionNumber,
          submittedAt: decided.submittedAt,
          timingStatus: decided.timingStatus,
          lateReviewStatus: decided.lateReviewStatus,
          idempotent: true,
        },
      };
    }
    if (!draft || !form3) {
      return fail("validation", "関連図が保存されていません。先に保存してください。");
    }
    const snapshot = buildRelatedDiagramSubmitDiagramSnapshot({
      relatedDiagramId: draft.id,
      caseId: draft.case_id,
      studentRef: actor.userId,
      submittedAt: this.nowIso,
      assessmentCycleId: EVAL_DEMO_CYCLE_ID,
      assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
      knowledgeGroupId: draft.knowledge_group_id,
      knowledgeVersion: draft.knowledge_version,
      statusAtSubmit: draft.status,
      relatedDiagramVersion: draft.version,
      canvasSchemaVersion: draft.canvas_schema_version,
      graph: draft.semantic_graph,
      routeScene: draft.route_scene,
    });
    if (!snapshot.ok) {
      return fail("validation", snapshot.message);
    }
    const artifacts = buildRelatedDiagramSubmitArtifacts({
      graph: draft.semantic_graph,
      routeScene: draft.route_scene,
      knowledgeGroupId: draft.knowledge_group_id,
      knowledgeVersion: draft.knowledge_version,
      form3,
      relatedDiagramVersion: draft.version,
    });
    const row: DemoSubmission = {
      id: this.nextId("sub"),
      relatedDiagramId: draft.id,
      organizationId: EVAL_DEMO_ORG_ID,
      studentUserId: actor.userId,
      academicYear: 2026,
      caseId: EVAL_DEMO_CASE_ID,
      assessmentCycleId: EVAL_DEMO_CYCLE_ID,
      assessmentMilestoneId: EVAL_DEMO_MILESTONE_ID,
      submissionNumber: decided.nextSubmissionNumber,
      submittedAt: this.nowIso,
      timingStatus: decided.timingStatus,
      lateReviewStatus: decided.lateReviewStatus,
      diagramSnapshot: snapshot.snapshot,
      form3Snapshot: artifacts.form3Snapshot,
      form3SnapshotRef: artifacts.form3SnapshotRef,
      knowledgeSnapshot: artifacts.knowledgeSnapshot,
      sourceVersions: artifacts.sourceVersions,
      clientRequestId: input.clientRequestId?.trim() || null,
    };
    this.submissions.push(row);
    this.emit();
    return {
      ok: true,
      data: {
        submissionId: row.id,
        submissionNumber: row.submissionNumber,
        submittedAt: row.submittedAt,
        timingStatus: row.timingStatus,
        lateReviewStatus: row.lateReviewStatus,
        idempotent: false,
      },
    };
  }

  private historyFor(
    studentId: string,
    candidateId: string | null,
  ): TeacherSubmissionHistoryItem[] {
    return this.submissions
      .filter(
        (s) =>
          s.studentUserId === studentId &&
          s.assessmentMilestoneId === EVAL_DEMO_MILESTONE_ID,
      )
      .map((s) => {
        const review =
          this.reviews.find((r) => r.relatedDiagramSubmissionId === s.id) ??
          null;
        return {
          id: s.id,
          submissionNumber: s.submissionNumber,
          submittedAt: s.submittedAt,
          timingStatus: s.timingStatus,
          lateReviewStatus: s.lateReviewStatus,
          isEvaluationCandidate: candidateId === s.id,
          reviewDisplayStatus: review ? reviewDisplayStatus(review) : "none",
          sourceVersions: s.sourceVersions,
          deadlineAtAtSubmit: this.deadlineAt,
          snapshot: {
            diagram: s.diagramSnapshot,
            form3: s.form3Snapshot,
            knowledge: s.knowledgeSnapshot,
          },
        };
      });
  }

  private candidateId(studentId: string): string | null {
    return pickRelatedDiagramEvaluationCandidateId(
      this.submissions.filter(
        (s) =>
          s.studentUserId === studentId &&
          s.assessmentMilestoneId === EVAL_DEMO_MILESTONE_ID,
      ),
    );
  }

  teacherDetail(
    actor: EvalDemoActor,
    input: {
      milestoneId: string;
      studentId: string;
      viewingSubmissionId?: string | null;
    },
  ):
    | {
        ok: true;
        milestone: TeacherReviewMilestoneSummary;
        student: TeacherStudentProfile;
        history: TeacherSubmissionHistoryItem[];
        candidateSubmissionId: string | null;
        viewingSubmissionId: string | null;
        isViewingCandidate: boolean;
        review: RelatedDiagramReviewRow | null;
        viewingSnapshot: {
          diagram: unknown;
          form3: unknown;
          knowledge: unknown;
        } | null;
      }
    | Fail {
    const denied = this.requireStaff(actor);
    if (denied) return denied;
    if (input.milestoneId !== EVAL_DEMO_MILESTONE_ID) {
      return fail("not_found", "関連図課題が見つかりません。");
    }
    const student = this.studentProfile(input.studentId);
    if (!student) return fail("not_found", "関連図課題が見つかりません。");
    const candidateSubmissionId = this.candidateId(input.studentId);
    const history = this.historyFor(input.studentId, candidateSubmissionId);
    const viewingId =
      input.viewingSubmissionId &&
      history.some((r) => r.id === input.viewingSubmissionId)
        ? input.viewingSubmissionId
        : (candidateSubmissionId ?? history[0]?.id ?? null);
    const viewing = history.find((r) => r.id === viewingId) ?? null;
    const snap = viewing?.snapshot as
      | { diagram?: unknown; form3?: unknown; knowledge?: unknown }
      | undefined;
    const review =
      this.reviews.find((r) => r.relatedDiagramSubmissionId === viewingId) ??
      null;
    return {
      ok: true,
      milestone: this.milestoneSummary(),
      student,
      history,
      candidateSubmissionId,
      viewingSubmissionId: viewingId,
      isViewingCandidate: Boolean(viewingId && viewingId === candidateSubmissionId),
      review: review ? clone(review) : null,
      viewingSnapshot: viewing
        ? {
            diagram: snap?.diagram ?? null,
            form3: snap?.form3 ?? null,
            knowledge: snap?.knowledge ?? null,
          }
        : null,
    };
  }

  listTeacherRows(
    actor: EvalDemoActor,
    milestoneId: string,
  ):
    | { ok: true; milestone: TeacherReviewMilestoneSummary; rows: TeacherStudentSubmissionRow[] }
    | Fail {
    const denied = this.requireStaff(actor);
    if (denied) return denied;
    if (milestoneId !== EVAL_DEMO_MILESTONE_ID) {
      return fail("not_found", "関連図課題が見つかりません。");
    }
    const rows: TeacherStudentSubmissionRow[] = EVAL_DEMO_STUDENTS.map((student) => {
      const list = this.submissions.filter((s) => s.studentUserId === student.id);
      const candidateId = this.candidateId(student.id);
      const latest = [...list].sort(
        (a, b) => b.submissionNumber - a.submissionNumber,
      )[0];
      return {
        student: { ...student },
        submissionCount: list.length,
        latestSubmittedAt: latest?.submittedAt ?? null,
        latestTimingStatus: latest?.timingStatus ?? null,
        latestLateReviewStatus: latest?.lateReviewStatus ?? null,
        latestDeadlineAtAtSubmit: latest ? this.deadlineAt : null,
        hasCandidate: Boolean(candidateId),
        candidateSubmissionId: candidateId,
        hasActiveAiEvaluation: false,
        evaluationState: list.length === 0 ? "not_submitted" : "unevaluated",
        reviewSummary: {
          status: "none",
          reviewId: null,
          updatedAt: null,
          updatedByName: null,
          completedAt: null,
          completedByName: null,
          returnedAt: null,
          scoredCount: 0,
          rubricTotal: 5,
          hasOverallComment: false,
          canBulkComplete: false,
        },
        isUnsubmitted: list.length === 0,
        isLate: latest?.timingStatus === "late",
        isPendingLateReview: list.some(
          (s) => s.timingStatus === "late" && s.lateReviewStatus === "pending",
        ),
        pendingLateSubmissionIds: list
          .filter((s) => s.timingStatus === "late" && s.lateReviewStatus === "pending")
          .map((s) => s.id),
      };
    });
    return { ok: true, milestone: this.milestoneSummary(), rows };
  }

  private getSubmissionForStaff(
    actor: EvalDemoActor,
    input: { milestoneId: string; studentId: string; submissionId: string },
  ): { ok: true; submission: DemoSubmission } | Fail {
    const denied = this.requireStaff(actor);
    if (denied) return denied;
    const submission = this.submissions.find((s) => s.id === input.submissionId);
    if (
      !submission ||
      submission.studentUserId !== input.studentId ||
      submission.assessmentMilestoneId !== input.milestoneId
    ) {
      return fail("unauthorized", "提出を確認できません。");
    }
    return { ok: true, submission };
  }

  private bumpReview(row: RelatedDiagramReviewRow): RelatedDiagramReviewRow {
    return { ...row, updatedAt: this.nowIso, updatedBy: row.updatedBy };
  }

  saveReviewDraft(
    actor: EvalDemoActor,
    input: {
      milestoneId: string;
      studentId: string;
      submissionId: string;
      reviewId?: string | null;
      baseUpdatedAt?: string | null;
      rubricScores?: unknown;
      overallComment?: unknown;
      strengthsComment?: unknown;
      nextStepsComment?: unknown;
      missingInformationComment?: unknown;
      privateNote?: unknown;
    },
  ): { ok: true; review: RelatedDiagramReviewRow } | Fail {
    const target = this.getSubmissionForStaff(actor, input);
    if (!target.ok) return target;
    const scores = validateRelatedDiagramRubricInput(input.rubricScores);
    if (!scores.ok) return fail("validation", scores.message);
    const comments = commentsOf(input);
    const existing =
      this.reviews.find((r) => r.relatedDiagramSubmissionId === input.submissionId) ??
      null;
    const gate = canSaveRelatedDiagramReviewDraft({
      existing,
      baseUpdatedAt: input.baseUpdatedAt,
    });
    if (!gate.ok) return fail(gate.code, gate.message);
    if (!existing) {
      const row: RelatedDiagramReviewRow = {
        id: this.nextId("rev"),
        organizationId: EVAL_DEMO_ORG_ID,
        assessmentCycleId: EVAL_DEMO_CYCLE_ID,
        assessmentMilestoneId: input.milestoneId,
        studentUserId: input.studentId,
        relatedDiagramSubmissionId: input.submissionId,
        status: "draft",
        rubricScores: scores.scores,
        ...comments,
        createdAt: this.nowIso,
        createdBy: actor.userId,
        updatedAt: this.nowIso,
        updatedBy: actor.userId,
        completedAt: null,
        completedBy: null,
        reopenedAt: null,
        reopenedBy: null,
        returnedAt: null,
        returnedBy: null,
        returnRevokedAt: null,
        returnRevokedBy: null,
        returnRevokeReason: null,
      };
      this.reviews.push(row);
      this.emit();
      return { ok: true, review: clone(row) };
    }
    if (input.reviewId && existing.id !== input.reviewId) {
      return fail("conflict", "評価が更新されています。");
    }
    const next = this.bumpReview({
      ...existing,
      rubricScores: scores.scores,
      ...comments,
      updatedBy: actor.userId,
    });
    this.reviews = this.reviews.map((r) => (r.id === existing.id ? next : r));
    this.emit();
    return { ok: true, review: clone(next) };
  }

  completeReview(
    actor: EvalDemoActor,
    input: {
      milestoneId: string;
      studentId: string;
      submissionId: string;
      reviewId: string;
      baseUpdatedAt: string;
      rubricScores?: unknown;
      overallComment?: unknown;
      strengthsComment?: unknown;
      nextStepsComment?: unknown;
      missingInformationComment?: unknown;
      privateNote?: unknown;
    },
  ): { ok: true; review: RelatedDiagramReviewRow } | Fail {
    const target = this.getSubmissionForStaff(actor, input);
    if (!target.ok) return target;
    const scores = validateRelatedDiagramRubricInput(input.rubricScores);
    if (!scores.ok) return fail("validation", scores.message);
    const existing = this.reviews.find((r) => r.id === input.reviewId) ?? null;
    if (!existing || existing.relatedDiagramSubmissionId !== input.submissionId) {
      return fail("conflict", "評価が更新されています。");
    }
    const gate = canCompleteRelatedDiagramReview({
      existing,
      baseUpdatedAt: input.baseUpdatedAt,
      scores: scores.scores,
      isEvaluationCandidate: this.candidateId(input.studentId) === input.submissionId,
    });
    if (!gate.ok) return fail(gate.code, gate.message);
    const comments = commentsOf(input);
    const next: RelatedDiagramReviewRow = {
      ...existing,
      ...comments,
      rubricScores: scores.scores,
      status: "completed",
      completedAt: this.nowIso,
      completedBy: actor.userId,
      updatedAt: this.nowIso,
      updatedBy: actor.userId,
    };
    this.reviews = this.reviews.map((r) => (r.id === existing.id ? next : r));
    this.emit();
    return { ok: true, review: clone(next) };
  }

  returnReview(
    actor: EvalDemoActor,
    input: { reviewId: string; submissionId: string; baseUpdatedAt: string },
  ): { ok: true; review: RelatedDiagramReviewRow } | Fail {
    const denied = this.requireStaff(actor);
    if (denied) return denied;
    const existing = this.reviews.find((r) => r.id === input.reviewId) ?? null;
    if (!existing || existing.relatedDiagramSubmissionId !== input.submissionId) {
      return fail("conflict", "評価が更新されています。");
    }
    const gate = canReturnRelatedDiagramReview({
      existing,
      baseUpdatedAt: input.baseUpdatedAt,
    });
    if (!gate.ok) return fail(gate.code, gate.message);
    const next: RelatedDiagramReviewRow = {
      ...existing,
      returnedAt: this.nowIso,
      returnedBy: actor.userId,
      returnRevokedAt: null,
      returnRevokedBy: null,
      returnRevokeReason: null,
      updatedAt: this.nowIso,
      updatedBy: actor.userId,
    };
    this.reviews = this.reviews.map((r) => (r.id === existing.id ? next : r));
    this.emit();
    return { ok: true, review: clone(next) };
  }

  revokeReview(
    actor: EvalDemoActor,
    input: {
      reviewId: string;
      submissionId: string;
      baseUpdatedAt: string;
      reason: string;
    },
  ): { ok: true; review: RelatedDiagramReviewRow } | Fail {
    const denied = this.requireStaff(actor);
    if (denied) return denied;
    const existing = this.reviews.find((r) => r.id === input.reviewId) ?? null;
    if (!existing || existing.relatedDiagramSubmissionId !== input.submissionId) {
      return fail("conflict", "評価が更新されています。");
    }
    const gate = canRevokeRelatedDiagramReview({
      existing,
      baseUpdatedAt: input.baseUpdatedAt,
      reason: input.reason,
    });
    if (!gate.ok) return fail(gate.code, gate.message);
    const next: RelatedDiagramReviewRow = {
      ...existing,
      returnRevokedAt: this.nowIso,
      returnRevokedBy: actor.userId,
      returnRevokeReason: input.reason.trim(),
      updatedAt: this.nowIso,
      updatedBy: actor.userId,
    };
    this.reviews = this.reviews.map((r) => (r.id === existing.id ? next : r));
    this.emit();
    return { ok: true, review: clone(next) };
  }

  reviewLate(
    actor: EvalDemoActor,
    input: {
      submissionId: string;
      decision: "approved" | "rejected";
      note?: string | null;
    },
  ): { ok: true; submissionId: string; decision: string } | Fail {
    const denied = this.requireStaff(actor);
    if (denied) return denied;
    const submission = this.submissions.find((s) => s.id === input.submissionId);
    if (!submission) return fail("not_found", "提出が見つかりません。");
    const gate = canReviewLateRelatedDiagramSubmission({
      timingStatus: submission.timingStatus,
      lateReviewStatus: submission.lateReviewStatus,
      organizationId: submission.organizationId,
      actorOrganizationId: actor.organizationId,
    });
    if (!gate.ok) return fail(gate.code, gate.message);
    submission.lateReviewStatus = input.decision;
    this.emit();
    return { ok: true, submissionId: submission.id, decision: input.decision };
  }

  listStudentReturned(
    actor: EvalDemoActor,
  ): { ok: true; items: EvalDemoStudentReviewListItem[]; count: number } | Fail {
    if (actor.role !== "student" || !actor.isActive) {
      return fail("unauthorized", "student login required");
    }
    const items: EvalDemoStudentReviewListItem[] = [];
    for (const review of this.reviews) {
      if (review.studentUserId !== actor.userId) continue;
      if (!isRelatedDiagramReviewVisibleToStudent(review)) continue;
      const submission = this.submissions.find(
        (s) => s.id === review.relatedDiagramSubmissionId,
      );
      if (!submission || submission.studentUserId !== actor.userId) continue;
      const latest = Math.max(
        ...this.submissions
          .filter(
            (s) =>
              s.studentUserId === actor.userId &&
              s.assessmentMilestoneId === submission.assessmentMilestoneId,
          )
          .map((s) => s.submissionNumber),
        0,
      );
      items.push({
        reviewId: review.id,
        cycleTitle: "デモ・患者A関連図",
        milestoneTitle: "デモ・関連図提出",
        evaluationType: "formative",
        submissionNumber: submission.submissionNumber,
        latestSubmissionNumber: latest,
        isLatestSubmission: submission.submissionNumber === latest,
        returnedAt: review.returnedAt ?? "",
      });
    }
    return { ok: true, items, count: items.length };
  }

  studentReturnedDetail(
    actor: EvalDemoActor,
    reviewId: string,
  ):
    | {
        ok: true;
        review: EvalDemoStudentReviewListItem & {
          rubricScores: RelatedDiagramRubricScores;
          diagnosticTotal: number | null;
          overallLevel: number | null;
          overallComment: string;
          strengthsComment: string;
          nextStepsComment: string;
          missingInformationComment: string;
        };
      }
    | Fail {
    const listed = this.listStudentReturned(actor);
    if (!listed.ok) return listed;
    const item = listed.items.find((row) => row.reviewId === reviewId);
    const review = this.reviews.find((r) => r.id === reviewId);
    if (!item || !review || review.studentUserId !== actor.userId) {
      return fail("not_found", "フィードバックが見つかりません。");
    }
    const visible = studentVisibleRelatedDiagramReview({
      scores: review.rubricScores,
      overallComment: review.overallComment,
      strengthsComment: review.strengthsComment,
      nextStepsComment: review.nextStepsComment,
      missingInformationComment: review.missingInformationComment,
    });
    return {
      ok: true,
      review: {
        ...item,
        rubricScores: visible.rubricScores,
        diagnosticTotal:
          visible.diagnosticTotal ??
          relatedDiagramDiagnosticTotal(review.rubricScores),
        overallLevel: visible.overallLevel,
        overallComment: visible.overallComment,
        strengthsComment: visible.strengthsComment,
        nextStepsComment: visible.nextStepsComment,
        missingInformationComment: visible.missingInformationComment,
      },
    };
  }

  diagramSnapshotGraphText(submissionId: string): string | null {
    const submission = this.submissions.find((s) => s.id === submissionId);
    const snap = submission?.diagramSnapshot as { graph?: { cards?: Array<{ text?: string }> } } | undefined;
    return snap?.graph?.cards?.[0]?.text ?? null;
  }

  mutateDraftFirstCardText(studentId: string, text: string): void {
    const row = this.records.get(this.recordKey(studentId, EVAL_DEMO_CASE_ID));
    if (!row || !row.semantic_graph.cards[0]) return;
    row.semantic_graph.cards[0] = { ...row.semantic_graph.cards[0], text };
    row.version += 1;
    this.emit();
  }

  clearForm3(studentId: string): void {
    this.form3.delete(studentId);
    this.emit();
  }

  setNowIso(value: string): void {
    this.nowIso = value;
    this.emit();
  }
}

export function createRelatedDiagramEvalDemoStore(
  nowIso?: string,
): RelatedDiagramEvalDemoStore {
  return new RelatedDiagramEvalDemoStore(nowIso);
}
