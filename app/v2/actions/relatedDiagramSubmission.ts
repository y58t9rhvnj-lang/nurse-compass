"use server";

import { isSupabaseConfigured } from "@/lib/v2/env";
import { getCurrentProfile, type AppProfile } from "@/lib/v2/auth/currentUser";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import { caseIdForPatient } from "@/lib/v2/notebook/caseId";
import { getForm3 } from "@/lib/v2/notebook/form3Repository";
import { getRelatedDiagram } from "@/lib/v2/relatedDiagram/relatedDiagramRepository";
import {
  collectRelatedDiagramSubmitWarnings,
  type RelatedDiagramSubmitWarning,
} from "@/lib/v2/relatedDiagram/relatedDiagramSubmitWarnings";
import {
  rpcReviewLateRelatedDiagramSubmission,
  rpcSubmitRelatedDiagramSubmission,
} from "@/lib/v2/relatedDiagram/relatedDiagramSubmissionRepository";
import type { SupabaseClient } from "@supabase/supabase-js";

const PATIENT_A = "A";

type StudentContext =
  | { ok: true; supabase: SupabaseClient; profile: AppProfile }
  | { ok: false; kind: string; message: string };

async function requireStudentContext(): Promise<StudentContext> {
  if (!isSupabaseConfigured()) {
    return { ok: false, kind: "not_configured", message: "backend not configured" };
  }
  const profile = await getCurrentProfile();
  if (!profile || !profile.isActive || profile.role !== "student") {
    return { ok: false, kind: "unauthorized", message: "student login required" };
  }
  const supabase = await createServerSupabaseClient();
  return { ok: true, supabase, profile };
}

type StaffContext =
  | { ok: true; supabase: SupabaseClient; profile: AppProfile }
  | { ok: false; kind: string; message: string };

async function requireStaffContext(): Promise<StaffContext> {
  if (!isSupabaseConfigured()) {
    return { ok: false, kind: "not_configured", message: "backend not configured" };
  }
  const profile = await getCurrentProfile();
  if (
    !profile ||
    !profile.isActive ||
    (profile.role !== "teacher" && profile.role !== "admin")
  ) {
    return { ok: false, kind: "unauthorized", message: "staff login required" };
  }
  const supabase = await createServerSupabaseClient();
  return { ok: true, supabase, profile };
}

function mapSubmitError(error: string, message?: string): {
  kind: string;
  message: string;
} {
  switch (error) {
    case "unauthorized":
      return { kind: "unauthorized", message: message ?? "ログインが必要です。" };
    case "not_open":
      return {
        kind: "not_open",
        message: message ?? "この提出課題は現在受付を終了しています。",
      };
    case "stale_related_diagram":
    case "stale_form3":
      return {
        kind: "conflict",
        message:
          message ??
          "提出内容が更新されています。保存内容を再確認してください。",
      };
    case "no_related_diagram":
      return {
        kind: "validation",
        message: message ?? "関連図が保存されていません。先に保存してください。",
      };
    case "no_form3":
      return {
        kind: "validation",
        message: message ?? "様式3を保存してから、関連図を提出してください。",
      };
    case "wrong_milestone_type":
      return {
        kind: "validation",
        message: message ?? "この課題は関連図提出から提出してください。",
      };
    case "duplicate":
      return {
        kind: "duplicate",
        message: "同じ提出処理がすでに受け付けられています。",
      };
    default:
      return {
        kind: error || "db_error",
        message: message ?? "提出に失敗しました。時間をおいて再度お試しください。",
      };
  }
}

export async function getRelatedDiagramSubmitPreviewAction(input: {
  assessmentMilestoneId: string;
}): Promise<
  | {
      ok: true;
      data: {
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
    }
  | { ok: false; kind: string; message: string }
> {
  const ctx = await requireStudentContext();
  if (!ctx.ok) return ctx;
  const caseId = caseIdForPatient(PATIENT_A);
  if (!caseId) return { ok: false, kind: "validation", message: "unknown case" };
  if (!input.assessmentMilestoneId) {
    return { ok: false, kind: "validation", message: "milestone required" };
  }

  const { data: milestone, error } = await ctx.supabase
    .from("assessment_milestones")
    .select("id, title, milestone_type, organization_id, status, opens_at, deadline_at, assessment_cycle_id")
    .eq("id", input.assessmentMilestoneId)
    .maybeSingle();
  if (error || !milestone) {
    return { ok: false, kind: "not_found", message: "提出課題が見つかりません" };
  }
  const m = milestone as {
    title: string;
    milestone_type: string;
    organization_id: string;
    status: string;
    opens_at: string | null;
    deadline_at: string;
    assessment_cycle_id: string;
  };
  if (m.organization_id !== ctx.profile.organizationId) {
    return { ok: false, kind: "unauthorized", message: "unauthorized" };
  }
  if (m.milestone_type !== "related_diagram") {
    return {
      ok: false,
      kind: "validation",
      message: "この課題は関連図提出から提出してください。",
    };
  }

  const { data: cycle } = await ctx.supabase
    .from("assessment_cycles")
    .select("case_id, title")
    .eq("id", m.assessment_cycle_id)
    .maybeSingle();
  if ((cycle as { case_id?: string } | null)?.case_id !== caseId) {
    return { ok: false, kind: "unauthorized", message: "unauthorized" };
  }

  const [diagram, form3] = await Promise.all([
    getRelatedDiagram(ctx.supabase, ctx.profile.id, caseId),
    getForm3(ctx.supabase, ctx.profile.id, caseId),
  ]);
  if (diagram.error || form3.error) {
    return { ok: false, kind: "db_error", message: "提出内容を読み込めませんでした。" };
  }

  const graph = diagram.row?.semantic_graph as
    | { cards?: unknown[]; connections?: unknown[] }
    | undefined;
  const now = new Date();
  const warnings = collectRelatedDiagramSubmitWarnings(graph);
  return {
    ok: true,
    data: {
      assessmentMilestoneId: input.assessmentMilestoneId,
      cycleTitle: String((cycle as { title?: string } | null)?.title ?? ""),
      milestoneTitle: m.title,
      relatedDiagramVersion: diagram.row?.version ?? null,
      form3Version: form3.row?.version ?? null,
      hasRelatedDiagram: Boolean(diagram.row),
      hasForm3: Boolean(form3.row),
      cardCount: Array.isArray(graph?.cards) ? graph.cards.length : 0,
      connectionCount: Array.isArray(graph?.connections)
        ? graph.connections.length
        : 0,
      deadlineAt: m.deadline_at,
      opensAt: m.opens_at,
      status: m.status,
      serverNow: now.toISOString(),
      wouldBeLate: now.getTime() >= new Date(m.deadline_at).getTime(),
      milestoneType: m.milestone_type,
      warnings,
    },
  };
}

export async function submitRelatedDiagramAction(input: {
  assessmentMilestoneId: string;
  expectedRelatedDiagramVersion: number;
  expectedForm3Version: number;
  clientRequestId?: string | null;
}): Promise<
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
  | { ok: false; kind: string; message: string }
> {
  const ctx = await requireStudentContext();
  if (!ctx.ok) return ctx;
  const caseId = caseIdForPatient(PATIENT_A);
  if (!caseId) return { ok: false, kind: "validation", message: "unknown case" };

  if (
    !Number.isInteger(input.expectedRelatedDiagramVersion) ||
    input.expectedRelatedDiagramVersion < 1
  ) {
    return {
      ok: false,
      kind: "validation",
      message: "関連図が保存されていません。先に保存してください。",
    };
  }
  if (
    !Number.isInteger(input.expectedForm3Version) ||
    input.expectedForm3Version < 1
  ) {
    return {
      ok: false,
      kind: "validation",
      message: "様式3を保存してから、関連図を提出してください。",
    };
  }

  const result = await rpcSubmitRelatedDiagramSubmission(ctx.supabase, {
    milestoneId: input.assessmentMilestoneId,
    caseId,
    expectedRelatedDiagramVersion: input.expectedRelatedDiagramVersion,
    expectedForm3Version: input.expectedForm3Version,
    clientRequestId: input.clientRequestId ?? null,
  });
  if (!result.ok) {
    const mapped = mapSubmitError(result.error, result.message);
    return { ok: false, kind: mapped.kind, message: mapped.message };
  }
  return {
    ok: true,
    data: {
      submissionId: result.submissionId,
      submissionNumber: result.submissionNumber,
      submittedAt: result.submittedAt,
      timingStatus: result.timingStatus,
      lateReviewStatus: result.lateReviewStatus,
      idempotent: result.idempotent,
    },
  };
}

export async function reviewLateRelatedDiagramSubmissionAction(input: {
  submissionId: string;
  decision: "approved" | "rejected";
  note?: string | null;
}): Promise<
  | { ok: true; submissionId: string; decision: string }
  | { ok: false; kind: string; message: string }
> {
  const ctx = await requireStaffContext();
  if (!ctx.ok) return ctx;
  const result = await rpcReviewLateRelatedDiagramSubmission(ctx.supabase, {
    submissionId: input.submissionId,
    decision: input.decision,
    note: input.note ?? null,
  });
  if (!result.ok) {
    return {
      ok: false,
      kind: result.error,
      message: result.message ?? "期限後提出を審査できませんでした。",
    };
  }
  return result;
}
