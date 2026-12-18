/**
 * Related-diagram AI evaluation package (one submission).
 * Built only from the frozen submission snapshot.
 */

import type { GoldStandardDocument } from "../../../gold/types";
import {
  relatedDiagramAiCompassPolicy,
  relatedDiagramAiEvaluationInstructions,
  relatedDiagramAiOutputSchemaHint,
  relatedDiagramAiRubricBlock,
} from "./relatedDiagramAiInstructions";
import {
  relatedDiagramAiLimitationNotes,
  type RelatedDiagramAiMaterials,
} from "./relatedDiagramAiMaterials";
import type { RelatedDiagramAiChannel } from "./relatedDiagramAiVerification";
import {
  RELATED_DIAGRAM_AI_EVALUATION_KIND,
  RELATED_DIAGRAM_AI_EXPORT_SCHEMA_VERSION,
  RELATED_DIAGRAM_AI_KNOWN_CASE_VERSION,
  RELATED_DIAGRAM_AI_KNOWN_GOLD_STANDARD_VERSION,
  RELATED_DIAGRAM_AI_LOCALE,
  RELATED_DIAGRAM_AI_PACKAGE_SCHEMA_VERSION,
  RELATED_DIAGRAM_AI_POLICY_VERSION,
  RELATED_DIAGRAM_AI_RESULT_SCHEMA_VERSION,
  RELATED_DIAGRAM_AI_RUBRIC_VERSION,
} from "./relatedDiagramAiVersions";

export type RelatedDiagramAiGoldRef = {
  available: boolean;
  version: typeof RELATED_DIAGRAM_AI_KNOWN_GOLD_STANDARD_VERSION | null;
  caseVersion: typeof RELATED_DIAGRAM_AI_KNOWN_CASE_VERSION | null;
  document: GoldStandardDocument | null;
};

export type RelatedDiagramAiPackageIdentity = {
  evaluationRequestId: string;
  assessmentMilestoneId: string;
  relatedDiagramSubmissionId: string;
  submissionNumber: number;
  caseId: string;
  patientId: string | null;
  channel: RelatedDiagramAiChannel;
  isVerificationAccount: boolean;
  generatedAt: string;
  generatedByRole: "teacher" | "admin";
};

export type RelatedDiagramAiPackage = {
  metadata: Record<string, unknown>;
  compass_policy: Record<string, unknown>;
  rubric: Record<string, unknown>;
  gold_standard: Record<string, unknown>;
  case_context: Record<string, unknown>;
  student_submission: Record<string, unknown>;
  evaluation_instructions: Record<string, unknown>;
  output_schema_hint: Record<string, unknown>;
};

export function resolveRelatedDiagramAiGoldRef(input: {
  patientId: string | null;
  goldDocument: GoldStandardDocument | null;
}): RelatedDiagramAiGoldRef {
  if (input.patientId === "A" && input.goldDocument) {
    return {
      available: true,
      version: RELATED_DIAGRAM_AI_KNOWN_GOLD_STANDARD_VERSION,
      caseVersion: RELATED_DIAGRAM_AI_KNOWN_CASE_VERSION,
      document: input.goldDocument,
    };
  }
  return {
    available: false,
    version: null,
    caseVersion: input.patientId === "A" ? RELATED_DIAGRAM_AI_KNOWN_CASE_VERSION : null,
    document: null,
  };
}

function goldStandardBlock(gold: RelatedDiagramAiGoldRef): Record<string, unknown> {
  if (!gold.available || !gold.document || !gold.version) {
    return {
      available: false,
      version: null,
      note: "この提出に紐づく実在の基準資料は確認できなかった。架空の基準版は置かない。",
    };
  }
  const doc = gold.document;
  return {
    available: true,
    version: gold.version,
    kind: "patient_a_case_facts",
    use: "case_facts_only",
    not_a_related_diagram_answer_key: true,
    note: "患者Aの既存資料（patient-a/1）から症例事実だけを抜粋した参照。関連図の模範図・模範答案ではない。assessment_criteria、initial_understanding、integrated_understanding、meaning は評価入力に含めない。参照事実を学生の提出成果として加点せず、提出にない情報も補完しない。",
    schema_version: doc.schemaVersion,
    remaining_unknowns: [...doc.remainingUnknowns],
    critical_thinking_points: doc.criticalThinkingPoints.map((ctp) => ({
      id: ctp.id,
      title: ctp.title ?? null,
      facts: [...ctp.facts],
      missing: [...ctp.missing],
      gordon_lenses: [...ctp.gordonLenses],
    })),
  };
}

function graphForPackage(graph: RelatedDiagramAiMaterials["graph"]) {
  return {
    semantic_schema_version: graph.semanticSchemaVersion,
    cards: graph.cards.map((card) => ({
      id: card.id,
      card_type: card.cardType,
      text: card.text,
      state: card.state,
      origin: card.origin,
      origin_note:
        "出典ラベル。学生の貢献や初期Knowledgeからの編集を、origin だけで断定しない。",
    })),
    connections: graph.connections.map((conn) => ({
      id: conn.id,
      source_card_id: conn.sourceCardId,
      target_card_id: conn.targetCardId,
      relation_type: conn.relationType,
      origin: conn.origin,
      origin_note:
        "出典ラベル。学生が引いた線であることの証明には使わない。",
    })),
    card_sources: graph.cardSources.map((source) => ({
      id: source.id,
      card_id: source.cardId,
      source_type: source.sourceType,
      source_id: source.sourceId,
      source_version: source.sourceVersion,
      source_pattern: source.sourcePattern,
      source_excerpt: source.sourceExcerpt ?? null,
      selected_text: source.selectedText ?? null,
      edited_text: source.editedText ?? null,
    })),
    nursing_problems: graph.nursingProblems.map((np) => ({
      card_id: np.cardId,
      status: np.status,
      priority: np.priority,
    })),
    nursing_problem_supports: graph.nursingProblemSupports.map((s) => ({
      nursing_problem_card_id: s.nursingProblemCardId,
      supporting_card_id: s.supportingCardId,
    })),
    integrations: graph.integrations.map((i) => ({
      id: i.id,
      result_problem_card_id: i.resultProblemCardId,
    })),
    integration_members: graph.integrationMembers.map((m) => ({
      integration_id: m.integrationId,
      source_problem_card_id: m.sourceProblemCardId,
    })),
  };
}

export function buildRelatedDiagramAiPackage(input: {
  identity: RelatedDiagramAiPackageIdentity;
  materials: RelatedDiagramAiMaterials;
  gold: RelatedDiagramAiGoldRef;
  diagramSource?: "submission_snapshot" | "latest_saved";
}): RelatedDiagramAiPackage {
  const { identity, materials, gold } = input;
  const diagramSource = input.diagramSource ?? "submission_snapshot";
  const limitationNotes = relatedDiagramAiLimitationNotes(
    materials.limitations,
    diagramSource,
  );

  return {
    metadata: {
      package_schema_version: RELATED_DIAGRAM_AI_PACKAGE_SCHEMA_VERSION,
      result_schema_version: RELATED_DIAGRAM_AI_RESULT_SCHEMA_VERSION,
      export_schema_version: RELATED_DIAGRAM_AI_EXPORT_SCHEMA_VERSION,
      evaluation_kind: RELATED_DIAGRAM_AI_EVALUATION_KIND,
      evaluation_channel: identity.channel,
      is_verification_account: identity.isVerificationAccount,
      compass_policy_version: RELATED_DIAGRAM_AI_POLICY_VERSION,
      rubric_version: RELATED_DIAGRAM_AI_RUBRIC_VERSION,
      gold_standard_version: gold.version,
      case_version: gold.caseVersion,
      generated_at: identity.generatedAt,
      evaluation_request_id: identity.evaluationRequestId,
      assessment_milestone_id: identity.assessmentMilestoneId,
      related_diagram_submission_id: identity.relatedDiagramSubmissionId,
      submission_number: identity.submissionNumber,
      generated_by_role: identity.generatedByRole,
      locale: RELATED_DIAGRAM_AI_LOCALE,
    },
    compass_policy: relatedDiagramAiCompassPolicy(diagramSource),
    rubric: relatedDiagramAiRubricBlock(),
    gold_standard: goldStandardBlock(gold),
    case_context: {
      case_id: identity.caseId,
      patient_id: identity.patientId,
      case_version: gold.caseVersion,
      limitations: limitationNotes,
    },
    student_submission: {
      graph: graphForPackage(materials.graph),
      form3_snapshot: materials.form3,
      form3_missing: materials.limitations.form3Missing,
      knowledge_snapshot: materials.knowledgeSnapshot,
      source_versions: materials.sourceVersions,
      route_scene: {
        purpose: "reproduction_only",
        not_for_scoring: true,
        payload: materials.routeScene,
      },
      citation_index: materials.citationIndex.byKind,
      material_limitations: materials.limitations,
      limitation_notes: limitationNotes,
    },
    evaluation_instructions: relatedDiagramAiEvaluationInstructions({
      form3Missing: materials.limitations.form3Missing,
      goldAvailable: gold.available,
      diagramSource,
    }),
    output_schema_hint: relatedDiagramAiOutputSchemaHint(),
  };
}
