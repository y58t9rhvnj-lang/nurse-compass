/**
 * Related-diagram AI evaluation versions.
 * Separate from Form2/Form3 AI (package/result/rubric v1 / "3").
 */

export const RELATED_DIAGRAM_AI_PACKAGE_SCHEMA_VERSION = 1 as const;
export const RELATED_DIAGRAM_AI_RESULT_SCHEMA_VERSION = 1 as const;
export const RELATED_DIAGRAM_AI_EXPORT_SCHEMA_VERSION = 1 as const;

/** Evaluation instructions derived from relatedDiagramRubric.ts (docs/22, docs/24). */
export const RELATED_DIAGRAM_AI_POLICY_VERSION = "rd.2026.1" as const;

/** Existing human RD rubric (RD-1–4 + independent overall). */
export const RELATED_DIAGRAM_AI_RUBRIC_VERSION = "rd-1" as const;

export const RELATED_DIAGRAM_AI_REQUEST_TTL_DAYS = 90 as const;

export const RELATED_DIAGRAM_AI_EVALUATION_KIND = "related_diagram" as const;

/** Existing Patient A gold document version. Do not invent other gold versions. */
export const RELATED_DIAGRAM_AI_KNOWN_GOLD_STANDARD_VERSION = "patient-a/1" as const;
export const RELATED_DIAGRAM_AI_KNOWN_CASE_VERSION = "patient-a/1" as const;

export const RELATED_DIAGRAM_AI_LOCALE = "ja-JP" as const;
