/**
 * Related-diagram AI channel: production vs explicit verification.
 * Does not write profiles.exclude_from_assessment.
 */

import { isKnownVerificationStudentLoginId } from "../../assessment/aiEvaluationVerificationAccounts";

export const RELATED_DIAGRAM_AI_CHANNELS = ["production", "verification"] as const;

export type RelatedDiagramAiChannel = (typeof RELATED_DIAGRAM_AI_CHANNELS)[number];

export function isRelatedDiagramAiChannel(
  value: unknown,
): value is RelatedDiagramAiChannel {
  return value === "production" || value === "verification";
}

/**
 * Verification student if the assessment-exclusion flag is on,
 * or the login is on the known verification list (includes 99999991).
 */
export function isRelatedDiagramAiVerificationStudent(input: {
  excludeFromAssessment?: boolean | null;
  loginId?: string | null;
}): boolean {
  if (input.excludeFromAssessment === true) return true;
  const login = String(input.loginId ?? "").trim();
  return login.length > 0 && isKnownVerificationStudentLoginId(login);
}

export function relatedDiagramAiChannelForStudent(input: {
  excludeFromAssessment?: boolean | null;
  loginId?: string | null;
}): RelatedDiagramAiChannel {
  return isRelatedDiagramAiVerificationStudent(input)
    ? "verification"
    : "production";
}

export function assertRelatedDiagramAiChannelMatch(input: {
  channel: RelatedDiagramAiChannel;
  isVerificationAccount: boolean;
}): { ok: true } | { ok: false; kind: string; message: string } {
  if (input.channel === "verification" && !input.isVerificationAccount) {
    return {
      ok: false,
      kind: "verification_channel_mismatch",
      message:
        "検証用経路は検証用アカウントの提出にだけ使えます。通常の提出は通常経路を使ってください。",
    };
  }
  if (input.channel === "production" && input.isVerificationAccount) {
    return {
      ok: false,
      kind: "verification_account_excluded",
      message:
        "検証用アカウントは通常のAI評価経路に混ぜられません。検証用の個別Export／取込／採用を使ってください。",
    };
  }
  return { ok: true };
}
