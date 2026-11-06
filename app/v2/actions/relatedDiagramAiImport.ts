"use server";

import { isSupabaseConfigured } from "@/lib/v2/env";
import { getCurrentProfile } from "@/lib/v2/auth/currentUser";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import { getRelatedDiagramSubmission } from "@/lib/v2/relatedDiagram/relatedDiagramSubmissionRepository";
import {
  importRelatedDiagramAiResult,
  previewRelatedDiagramAiImport,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiImport";
import {
  isRelatedDiagramAiChannel,
  type RelatedDiagramAiChannel,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVerification";

async function requireStaff() {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, kind: "not_configured", message: "backend not configured" };
  }
  const profile = await getCurrentProfile();
  if (
    !profile ||
    !profile.isActive ||
    (profile.role !== "teacher" && profile.role !== "admin")
  ) {
    return { ok: false as const, kind: "unauthorized", message: "staff login required" };
  }
  const supabase = await createServerSupabaseClient();
  return { ok: true as const, profile, supabase };
}

export async function previewRelatedDiagramAiImportAction(input: {
  fileName: string;
  jsonText: string;
  channel: RelatedDiagramAiChannel;
}) {
  const ctx = await requireStaff();
  if (!ctx.ok) return ctx;
  if (!isRelatedDiagramAiChannel(input.channel)) {
    return { ok: false as const, kind: "validation", message: "経路が不正です。" };
  }
  return previewRelatedDiagramAiImport({
    supabase: ctx.supabase,
    organizationId: ctx.profile.organizationId,
    channel: input.channel,
    fileName: input.fileName,
    jsonText: input.jsonText,
    loadSubmission: async (submissionId) => {
      const got = await getRelatedDiagramSubmission(
        ctx.supabase,
        ctx.profile.organizationId,
        submissionId,
      );
      return got.row;
    },
  });
}

export async function importRelatedDiagramAiResultAction(input: {
  fileName: string;
  jsonText: string;
  channel: RelatedDiagramAiChannel;
}) {
  const ctx = await requireStaff();
  if (!ctx.ok) return ctx;
  if (!isRelatedDiagramAiChannel(input.channel)) {
    return { ok: false as const, kind: "validation", message: "経路が不正です。" };
  }
  return importRelatedDiagramAiResult({
    supabase: ctx.supabase,
    actor: {
      userId: ctx.profile.id,
      loginId: ctx.profile.loginId,
      organizationId: ctx.profile.organizationId,
      role: ctx.profile.role === "admin" ? "admin" : "teacher",
    },
    channel: input.channel,
    fileName: input.fileName,
    jsonText: input.jsonText,
    loadSubmission: async (submissionId) => {
      const got = await getRelatedDiagramSubmission(
        ctx.supabase,
        ctx.profile.organizationId,
        submissionId,
      );
      return got.row;
    },
  });
}
