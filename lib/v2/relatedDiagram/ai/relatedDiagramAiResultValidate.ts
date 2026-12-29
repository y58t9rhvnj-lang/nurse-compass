/**
 * Related-diagram AI result validation.
 * Self-attestation (invented_patient_facts: false) is never treated as proof.
 */

import {
  RELATED_DIAGRAM_REVIEW_COMMENT_MAX_CHARS,
  type RelatedDiagramDiagnosticKey,
  type RelatedDiagramRubricScores,
} from "../relatedDiagramRubric";
import {
  citationExists,
  type RelatedDiagramAiCitation,
  type RelatedDiagramAiCitationIndex,
} from "./relatedDiagramAiCitation";
import type { RelatedDiagramAiChannel } from "./relatedDiagramAiVerification";
import {
  RELATED_DIAGRAM_AI_EVALUATION_KIND,
  RELATED_DIAGRAM_AI_PACKAGE_SCHEMA_VERSION,
  RELATED_DIAGRAM_AI_POLICY_VERSION,
  RELATED_DIAGRAM_AI_RESULT_SCHEMA_VERSION,
  RELATED_DIAGRAM_AI_RUBRIC_VERSION,
} from "./relatedDiagramAiVersions";

export type RelatedDiagramAiIssue = {
  code: string;
  message: string;
  path?: string;
};

export type RelatedDiagramAiRequestSnapshot = {
  id: string;
  organizationId: string;
  relatedDiagramSubmissionId: string;
  assessmentCycleId: string;
  assessmentMilestoneId: string;
  studentUserId: string;
  submissionNumber: number;
  evaluationRequestId: string;
  packageSchemaVersion: number;
  resultSchemaVersion: number;
  compassPolicyVersion: string;
  rubricVersion: string;
  goldStandardVersion: string | null;
  caseVersion: string | null;
  exportSchemaVersion: number;
  status: "generated" | "used" | "expired";
  expiresAt: string;
  isVerificationAccount: boolean;
  evaluationChannel: RelatedDiagramAiChannel;
};

export type RelatedDiagramAiItemEvaluation = {
  rubricKey: RelatedDiagramDiagnosticKey;
  score: number;
  rationale: string;
  citations: Array<{ kind: string; id: string }>;
  missingSource: boolean;
};

export const RELATED_DIAGRAM_AI_DIMENSION_KEYS = [
  "form3_visualization",
  "cross_pattern_integration",
  "understanding_update",
  "nursing_focus",
] as const;

export type RelatedDiagramAiDimensionKey =
  (typeof RELATED_DIAGRAM_AI_DIMENSION_KEYS)[number];

export const DIMENSION_STATUSES: Record<RelatedDiagramAiDimensionKey, readonly string[]> = {
  form3_visualization: ["established", "partial", "weak"],
  cross_pattern_integration: ["established", "partial", "weak"],
  understanding_update: ["established", "partial", "not_observed"],
  nursing_focus: ["established", "partial", "weak", "not_applicable"],
};

export type RelatedDiagramAiDimensionFinding = {
  key: RelatedDiagramAiDimensionKey;
  status: string;
  reason: string;
  cardIds: string[];
  connectionIds: string[];
  form3Refs: string[];
};

export type RelatedDiagramAiReviewPoint = {
  type: string;
  importance: "low" | "medium" | "high";
  reason: string;
  cardIds: string[];
  connectionIds: string[];
  form3Refs: string[];
};

export type RelatedDiagramAiNormalizedResult = {
  metadata: {
    resultSchemaVersion: number;
    evaluationKind: typeof RELATED_DIAGRAM_AI_EVALUATION_KIND;
    evaluationRequestId: string;
    assessmentMilestoneId: string;
    relatedDiagramSubmissionId: string;
    submissionNumber: number;
    packageSchemaVersion: number;
    compassPolicyVersion: string;
    rubricVersion: string;
    goldStandardVersion: string | null;
    caseVersion: string | null;
    generatedAt: string | null;
    locale: string | null;
  };
  items: RelatedDiagramAiItemEvaluation[];
  scores: RelatedDiagramRubricScores;
  /** Teacher arithmetic total. AI results do not supply one. */
  diagnosticTotal: number;
  overallLevel: number | null;
  overallRationale: string;
  confidence: "HIGH" | "MEDIUM" | "LOW" | null;
  aiReviewStatus: "AUTO_CLEAR" | "REVIEW" | "REQUIRED" | null;
  dimensionFindings: RelatedDiagramAiDimensionFinding[];
  reviewPoints: RelatedDiagramAiReviewPoint[];
  teacherSummary: string;
  studentFeedbackDraft: {
    overallComment: string;
    strengths: string;
    nextSteps: string;
    missingInformation: string;
  };
  teacherObservation: {
    summary: string;
    notes: string;
  };
  uncertaintyNotes: string;
  inventedPatientFactsDeclared: boolean | null;
};

export type RelatedDiagramAiValidationResult = {
  raw: unknown;
  evaluationRequestId: string | null;
  errors: RelatedDiagramAiIssue[];
  warnings: RelatedDiagramAiIssue[];
  validationStatus: "ok" | "warning" | "invalid";
  reviewStatus: "needs_review" | "invalid";
  normalized: RelatedDiagramAiNormalizedResult | null;
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function issue(
  code: string,
  message: string,
  path?: string,
): RelatedDiagramAiIssue {
  return path ? { code, message, path } : { code, message };
}

function hasPrivateNoteKey(value: unknown, path = ""): string | null {
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i += 1) {
      const found = hasPrivateNoteKey(value[i], `${path}[${i}]`);
      if (found) return found;
    }
    return null;
  }
  if (!isRecord(value)) return null;
  for (const [k, v] of Object.entries(value)) {
    if (/^private_note$/i.test(k) || /^privateNote$/.test(k)) {
      return path ? `${path}.${k}` : k;
    }
    const found = hasPrivateNoteKey(v, path ? `${path}.${k}` : k);
    if (found) return found;
  }
  return null;
}

function clipComment(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, RELATED_DIAGRAM_REVIEW_COMMENT_MAX_CHARS);
}

function readStringList(raw: unknown, path: string, errors: RelatedDiagramAiIssue[]): string[] {
  if (!Array.isArray(raw)) {
    errors.push(issue("invalid_evidence", "根拠IDは配列である必要があります。", path));
    return [];
  }
  const ids: string[] = [];
  raw.forEach((id, index) => {
    if (typeof id !== "string" || !id.trim()) {
      errors.push(issue("invalid_evidence", "根拠IDが不正です。", `${path}[${index}]`));
      return;
    }
    ids.push(id.trim());
  });
  return ids;
}

function evidenceExists(
  index: RelatedDiagramAiCitationIndex,
  id: string,
  kinds: RelatedDiagramAiCitation["kind"][],
) {
  return kinds.some((kind) => citationExists(index, { kind, id }));
}

function checkEvidenceIds(
  index: RelatedDiagramAiCitationIndex | null,
  ids: string[],
  kinds: RelatedDiagramAiCitation["kind"][],
  path: string,
  errors: RelatedDiagramAiIssue[],
) {
  if (!index) return;
  for (const id of ids) {
    if (!evidenceExists(index, id, kinds)) {
      errors.push(
        issue("citation_not_in_submission", "根拠IDが提出資料に存在しません。", path),
      );
    }
  }
}

function readDimensionFindings(
  raw: unknown,
  errors: RelatedDiagramAiIssue[],
  index: RelatedDiagramAiCitationIndex | null,
): RelatedDiagramAiDimensionFinding[] {
  const findings: RelatedDiagramAiDimensionFinding[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(raw)) {
    errors.push(
      issue("missing_dimension_findings", "dimension_findings がありません。", "dimension_findings"),
    );
    return findings;
  }
  raw.forEach((row, i) => {
    const path = `dimension_findings[${i}]`;
    if (!isRecord(row)) {
      errors.push(issue("invalid_dimension", "4軸の形式が不正です。", path));
      return;
    }
    if ("score" in row) {
      errors.push(
        issue("diagnostic_scores_forbidden", "4軸に点数は付けられません。", `${path}.score`),
      );
    }
    const key = row.key;
    if (
      typeof key !== "string" ||
      !(RELATED_DIAGRAM_AI_DIMENSION_KEYS as readonly string[]).includes(key)
    ) {
      errors.push(issue("unknown_dimension_key", "未知の評価軸です。", `${path}.key`));
      return;
    }
    if (seen.has(key)) {
      errors.push(issue("duplicate_dimension_key", "評価軸が重複しています。", `${path}.key`));
      return;
    }
    seen.add(key);
    const allowed = DIMENSION_STATUSES[key as RelatedDiagramAiDimensionKey];
    const status = row.status;
    if (typeof status !== "string" || !allowed.includes(status)) {
      errors.push(
        issue("invalid_dimension_status", "判定区分が不正です。", `${path}.status`),
      );
    }
    const reason = clipComment(row.reason);
    if (!reason) {
      errors.push(issue("missing_dimension_reason", "判定理由がありません。", `${path}.reason`));
    }
    const cardIds = readStringList(row.card_ids, `${path}.card_ids`, errors);
    const connectionIds = readStringList(row.connection_ids, `${path}.connection_ids`, errors);
    const form3Refs = readStringList(row.form3_refs, `${path}.form3_refs`, errors);
    checkEvidenceIds(index, cardIds, ["card"], `${path}.card_ids`, errors);
    checkEvidenceIds(index, connectionIds, ["connection"], `${path}.connection_ids`, errors);
    checkEvidenceIds(
      index,
      form3Refs,
      ["form3_assessment_card", "form3_information_card", "form3_pattern"],
      `${path}.form3_refs`,
      errors,
    );
    findings.push({
      key: key as RelatedDiagramAiDimensionKey,
      status: typeof status === "string" ? status : "",
      reason,
      cardIds,
      connectionIds,
      form3Refs,
    });
  });
  for (const key of RELATED_DIAGRAM_AI_DIMENSION_KEYS) {
    if (!seen.has(key)) {
      errors.push(
        issue("missing_dimension_key", `評価軸 ${key} がありません。`, "dimension_findings"),
      );
    }
  }
  return findings;
}

function readReviewPoints(
  raw: unknown,
  errors: RelatedDiagramAiIssue[],
  index: RelatedDiagramAiCitationIndex | null,
): RelatedDiagramAiReviewPoint[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) {
    errors.push(issue("invalid_review_points", "review_points は配列である必要があります。", "review_points"));
    return [];
  }
  return raw.flatMap((row, i) => {
    const path = `review_points[${i}]`;
    if (!isRecord(row) || typeof row.type !== "string" || typeof row.reason !== "string") {
      errors.push(issue("invalid_review_point", "確認ポイントの形式が不正です。", path));
      return [];
    }
    const importance = row.importance;
    if (importance !== "low" && importance !== "medium" && importance !== "high") {
      errors.push(issue("invalid_review_point", "importance が不正です。", `${path}.importance`));
      return [];
    }
    const cardIds = readStringList(row.card_ids ?? [], `${path}.card_ids`, errors);
    const connectionIds = readStringList(row.connection_ids ?? [], `${path}.connection_ids`, errors);
    const form3Refs = readStringList(row.form3_refs ?? [], `${path}.form3_refs`, errors);
    checkEvidenceIds(index, cardIds, ["card"], `${path}.card_ids`, errors);
    checkEvidenceIds(index, connectionIds, ["connection"], `${path}.connection_ids`, errors);
    checkEvidenceIds(
      index,
      form3Refs,
      ["form3_assessment_card", "form3_information_card", "form3_pattern"],
      `${path}.form3_refs`,
      errors,
    );
    return [
      {
        type: row.type,
        importance,
        reason: clipComment(row.reason),
        cardIds,
        connectionIds,
        form3Refs,
      },
    ];
  });
}

function readLevel(raw: unknown, errors: RelatedDiagramAiIssue[]): number | null | undefined {
  if (raw === null) return null;
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 1 || raw > 5) {
    errors.push(
      issue("invalid_level", "level は 1〜5 の整数、または null です。", "level"),
    );
    return undefined;
  }
  return raw;
}

function readConfidence(
  raw: unknown,
  errors: RelatedDiagramAiIssue[],
): "HIGH" | "MEDIUM" | "LOW" | null {
  if (raw === "HIGH" || raw === "MEDIUM" || raw === "LOW") return raw;
  errors.push(issue("invalid_confidence", "confidence が不正です。", "confidence"));
  return null;
}

function readAiReviewStatus(
  raw: unknown,
  errors: RelatedDiagramAiIssue[],
): "AUTO_CLEAR" | "REVIEW" | "REQUIRED" | null {
  if (raw === "AUTO_CLEAR" || raw === "REVIEW" || raw === "REQUIRED") return raw;
  errors.push(issue("invalid_review_status", "review_status が不正です。", "review_status"));
  return null;
}

function parseJson(source: string | unknown): unknown {
  if (typeof source !== "string") return source;
  return JSON.parse(source) as unknown;
}

export function validateRelatedDiagramAiResult(input: {
  source: string | unknown;
  actorOrganizationId: string;
  request: RelatedDiagramAiRequestSnapshot | null;
  requestLookup: "found" | "missing" | "skipped";
  citationIndex: RelatedDiagramAiCitationIndex | null;
}): RelatedDiagramAiValidationResult {
  const errors: RelatedDiagramAiIssue[] = [];
  const warnings: RelatedDiagramAiIssue[] = [];
  let raw: unknown = null;
  try {
    raw = parseJson(input.source);
  } catch {
    return {
      raw: null,
      evaluationRequestId: null,
      errors: [issue("invalid_json", "JSON を解析できません。")],
      warnings,
      validationStatus: "invalid",
      reviewStatus: "invalid",
      normalized: null,
    };
  }

  if (!isRecord(raw)) {
    return {
      raw,
      evaluationRequestId: null,
      errors: [issue("invalid_json", "結果はオブジェクトである必要があります。")],
      warnings,
      validationStatus: "invalid",
      reviewStatus: "invalid",
      normalized: null,
    };
  }

  const privatePath = hasPrivateNoteKey(raw);
  if (privatePath) {
    errors.push(
      issue(
        "private_note_contaminated",
        "private_note 相当のキーが含まれています。",
        privatePath,
      ),
    );
  }

  const meta = isRecord(raw.metadata) ? raw.metadata : null;
  if (!meta) {
    errors.push(issue("missing_metadata", "metadata がありません。", "metadata"));
  }

  const evaluationRequestId =
    typeof meta?.evaluation_request_id === "string"
      ? meta.evaluation_request_id
      : null;

  if (meta) {
    if (meta.result_schema_version !== RELATED_DIAGRAM_AI_RESULT_SCHEMA_VERSION) {
      errors.push(
        issue(
          "result_schema_version_mismatch",
          "result_schema_version が関連図AI結果と一致しません。",
          "metadata.result_schema_version",
        ),
      );
    }
    if (meta.evaluation_kind !== RELATED_DIAGRAM_AI_EVALUATION_KIND) {
      errors.push(
        issue(
          "evaluation_kind_mismatch",
          "evaluation_kind は related_diagram である必要があります。",
          "metadata.evaluation_kind",
        ),
      );
    }
    if (!evaluationRequestId) {
      errors.push(
        issue(
          "missing_evaluation_request_id",
          "evaluation_request_id がありません。",
          "metadata.evaluation_request_id",
        ),
      );
    }
  }

  if (input.requestLookup === "missing") {
    errors.push(
      issue(
        "request_not_found",
        "対応する評価リクエストが見つかりません。",
        "metadata.evaluation_request_id",
      ),
    );
  }

  const req = input.request;
  if (req) {
    if (req.organizationId !== input.actorOrganizationId) {
      errors.push(
        issue("organization_mismatch", "組織が評価リクエストと一致しません。"),
      );
    }
    if (evaluationRequestId && evaluationRequestId !== req.evaluationRequestId) {
      errors.push(
        issue(
          "evaluation_request_id_mismatch",
          "evaluation_request_id がリクエストと一致しません。",
        ),
      );
    }
    if (
      typeof meta?.assessment_milestone_id === "string" &&
      meta.assessment_milestone_id !== req.assessmentMilestoneId
    ) {
      errors.push(
        issue(
          "milestone_mismatch",
          "課題IDが評価リクエストと一致しません。",
          "metadata.assessment_milestone_id",
        ),
      );
    }
    if (
      typeof meta?.related_diagram_submission_id === "string" &&
      meta.related_diagram_submission_id !== req.relatedDiagramSubmissionId
    ) {
      errors.push(
        issue(
          "submission_mismatch",
          "提出IDが評価リクエストと一致しません。",
          "metadata.related_diagram_submission_id",
        ),
      );
    }
    if (
      typeof meta?.submission_number === "number" &&
      meta.submission_number !== req.submissionNumber
    ) {
      errors.push(
        issue(
          "submission_number_mismatch",
          "提出番号が評価リクエストと一致しません。",
          "metadata.submission_number",
        ),
      );
    }
    if (
      typeof meta?.package_schema_version === "number" &&
      meta.package_schema_version !== req.packageSchemaVersion
    ) {
      errors.push(
        issue(
          "package_schema_version_mismatch",
          "package_schema_version がリクエストと一致しません。",
          "metadata.package_schema_version",
        ),
      );
    }
    if (
      typeof meta?.compass_policy_version === "string" &&
      meta.compass_policy_version !== req.compassPolicyVersion
    ) {
      errors.push(
        issue(
          "compass_policy_version_mismatch",
          "compass_policy_version がリクエストと一致しません。",
          "metadata.compass_policy_version",
        ),
      );
    }
    if (
      typeof meta?.rubric_version === "string" &&
      meta.rubric_version !== req.rubricVersion
    ) {
      errors.push(
        issue(
          "rubric_version_mismatch",
          "rubric_version がリクエストと一致しません。",
          "metadata.rubric_version",
        ),
      );
    }
    const resultGold =
      meta?.gold_standard_version == null
        ? null
        : String(meta.gold_standard_version);
    if ((resultGold ?? null) !== (req.goldStandardVersion ?? null)) {
      errors.push(
        issue(
          "gold_standard_version_mismatch",
          "gold_standard_version がリクエストと一致しません。",
          "metadata.gold_standard_version",
        ),
      );
    }
    if (req.status === "expired" || new Date(req.expiresAt).getTime() <= Date.now()) {
      errors.push(issue("request_expired", "評価リクエストの有効期限が切れています。"));
    }
  } else if (input.requestLookup === "found") {
    errors.push(issue("request_not_found", "評価リクエストを照合できません。"));
  }

  const hint = raw.staging_hint;
  if (!isRecord(hint) || hint.auto_apply_forbidden !== true) {
    errors.push(
      issue(
        "auto_apply_forbidden_required",
        "staging_hint.auto_apply_forbidden が true である必要があります。",
        "staging_hint.auto_apply_forbidden",
      ),
    );
  }

  if (raw.item_evaluations != null || raw.diagnostic_total != null) {
    errors.push(
      issue(
        "diagnostic_scores_forbidden",
        "4軸の点数と診断合計はAI結果に含められません。",
        "item_evaluations",
      ),
    );
  }
  if (isRecord(raw.overall_level) && "score" in raw.overall_level) {
    errors.push(
      issue(
        "diagnostic_scores_forbidden",
        "overall_level.score は使えません。level を使ってください。",
        "overall_level.score",
      ),
    );
  }

  const dimensionFindings = readDimensionFindings(raw.dimension_findings, errors, input.citationIndex);
  const reviewPoints = readReviewPoints(raw.review_points, errors, input.citationIndex);
  const level = readLevel(raw.level, errors);
  const levelRationale = clipComment(raw.level_rationale);
  if (!levelRationale) {
    errors.push(
      issue("missing_level_rationale", "到達レベルの根拠がありません。", "level_rationale"),
    );
  }
  const confidence = readConfidence(raw.confidence, errors);
  const aiReviewStatus = readAiReviewStatus(raw.review_status, errors);
  if (level === null && aiReviewStatus != null && aiReviewStatus !== "REQUIRED") {
    errors.push(
      issue(
        "level_null_requires_review",
        "level が null のときは review_status を REQUIRED にしてください。",
        "review_status",
      ),
    );
  }
  const teacherSummary = clipComment(raw.teacher_summary);
  if (!teacherSummary) {
    errors.push(
      issue("missing_teacher_summary", "教員向け要約がありません。", "teacher_summary"),
    );
  }

  const feedback = isRecord(raw.student_feedback_draft)
    ? raw.student_feedback_draft
    : {};
  const observation = isRecord(raw.teacher_observation)
    ? raw.teacher_observation
    : {};
  if (
    "overall_comment" in observation ||
    "strengths" in observation ||
    "next_steps" in observation ||
    "student_visible" in observation
  ) {
    errors.push(
      issue(
        "teacher_observation_student_fields",
        "teacher_observation に学生向けフィールドを混ぜられません。",
        "teacher_observation",
      ),
    );
  }

  const uncertainty = isRecord(raw.uncertainty) ? raw.uncertainty : {};
  const invented =
    uncertainty.invented_patient_facts === true
      ? true
      : uncertainty.invented_patient_facts === false
        ? false
        : null;
  if (invented === true) {
    errors.push(
      issue(
        "invented_patient_facts",
        "資料にない患者情報を補った結果は取り込めません。",
        "uncertainty.invented_patient_facts",
      ),
    );
  }
  if (invented === false) {
    warnings.push(
      issue(
        "invented_patient_facts_unverified",
        "invented_patient_facts: false は自己申告です。内容の正しさは検証できた扱いをしません。教員確認が必要です。",
        "uncertainty.invented_patient_facts",
      ),
    );
  }

  const validationStatus =
    errors.length > 0 ? "invalid" : warnings.length > 0 ? "warning" : "ok";

  const normalized: RelatedDiagramAiNormalizedResult | null =
    errors.length > 0
      ? null
      : {
          metadata: {
            resultSchemaVersion: RELATED_DIAGRAM_AI_RESULT_SCHEMA_VERSION,
            evaluationKind: RELATED_DIAGRAM_AI_EVALUATION_KIND,
            evaluationRequestId: evaluationRequestId ?? "",
            assessmentMilestoneId:
              typeof meta?.assessment_milestone_id === "string"
                ? meta.assessment_milestone_id
                : req?.assessmentMilestoneId ?? "",
            relatedDiagramSubmissionId:
              typeof meta?.related_diagram_submission_id === "string"
                ? meta.related_diagram_submission_id
                : req?.relatedDiagramSubmissionId ?? "",
            submissionNumber:
              typeof meta?.submission_number === "number"
                ? meta.submission_number
                : req?.submissionNumber ?? 0,
            packageSchemaVersion:
              typeof meta?.package_schema_version === "number"
                ? meta.package_schema_version
                : RELATED_DIAGRAM_AI_PACKAGE_SCHEMA_VERSION,
            compassPolicyVersion:
              typeof meta?.compass_policy_version === "string"
                ? meta.compass_policy_version
                : RELATED_DIAGRAM_AI_POLICY_VERSION,
            rubricVersion:
              typeof meta?.rubric_version === "string"
                ? meta.rubric_version
                : RELATED_DIAGRAM_AI_RUBRIC_VERSION,
            goldStandardVersion:
              meta?.gold_standard_version == null
                ? null
                : String(meta.gold_standard_version),
            caseVersion:
              meta?.case_version == null ? null : String(meta.case_version),
            generatedAt:
              typeof meta?.generated_at === "string" ? meta.generated_at : null,
            locale: typeof meta?.locale === "string" ? meta.locale : null,
          },
          items: [],
          scores: {},
          diagnosticTotal: 0,
          overallLevel: level ?? null,
          overallRationale: levelRationale,
          confidence,
          aiReviewStatus,
          dimensionFindings,
          reviewPoints,
          teacherSummary,
          studentFeedbackDraft: {
            overallComment: clipComment(feedback.overall_comment),
            strengths: clipComment(feedback.strengths),
            nextSteps: clipComment(feedback.next_steps),
            missingInformation: clipComment(feedback.missing_information),
          },
          teacherObservation: {
            summary: clipComment(observation.summary),
            notes: clipComment(observation.notes),
          },
          uncertaintyNotes: clipComment(uncertainty.notes),
          inventedPatientFactsDeclared: invented,
        };

  return {
    raw,
    evaluationRequestId,
    errors,
    warnings,
    validationStatus,
    reviewStatus: errors.length > 0 ? "invalid" : "needs_review",
    normalized,
  };
}

export function relatedDiagramAiImportPreview(input: {
  fileName: string;
  validated: RelatedDiagramAiValidationResult;
  requestFound: boolean;
  requestExpired: boolean;
  channel: RelatedDiagramAiChannel;
  isVerificationAccount: boolean | null;
}) {
  return {
    fileName: input.fileName,
    evaluationRequestId: input.validated.evaluationRequestId,
    validationStatus: input.validated.validationStatus,
    reviewStatus: input.validated.reviewStatus,
    errors: input.validated.errors,
    warnings: input.validated.warnings,
    requestFound: input.requestFound,
    requestExpired: input.requestExpired,
    channel: input.channel,
    isVerificationAccount: input.isVerificationAccount,
    diagnosticTotal: input.validated.normalized?.diagnosticTotal ?? null,
    overallLevel: input.validated.normalized?.overallLevel ?? null,
  };
}
