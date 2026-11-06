import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createEmptyForm3 } from "@/lib/form3/form3Types";
import { hydrateForm3ReadPath } from "@/lib/form3/v2/form3V2ReadPath";
import { clonePatientAForm3SkeletonSnapshot } from "@/lib/v2/relatedDiagram/fixtures/patientAForm3SkeletonSnapshot";
import {
  emptyForm3ReadModel,
  mapUnknownForm3PayloadToReadModel,
} from "@/lib/v2/relatedDiagram/form3AssessmentReadModel";
import type { Form2Snapshot, Form3Snapshot } from "@/lib/v2/notebook/types";
import type { RelatedDiagramForm3ReadModel } from "@/lib/v2/relatedDiagram/form3AssessmentReadModel";
import ManualCaptureStudio from "@/components/v2/manual/ManualCaptureStudio";

export const dynamic = "force-dynamic";

const DUMP_PATH = join(process.cwd(), "tmp/manual-capture-99999991.json");

function skeletonRawPayload() {
  const snap = clonePatientAForm3SkeletonSnapshot();
  return {
    snap,
    rawPayload: {
      schemaVersion: 2 as const,
      patientId: "A",
      updatedAt: snap.updatedAt,
      informationCards: snap.informationCards,
      assessmentCards: snap.assessmentCards,
    },
  };
}

function form3SnapshotFromSkeleton(): Form3Snapshot {
  const { snap, rawPayload } = skeletonRawPayload();
  const hydrated = hydrateForm3ReadPath(rawPayload, "A");
  return {
    payload: createEmptyForm3("A"),
    version: snap.source.dbVersion,
    updatedAt: snap.updatedAt,
    persistedSchemaVersion: 2,
    rawPayload: hydrated.dataV2,
  };
}

function form3ModelFromSkeleton(): RelatedDiagramForm3ReadModel {
  const { snap, rawPayload } = skeletonRawPayload();
  const hydrated = hydrateForm3ReadPath(rawPayload, "A");
  const mapped = mapUnknownForm3PayloadToReadModel({
    form3RecordId: "manual-capture-local",
    sourceVersion: snap.source.dbVersion,
    payload: hydrated.dataV2,
  });
  return mapped.ok
    ? mapped.model
    : emptyForm3ReadModel({
        form3RecordId: "manual-capture-local",
        sourceVersion: snap.source.dbVersion,
      });
}

function readDump(): {
  form2: Form2Snapshot | null;
  canvasTitles: string[];
} {
  if (!existsSync(DUMP_PATH)) {
    return { form2: null, canvasTitles: ["練習用キャンバス"] };
  }
  const raw = JSON.parse(readFileSync(DUMP_PATH, "utf8")) as {
    form2?: Form2Snapshot | null;
    canvasTitles?: string[];
  };
  const form2 = raw.form2 ?? null;
  if (form2?.payload?.student) {
    form2.payload.student.studentNumber = "撮影用";
    form2.payload.student.studentName = "学生";
  }
  return {
    form2,
    canvasTitles:
      raw.canvasTitles && raw.canvasTitles.length > 0
        ? raw.canvasTitles
        : ["練習用キャンバス"],
  };
}

export default function ManualCapturePage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }

  const dump = readDump();
  return (
    <Suspense fallback={null}>
      <ManualCaptureStudio
        initialForm2={dump.form2}
        initialForm3={form3SnapshotFromSkeleton()}
        form3Model={form3ModelFromSkeleton()}
        canvasTitles={dump.canvasTitles}
      />
    </Suspense>
  );
}
