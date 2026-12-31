/**
 * Distinguishes Form2 field reflections in the combined final evaluation pack.
 * A missing key, an unread capture, and a student's empty input stay separate.
 * Unavailable states are never rewritten as an empty array.
 */

export const FIELD_REFLECTION_AVAILABILITIES = [
  "present",
  "empty",
  "snapshot_key_absent",
  "export_omitted",
  "unavailable",
] as const;

export type FieldReflectionAvailability = (typeof FIELD_REFLECTION_AVAILABILITIES)[number];

export type CombinedFieldReflections = {
  availability: FieldReflectionAvailability;
  status: "saved" | "not_saved" | "unavailable";
  body: unknown[] | null;
  reason: string | null;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function reflectionTextOf(row: unknown): string {
  if (!isRecord(row)) return "";
  const text = row.reflection_text ?? row.reflectionText;
  return typeof text === "string" ? text : "";
}

export function reflectionKeyOf(row: unknown): string {
  if (!isRecord(row)) return "";
  const key = row.form2_field_key ?? row.form2FieldKey ?? row.fieldKey;
  return typeof key === "string" ? key : "";
}

export function reflectionIdOf(row: unknown): string {
  if (!isRecord(row)) return "";
  return typeof row.id === "string" ? row.id : "";
}

export function nonemptyReflectionCount(rows: unknown[]): number {
  return rows.filter((row) => reflectionTextOf(row).trim().length > 0).length;
}

export function unavailableFieldReflections(reason: string): CombinedFieldReflections {
  return {
    availability: "unavailable",
    status: "unavailable",
    body: null,
    reason,
  };
}

export function exportOmittedFieldReflections(): CombinedFieldReflections {
  return {
    availability: "export_omitted",
    status: "unavailable",
    body: null,
    reason: "書き出し処理で各項目の考察が資料に含まれていません。",
  };
}

export function snapshotKeyAbsentFieldReflections(): CombinedFieldReflections {
  return {
    availability: "snapshot_key_absent",
    status: "unavailable",
    body: null,
    reason: "提出snapshotに fieldReflections キーがありません。",
  };
}

export function classifyFieldReflectionRows(
  rows: unknown[],
  emptyReason = "提出snapshotに考察キーはありますが、考察本文はありません。",
): CombinedFieldReflections {
  if (nonemptyReflectionCount(rows) > 0) {
    return {
      availability: "present",
      status: "saved",
      body: rows,
      reason: null,
    };
  }
  return {
    availability: "empty",
    status: "not_saved",
    body: [],
    reason: emptyReason,
  };
}

export function classifySubmittedSnapshotReflections(
  snapshot: Record<string, unknown> | null,
  readError?: string | null,
): CombinedFieldReflections {
  if (readError) {
    return unavailableFieldReflections(readError);
  }
  if (!snapshot) {
    return unavailableFieldReflections("提出snapshotを読み込めませんでした。");
  }
  if (!Object.prototype.hasOwnProperty.call(snapshot, "fieldReflections")) {
    return snapshotKeyAbsentFieldReflections();
  }
  if (!Array.isArray(snapshot.fieldReflections)) {
    return unavailableFieldReflections("提出snapshotの fieldReflections を配列として読めませんでした。");
  }
  return classifyFieldReflectionRows(snapshot.fieldReflections);
}

export function classifyUnsubmittedCapturedReflections(input: {
  capturedRows?: unknown;
  addonRows?: unknown;
  captureHasColumn: boolean;
  readError?: string | null;
}): CombinedFieldReflections {
  if (input.readError) {
    return unavailableFieldReflections(input.readError);
  }
  if (Array.isArray(input.addonRows)) {
    return classifyFieldReflectionRows(
      input.addonRows,
      "追加取得時点で考察の保存行はありません。過去の取得時点や提出時点の情報ではありません。",
    );
  }
  if (input.captureHasColumn && Array.isArray(input.capturedRows)) {
    return classifyFieldReflectionRows(
      input.capturedRows,
      "取得資料に考察キーはありますが、考察本文はありません。",
    );
  }
  if (input.captureHasColumn && input.capturedRows == null) {
    return unavailableFieldReflections("取得済み資料の考察列が未取得です。追加取得が必要です。");
  }
  return unavailableFieldReflections("未提出者の取得資料に各項目の考察が含まれていません。追加取得が必要です。");
}

export function fieldReflectionsFromUnknown(value: unknown): CombinedFieldReflections {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (
      typeof record.availability === "string"
      && (FIELD_REFLECTION_AVAILABILITIES as readonly string[]).includes(record.availability)
    ) {
      const availability = record.availability as FieldReflectionAvailability;
      if (availability === "present" && Array.isArray(record.body)) {
        return classifyFieldReflectionRows(record.body);
      }
      if (availability === "empty") {
        return classifyFieldReflectionRows(
          Array.isArray(record.body) ? record.body : [],
          typeof record.reason === "string" && record.reason.trim()
            ? record.reason
            : undefined,
        );
      }
      if (availability === "snapshot_key_absent") return snapshotKeyAbsentFieldReflections();
      if (availability === "export_omitted") return exportOmittedFieldReflections();
      return unavailableFieldReflections(
        typeof record.reason === "string" && record.reason.trim()
          ? record.reason
          : "各項目の考察を取得できませんでした。",
      );
    }
  }
  if (Array.isArray(value)) {
    return classifyFieldReflectionRows(value);
  }
  return exportOmittedFieldReflections();
}
