import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  isRelatedDiagramAiMigrationPending,
  relatedDiagramAiMigrationPendingResult,
} from "./relatedDiagramAiDb";
import type { RelatedDiagramAiChannel } from "./relatedDiagramAiVerification";

const ADOPT_ERROR_MESSAGES: Record<string, string> = {
  unauthorized: "ログインが必要です。",
  teacher_only: "採用は教員のみ実行できます。",
  validation: "採用内容の形式が正しくありません。",
  empty_adoption: "採用する項目を選択してください。",
  not_found: "提出またはAI評価候補が見つかりません。",
  submission_mismatch: "AI結果と対象提出が一致しません。",
  staging_superseded: "このAI評価候補は新しい取込により無効になっています。",
  staging_not_active: "このAI評価候補は採用できません。",
  invalid_candidate: "無効な候補は採用できません。",
  channel_mismatch: "採用経路がAI結果の経路と一致しません。",
  verification_channel_mismatch: "通常経路と検証用経路を混ぜられません。",
  review_not_found: "評価下書きが見つかりません。",
  base_updated_at_required: "画面で取得した更新時刻が必要です。再読み込みしてください。",
  review_mismatch: "評価行が対象提出と一致しません。",
  review_completed: "確定済みの評価には採用できません。",
  review_returned: "公開中の評価には採用できません。",
  conflict:
    "別の画面でこの評価が更新されています。再読み込みして内容を確認してください。",
  invalid_rubric_key: "不明な評価項目が含まれています。",
  empty_proposal: "選択した項目のAI案が空です。",
  replace_confirmation_required:
    "既存の評価を置き換える項目があります。現在値とAI案を確認してから採用してください。",
  overall_level_gate:
    "総合到達レベル4以上にするには、RD-3とRD-4がともに3以上である必要があります。",
  operation_mismatch: "この採用操作IDは、別の内容または別の教員の操作として使われています。",
  db_error: "採用を保存できませんでした。",
};

export async function rpcAdoptRelatedDiagramAiCandidate(
  supabase: SupabaseClient,
  input: {
    stagingId: string;
    submissionId: string;
    reviewId: string | null;
    baseUpdatedAt: string | null;
    selectedKeys: string[];
    confirmReplacements: string[];
    channel: RelatedDiagramAiChannel;
    clientOperationId: string;
  },
): Promise<
  | {
      ok: true;
      replayed: boolean;
      adoptionId: string;
      adoptionSequence: number;
      reviewId: string;
      reviewUpdatedAt: string;
    }
  | {
      ok: false;
      kind: string;
      message: string;
      pendingKey?: string;
    }
> {
  const { data, error } = await supabase.rpc(
    "adopt_related_diagram_ai_candidate",
    {
      p_staging_id: input.stagingId,
      p_related_diagram_submission_id: input.submissionId,
      p_review_id: input.reviewId,
      p_base_updated_at: input.baseUpdatedAt,
      p_selected_keys: input.selectedKeys,
      p_confirm_replacements: input.confirmReplacements,
      p_channel: input.channel,
      p_client_operation_id: input.clientOperationId,
    },
  );
  if (error) {
    if (isRelatedDiagramAiMigrationPending(error)) {
      return relatedDiagramAiMigrationPendingResult();
    }
    return {
      ok: false,
      kind: "db_error",
      message: ADOPT_ERROR_MESSAGES.db_error,
    };
  }
  const row = data as Record<string, unknown> | null;
  if (!row || row.ok !== true) {
    const err = typeof row?.error === "string" ? row.error : "db_error";
    return {
      ok: false,
      kind: err,
      message: ADOPT_ERROR_MESSAGES[err] ?? ADOPT_ERROR_MESSAGES.db_error,
      pendingKey: typeof row?.key === "string" ? row.key : undefined,
    };
  }
  return {
    ok: true,
    replayed: row.replayed === true,
    adoptionId: String(row.adoptionId),
    adoptionSequence: Number(row.adoptionSequence),
    reviewId: String(row.reviewId),
    reviewUpdatedAt: String(row.reviewUpdatedAt),
  };
}
