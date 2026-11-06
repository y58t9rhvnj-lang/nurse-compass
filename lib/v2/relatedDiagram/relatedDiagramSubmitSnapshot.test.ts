/**
 * Submit snapshot includes graph, routeScene, used knowledge, form3 versions.
 * Run: ./node_modules/.bin/jiti lib/v2/relatedDiagram/relatedDiagramSubmitSnapshot.test.ts
 */

import assert from "node:assert/strict";
import { createEmptySemanticGraph, upsertCard } from "./semanticGraph";
import { buildRelatedDiagramKnowledgeSnapshot } from "./relatedDiagramKnowledgeSnapshot";
import {
  buildRelatedDiagramSubmitArtifacts,
  buildRelatedDiagramSubmitDiagramSnapshot,
} from "./relatedDiagramSubmitSnapshot";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed += 1;
    console.log(`ok - ${name}`);
  } catch (e) {
    console.error(`FAIL - ${name}`);
    throw e;
  }
}

function graphWithKnowledge() {
  let g = createEmptySemanticGraph();
  const k = upsertCard(g, {
    id: "k1",
    cardType: "knowledge",
    text: "ドパミン過活動",
    state: null,
    origin: "knowledge_library",
  });
  assert.equal(k.ok, true);
  if (!k.ok) throw new Error("k");
  g = k.graph;
  const u = upsertCard(g, {
    id: "u1",
    cardType: "understanding",
    text: "不眠",
    state: "current",
    origin: "form3_assessment",
  });
  assert.equal(u.ok, true);
  if (!u.ok) throw new Error("u");
  return u.graph;
}

test("A. knowledge snapshot uses cards actually in the figure", () => {
  const graph = graphWithKnowledge();
  const snap = buildRelatedDiagramKnowledgeSnapshot({
    graph,
    knowledgeGroupId: "kg-1",
    knowledgeVersion: "2026.1",
    groupMeta: { title: "病態", topicKey: "schizophrenia" },
  });
  assert.deepEqual(snap.usedCardIds, ["k1"]);
  assert.equal(snap.cards.length, 1);
  assert.equal(snap.cards[0]?.text, "ドパミン過活動");
  assert.equal(
    snap.cards.some((c) => c.id === "u1"),
    false,
  );
});

test("B. unused library cards are not copied from metadata", () => {
  const snap = buildRelatedDiagramKnowledgeSnapshot({
    graph: createEmptySemanticGraph(),
    knowledgeGroupId: "kg-1",
    knowledgeVersion: "2026.1",
    groupMeta: { title: "病態", topicKey: "schizophrenia" },
  });
  assert.deepEqual(snap.usedCardIds, []);
  assert.deepEqual(snap.cards, []);
  assert.equal(snap.knowledgeGroupId, "kg-1");
});

test("C. diagram snapshot clones graph and routeScene", () => {
  const graph = graphWithKnowledge();
  const route = { schema: "rd.routeScene.v1", routes: [{ connectionId: "c1" }] };
  const built = buildRelatedDiagramSubmitDiagramSnapshot({
    relatedDiagramId: "rd-1",
    caseId: "SP-001",
    studentRef: "student-1",
    submittedAt: "2026-10-09T00:00:00.000Z",
    assessmentCycleId: "cycle-1",
    assessmentMilestoneId: "ms-rd",
    knowledgeGroupId: "kg-1",
    knowledgeVersion: "2026.1",
    statusAtSubmit: "draft",
    relatedDiagramVersion: 4,
    canvasSchemaVersion: "1",
    graph,
    routeScene: route,
  });
  assert.equal(built.ok, true);
  if (!built.ok) return;
  assert.equal(built.snapshot.routeScene && typeof built.snapshot.routeScene, "object");
  (route.routes[0] as { connectionId: string }).connectionId = "changed";
  assert.equal(
    (built.snapshot.routeScene as { routes: Array<{ connectionId: string }> })
      .routes[0]?.connectionId,
    "c1",
  );
  graph.cards[0]!.text = "changed";
  assert.equal(
    built.snapshot.graph.cards.find((c) => c.id === "k1")?.text,
    "ドパミン過活動",
  );
});

test("D. artifacts freeze form3 version independently of later edits", () => {
  const graph = graphWithKnowledge();
  const payload = { note: "提出時点" };
  const artifacts = buildRelatedDiagramSubmitArtifacts({
    graph,
    routeScene: null,
    knowledgeGroupId: "kg-1",
    knowledgeVersion: "2026.1",
    form3: { id: "f3", version: 7, payload },
    relatedDiagramVersion: 4,
  });
  assert.equal(artifacts.form3SnapshotRef, "f3:v7");
  assert.equal(artifacts.sourceVersions.form3, 7);
  (payload as { note: string }).note = "後から編集";
  assert.equal(
    (artifacts.form3Snapshot as { note: string }).note,
    "提出時点",
  );
});

console.log(`\n${passed} passed`);
