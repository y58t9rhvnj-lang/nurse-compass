import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

type PgErr = { message?: string; code?: string } | null;

export type RelatedDiagramSubmissionRow = {
  id: string;
  relatedDiagramId: string;
  organizationId: string;
  studentUserId: string;
  academicYear: number;
  caseId: string;
  assessmentCycleId: string | null;
  assessmentMilestoneId: string | null;
  submissionNumber: number;
  submittedAt: string;
  timingStatus: "on_time" | "late" | null;
  lateReviewStatus: "pending" | "approved" | "rejected" | null;
  diagramSnapshot: unknown;
  form3Snapshot: unknown | null;
  form3SnapshotRef: string | null;
  knowledgeSnapshot: unknown;
  sourceVersions: unknown;
  clientRequestId: string | null;
};

const SELECT_COLS =
  "id, related_diagram_id, organization_id, student_user_id, academic_year, case_id, assessment_cycle_id, assessment_milestone_id, submission_number, submitted_at, timing_status, late_review_status, diagram_snapshot, form3_snapshot, form3_snapshot_ref, knowledge_snapshot, source_versions, client_request_id";

function asTiming(v: unknown): "on_time" | "late" | null {
  if (v === "late") return "late";
  if (v === "on_time") return "on_time";
  return null;
}

function asLate(v: unknown): "pending" | "approved" | "rejected" | null {
  if (v === "pending" || v === "approved" || v === "rejected") return v;
  return null;
}

function mapRow(r: Record<string, unknown>): RelatedDiagramSubmissionRow {
  return {
    id: String(r.id),
    relatedDiagramId: String(r.related_diagram_id),
    organizationId: String(r.organization_id),
    studentUserId: String(r.student_user_id),
    academicYear: Number(r.academic_year),
    caseId: String(r.case_id),
    assessmentCycleId:
      typeof r.assessment_cycle_id === "string" ? r.assessment_cycle_id : null,
    assessmentMilestoneId:
      typeof r.assessment_milestone_id === "string"
        ? r.assessment_milestone_id
        : null,
    submissionNumber: Number(r.submission_number),
    submittedAt: String(r.submitted_at),
    timingStatus: asTiming(r.timing_status),
    lateReviewStatus: asLate(r.late_review_status),
    diagramSnapshot: r.diagram_snapshot,
    form3Snapshot: r.form3_snapshot ?? null,
    form3SnapshotRef:
      typeof r.form3_snapshot_ref === "string" ? r.form3_snapshot_ref : null,
    knowledgeSnapshot: r.knowledge_snapshot,
    sourceVersions: r.source_versions,
    clientRequestId:
      typeof r.client_request_id === "string" ? r.client_request_id : null,
  };
}

export async function listOwnRelatedDiagramSubmissionsForCase(
  supabase: SupabaseClient,
  userId: string,
  caseId: string,
): Promise<{ rows: RelatedDiagramSubmissionRow[]; error: PgErr }> {
  const { data, error } = await supabase
    .from("related_diagram_submissions")
    .select(SELECT_COLS)
    .eq("student_user_id", userId)
    .eq("case_id", caseId)
    .not("assessment_milestone_id", "is", null)
    .order("submitted_at", { ascending: false });
  if (error) return { rows: [], error };
  return {
    rows: ((data ?? []) as Record<string, unknown>[]).map(mapRow),
    error: null,
  };
}

export async function listRelatedDiagramSubmissionsForMilestone(
  supabase: SupabaseClient,
  organizationId: string,
  milestoneId: string,
): Promise<{ rows: RelatedDiagramSubmissionRow[]; error: PgErr }> {
  const { data, error } = await supabase
    .from("related_diagram_submissions")
    .select(SELECT_COLS)
    .eq("organization_id", organizationId)
    .eq("assessment_milestone_id", milestoneId)
    .order("submitted_at", { ascending: false });
  if (error) return { rows: [], error };
  return {
    rows: ((data ?? []) as Record<string, unknown>[]).map(mapRow),
    error: null,
  };
}

export async function listRelatedDiagramSubmissionsForMilestoneStudent(
  supabase: SupabaseClient,
  organizationId: string,
  milestoneId: string,
  studentUserId: string,
): Promise<{ rows: RelatedDiagramSubmissionRow[]; error: PgErr }> {
  const { data, error } = await supabase
    .from("related_diagram_submissions")
    .select(SELECT_COLS)
    .eq("organization_id", organizationId)
    .eq("assessment_milestone_id", milestoneId)
    .eq("student_user_id", studentUserId)
    .order("submission_number", { ascending: false });
  if (error) return { rows: [], error };
  return {
    rows: ((data ?? []) as Record<string, unknown>[]).map(mapRow),
    error: null,
  };
}

export async function getRelatedDiagramSubmission(
  supabase: SupabaseClient,
  organizationId: string,
  submissionId: string,
): Promise<{ row: RelatedDiagramSubmissionRow | null; error: PgErr }> {
  const { data, error } = await supabase
    .from("related_diagram_submissions")
    .select(SELECT_COLS)
    .eq("organization_id", organizationId)
    .eq("id", submissionId)
    .maybeSingle();
  if (error) return { row: null, error };
  return {
    row: data ? mapRow(data as Record<string, unknown>) : null,
    error: null,
  };
}

export async function getRelatedDiagramEvaluationCandidate(
  supabase: SupabaseClient,
  organizationId: string,
  milestoneId: string,
  studentUserId: string,
): Promise<{ submissionId: string | null; error: PgErr }> {
  const { data, error } = await supabase
    .from("related_diagram_evaluation_candidates")
    .select("submission_id, organization_id")
    .eq("organization_id", organizationId)
    .eq("assessment_milestone_id", milestoneId)
    .eq("student_user_id", studentUserId)
    .maybeSingle();
  if (error) return { submissionId: null, error };
  const id = (data as { submission_id?: string } | null)?.submission_id;
  return { submissionId: typeof id === "string" ? id : null, error: null };
}

export type RelatedDiagramSubmitRpcResult =
  | {
      ok: true;
      idempotent: boolean;
      submissionId: string;
      submissionNumber: number;
      submittedAt: string;
      timingStatus: "on_time" | "late";
      lateReviewStatus: "pending" | "approved" | "rejected" | null;
      assessmentCycleId: string;
      assessmentMilestoneId: string;
      deadlineAt: string;
    }
  | { ok: false; error: string; message?: string };

export async function rpcSubmitRelatedDiagramSubmission(
  supabase: SupabaseClient,
  input: {
    milestoneId: string;
    caseId: string;
    expectedRelatedDiagramVersion: number;
    expectedForm3Version: number | null;
    clientRequestId: string | null;
  },
): Promise<RelatedDiagramSubmitRpcResult> {
  const { data, error } = await supabase.rpc(
    "submit_related_diagram_submission",
    {
      p_assessment_milestone_id: input.milestoneId,
      p_case_id: input.caseId,
      p_expected_related_diagram_version: input.expectedRelatedDiagramVersion,
      p_expected_form3_version: input.expectedForm3Version,
      p_client_request_id: input.clientRequestId,
    },
  );
  if (error) {
    return { ok: false, error: "db_error", message: error.message };
  }
  const root = data as Record<string, unknown> | null;
  if (!root || root.ok !== true) {
    return {
      ok: false,
      error: String(root?.error ?? "db_error"),
      message: typeof root?.message === "string" ? root.message : undefined,
    };
  }
  return {
    ok: true,
    idempotent: root.idempotent === true,
    submissionId: String(root.submissionId),
    submissionNumber: Number(root.submissionNumber),
    submittedAt: String(root.submittedAt),
    timingStatus: root.timingStatus === "late" ? "late" : "on_time",
    lateReviewStatus: asLate(root.lateReviewStatus),
    assessmentCycleId: String(root.assessmentCycleId),
    assessmentMilestoneId: String(root.assessmentMilestoneId),
    deadlineAt: String(root.deadlineAt),
  };
}

export async function rpcReviewLateRelatedDiagramSubmission(
  supabase: SupabaseClient,
  input: {
    submissionId: string;
    decision: "approved" | "rejected";
    note?: string | null;
  },
): Promise<
  | { ok: true; submissionId: string; decision: string }
  | { ok: false; error: string; message?: string }
> {
  const { data, error } = await supabase.rpc(
    "review_late_related_diagram_submission",
    {
      p_submission_id: input.submissionId,
      p_decision: input.decision,
      p_note: input.note ?? null,
    },
  );
  if (error) return { ok: false, error: "db_error", message: error.message };
  const root = data as Record<string, unknown> | null;
  if (!root || root.ok !== true) {
    return {
      ok: false,
      error: String(root?.error ?? "db_error"),
      message: typeof root?.message === "string" ? root.message : undefined,
    };
  }
  return {
    ok: true,
    submissionId: String(root.submissionId),
    decision: String(root.decision),
  };
}
