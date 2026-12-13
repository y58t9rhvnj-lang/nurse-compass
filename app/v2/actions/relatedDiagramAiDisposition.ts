"use server";

import { isSupabaseConfigured } from "@/lib/v2/env";
import { getCurrentProfile } from "@/lib/v2/auth/currentUser";
import { createServerSupabaseClient } from "@/lib/v2/supabase/serverClient";
import { rpcSetRelatedDiagramAiDisposition } from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiStagingRepository";
import {
  isRelatedDiagramAiChannel,
  type RelatedDiagramAiChannel,
} from "@/lib/v2/relatedDiagram/ai/relatedDiagramAiVerification";

export async function setRelatedDiagramAiDispositionAction(input: {
  stagingId: string;
  submissionId: string;
  disposition: "adopted" | "revised" | "dismissed";
  channel: RelatedDiagramAiChannel;
}) {
  if (!isSupabaseConfigured()) {
    return { ok: false as const, kind: "not_configured", message: "backend not configured" };
  }
  if (!isRelatedDiagramAiChannel(input.channel)) {
    return { ok: false as const, kind: "validation", message: "経路が不正です。" };
  }
  if (!["adopted", "revised", "dismissed"].includes(input.disposition)) {
    return { ok: false as const, kind: "validation", message: "判断の種類が不正です。" };
  }
  const profile = await getCurrentProfile();
  if (!profile || !profile.isActive || profile.role !== "teacher") {
    return {
      ok: false as const,
      kind: "unauthorized",
      message: "AI評価の採用・見送りは教員が行います。",
    };
  }
  const supabase = await createServerSupabaseClient();
  return rpcSetRelatedDiagramAiDisposition(supabase, input);
}
