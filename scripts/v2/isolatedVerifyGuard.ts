/**
 * Refuse writes against the known production-equivalent Supabase project.
 * Used only by isolated verify runners. Production seed-users.ts is unchanged.
 */

export const BLOCKED_SUPABASE_PROJECT_REFS = [
  "ztjszfpnnrqjnuaytqvt",
] as const;

export const VERIFY_ISOLATED_FLAG = "COMPASS_VERIFY_ISOLATED";
export const DEFAULT_VERIFY_ENV_FILE = ".env.verify.local";

export function extractSupabaseProjectRef(raw: string | null | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const host = new URL(raw.trim()).hostname.toLowerCase();
    if (host === "localhost" || host === "127.0.0.1") return "local";
    const hosted = host.match(/^(?:db\.)?([a-z0-9]+)\.supabase\.co$/);
    if (hosted) return hosted[1];
    return host;
  } catch {
    return null;
  }
}

export function isBlockedSupabaseProjectRef(ref: string | null | undefined): boolean {
  if (!ref) return false;
  return (BLOCKED_SUPABASE_PROJECT_REFS as readonly string[]).includes(ref);
}

export type IsolatedVerifyTarget = {
  supabaseUrl: string;
  databaseUrl?: string | null;
  isolatedFlag?: string | null;
};

export function assertIsolatedVerifyTarget(input: IsolatedVerifyTarget): {
  supabaseRef: string;
  databaseRef: string | null;
} {
  if (input.isolatedFlag !== "1") {
    throw new Error(
      `isolated verify refused: set ${VERIFY_ISOLATED_FLAG}=1 in the verify env file.`,
    );
  }
  const supabaseRef = extractSupabaseProjectRef(input.supabaseUrl);
  if (!supabaseRef) {
    throw new Error("isolated verify refused: NEXT_PUBLIC_SUPABASE_URL is missing or invalid.");
  }
  if (isBlockedSupabaseProjectRef(supabaseRef)) {
    throw new Error(
      `isolated verify refused: ${supabaseRef} is the production-equivalent project.`,
    );
  }
  const databaseRef = input.databaseUrl
    ? extractSupabaseProjectRef(input.databaseUrl)
    : null;
  if (databaseRef && isBlockedSupabaseProjectRef(databaseRef)) {
    throw new Error(
      `isolated verify refused: database URL points at production-equivalent project ${databaseRef}.`,
    );
  }
  if (databaseRef && databaseRef !== "local" && databaseRef !== supabaseRef) {
    throw new Error(
      `isolated verify refused: API URL (${supabaseRef}) and database URL (${databaseRef}) are different projects.`,
    );
  }
  return { supabaseRef, databaseRef };
}
