/**
 * Reference checks for the combined final evaluation package.
 * Original dangling references stay distinct from references lost at export.
 */

type Rec = Record<string, unknown>;

export type CombinedIntegrityCounts = {
  students: number;
  submitted: number;
  unsubmitted: number;
  form2Saved: number;
  form3Saved: number;
  diagramSaved: number;
  duplicateAnonymousIds: number;
  originalMissingCardRefs: number;
  originalMissingConnectionRefs: number;
  originalMissingEndpoints: number;
  originalMissingForm3Refs: number;
  exportLostCardRefs: number;
  exportLostConnectionRefs: number;
  exportLostEndpoints: number;
  exportLostForm3Refs: number;
  exportChangedIds: number;
  phoneDamagedIds: number;
  topLevelCardsEmpty: number;
  topLevelEvidenceEmpty: number;
  form3CardsPresent: number;
};

function isRecord(value: unknown): value is Rec {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function idsOf(rows: unknown[], key = "id"): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    if (isRecord(row) && typeof row[key] === "string" && row[key]) ids.add(row[key] as string);
  }
  return ids;
}

function bodyOf(artifact: unknown): unknown {
  return isRecord(artifact) ? artifact.body : artifact;
}

function statusOf(artifact: unknown): string | null {
  return isRecord(artifact) && typeof artifact.status === "string" ? artifact.status : null;
}

function collectIds(value: unknown, key = "", out: string[] = []): string[] {
  if (typeof value === "string") {
    if (key === "id" || key.endsWith("Id") || key.endsWith("Ids") || key === "form3Refs") out.push(value);
    return out;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectIds(item, key, out);
    return out;
  }
  if (!isRecord(value)) return out;
  for (const [childKey, child] of Object.entries(value)) collectIds(child, childKey, out);
  return out;
}

function countMissing(refs: string[], known: Set<string>): number {
  return refs.filter((id) => id.length > 0 && !known.has(id)).length;
}

function form3Refs(form3: unknown) {
  const root = isRecord(form3) ? form3 : {};
  const information = asArray(root.informationCards);
  const assessments = asArray(root.assessmentCards);
  const infoIds = idsOf(information);
  const assessIds = idsOf(assessments);
  const evidence: string[] = [];
  for (const card of assessments) {
    if (!isRecord(card)) continue;
    for (const id of asArray(card.evidenceInformationIds)) {
      if (typeof id === "string") evidence.push(id);
    }
  }
  return { infoIds, assessIds, evidence, informationCount: information.length };
}

function diagramRefs(diagram: unknown) {
  const root = isRecord(diagram) ? diagram : {};
  const graph = isRecord(root.graph) ? root.graph : root;
  const cards = asArray(graph.cards);
  const connections = asArray(graph.connections);
  const sources = asArray(graph.cardSources);
  const cardIds = idsOf(cards);
  const connectionIds = idsOf(connections);
  const endpoints: string[] = [];
  for (const connection of connections) {
    if (!isRecord(connection)) continue;
    if (typeof connection.sourceCardId === "string") endpoints.push(connection.sourceCardId);
    if (typeof connection.targetCardId === "string") endpoints.push(connection.targetCardId);
  }
  const sourceCards: string[] = [];
  const form3Info: string[] = [];
  const form3Assess: string[] = [];
  const candidateEvidence: string[] = [];
  for (const source of sources) {
    if (!isRecord(source)) continue;
    if (typeof source.cardId === "string") sourceCards.push(source.cardId);
    if (source.sourceType === "form3_information_card" && typeof source.sourceId === "string") {
      form3Info.push(source.sourceId);
    }
    if (source.sourceType === "form3_assessment" && typeof source.sourceId === "string") {
      form3Assess.push(source.sourceId);
    }
    for (const id of asArray(source.candidateEvidenceInformationIds)) {
      if (typeof id === "string") candidateEvidence.push(id);
    }
  }
  return {
    cardIds,
    connectionIds,
    endpoints,
    sourceCards,
    form3Info,
    form3Assess,
    candidateEvidence,
  };
}

function emptyCounts(): CombinedIntegrityCounts {
  return {
    students: 0,
    submitted: 0,
    unsubmitted: 0,
    form2Saved: 0,
    form3Saved: 0,
    diagramSaved: 0,
    duplicateAnonymousIds: 0,
    originalMissingCardRefs: 0,
    originalMissingConnectionRefs: 0,
    originalMissingEndpoints: 0,
    originalMissingForm3Refs: 0,
    exportLostCardRefs: 0,
    exportLostConnectionRefs: 0,
    exportLostEndpoints: 0,
    exportLostForm3Refs: 0,
    exportChangedIds: 0,
    phoneDamagedIds: 0,
    topLevelCardsEmpty: 0,
    topLevelEvidenceEmpty: 0,
    form3CardsPresent: 0,
  };
}

export function inspectCombinedEvaluationPair(original: {
  form3: unknown;
  relatedDiagram: unknown;
  informationCards: unknown;
  evidenceLinks: unknown;
}, exported: {
  form3: unknown;
  relatedDiagram: unknown;
  informationCards: unknown;
  evidence: unknown;
}): CombinedIntegrityCounts {
  const counts = emptyCounts();
  const originalForm3 = form3Refs(original.form3);
  const exportedForm3 = form3Refs(bodyOf(exported.form3));
  const originalDiagram = diagramRefs(original.relatedDiagram);
  const exportedDiagram = diagramRefs(bodyOf(exported.relatedDiagram));

  counts.originalMissingCardRefs = countMissing(originalForm3.evidence, originalForm3.infoIds)
    + countMissing(originalDiagram.candidateEvidence, originalForm3.infoIds);
  counts.originalMissingConnectionRefs = 0;
  counts.originalMissingEndpoints = countMissing(originalDiagram.endpoints, originalDiagram.cardIds)
    + countMissing(originalDiagram.sourceCards, originalDiagram.cardIds);
  counts.originalMissingForm3Refs = countMissing(originalDiagram.form3Info, originalForm3.infoIds)
    + countMissing(originalDiagram.form3Assess, originalForm3.assessIds);

  const exportMissingCards = countMissing(exportedForm3.evidence, exportedForm3.infoIds)
    + countMissing(exportedDiagram.candidateEvidence, exportedForm3.infoIds);
  const exportMissingEndpoints = countMissing(exportedDiagram.endpoints, exportedDiagram.cardIds)
    + countMissing(exportedDiagram.sourceCards, exportedDiagram.cardIds);
  const exportMissingForm3 = countMissing(exportedDiagram.form3Info, exportedForm3.infoIds)
    + countMissing(exportedDiagram.form3Assess, exportedForm3.assessIds);

  counts.exportLostCardRefs = Math.max(0, exportMissingCards - counts.originalMissingCardRefs);
  counts.exportLostEndpoints = Math.max(0, exportMissingEndpoints - counts.originalMissingEndpoints);
  counts.exportLostForm3Refs = Math.max(0, exportMissingForm3 - counts.originalMissingForm3Refs);

  const originalIds = collectIds({
    form3: original.form3,
    relatedDiagram: original.relatedDiagram,
    informationCards: original.informationCards,
    evidenceLinks: original.evidenceLinks,
  });
  const exportedIds = collectIds({
    form3: bodyOf(exported.form3),
    relatedDiagram: bodyOf(exported.relatedDiagram),
    informationCards: bodyOf(exported.informationCards),
    evidence: bodyOf(exported.evidence),
  });
  counts.phoneDamagedIds = exportedIds.filter((id) => id.includes("[PHONE]") || id.includes("[REDACTED]")).length;
  if (originalIds.length !== exportedIds.length || originalIds.some((id, index) => id !== exportedIds[index])) {
    const originalSet = originalIds.join("\n");
    const exportedSet = exportedIds.join("\n");
    counts.exportChangedIds = originalSet === exportedSet ? 0 : 1;
    if (originalIds.length === exportedIds.length) {
      counts.exportChangedIds = originalIds.filter((id, index) => id !== exportedIds[index]).length;
    } else {
      counts.exportChangedIds = Math.abs(originalIds.length - exportedIds.length)
        + originalIds.filter((id) => !exportedIds.includes(id)).length;
    }
  }

  const topCards = original.informationCards;
  const topLinks = original.evidenceLinks;
  counts.topLevelCardsEmpty = !Array.isArray(topCards) || topCards.length === 0 ? 1 : 0;
  counts.topLevelEvidenceEmpty = !Array.isArray(topLinks) || topLinks.length === 0 ? 1 : 0;
  counts.form3CardsPresent = originalForm3.informationCount > 0 ? 1 : 0;
  return counts;
}

export function inspectCombinedEvaluationDocument(
  originals: Array<{
    anonymousEvalId: string;
    source: string;
    form2: unknown;
    form3: unknown;
    relatedDiagram: unknown;
    informationCards: unknown;
    evidenceLinks: unknown;
  }>,
  document: { students?: unknown },
): CombinedIntegrityCounts {
  const counts = emptyCounts();
  const students = asArray(document.students);
  counts.students = students.length;
  const seen = new Set<string>();
  const exportedById = new Map<string, Rec>();
  for (const student of students) {
    if (!isRecord(student) || typeof student.anonymousEvalId !== "string") continue;
    if (seen.has(student.anonymousEvalId)) counts.duplicateAnonymousIds += 1;
    seen.add(student.anonymousEvalId);
    exportedById.set(student.anonymousEvalId, student);
    if (student.source === "submitted") counts.submitted += 1;
    if (student.source === "unsubmitted_teacher_capture") counts.unsubmitted += 1;
    if (statusOf(student.form2) === "saved") counts.form2Saved += 1;
    if (statusOf(student.form3) === "saved") counts.form3Saved += 1;
    if (statusOf(student.relatedDiagram) === "saved") counts.diagramSaved += 1;
  }

  for (const original of originals) {
    const exported = exportedById.get(original.anonymousEvalId);
    if (!exported) {
      counts.exportChangedIds += 1;
      continue;
    }
    const pair = inspectCombinedEvaluationPair(original, {
      form3: exported.form3,
      relatedDiagram: exported.relatedDiagram,
      informationCards: exported.informationCards,
      evidence: exported.evidence,
    });
    counts.originalMissingCardRefs += pair.originalMissingCardRefs;
    counts.originalMissingEndpoints += pair.originalMissingEndpoints;
    counts.originalMissingForm3Refs += pair.originalMissingForm3Refs;
    counts.exportLostCardRefs += pair.exportLostCardRefs;
    counts.exportLostEndpoints += pair.exportLostEndpoints;
    counts.exportLostForm3Refs += pair.exportLostForm3Refs;
    counts.exportChangedIds += pair.exportChangedIds;
    counts.phoneDamagedIds += pair.phoneDamagedIds;
    counts.topLevelCardsEmpty += pair.topLevelCardsEmpty;
    counts.topLevelEvidenceEmpty += pair.topLevelEvidenceEmpty;
    counts.form3CardsPresent += pair.form3CardsPresent;
  }
  return counts;
}
