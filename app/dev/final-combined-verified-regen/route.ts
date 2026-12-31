import { NextResponse } from "next/server";
import { regenerateFinalCombinedAiVerifiedLocallyAction } from "@/app/v2/actions/finalCombinedEvaluation";

export const dynamic = "force-dynamic";

const MILESTONE = "2b03f0ab-850a-4ff9-a104-4fd57f71e43a";
const EXPORT_ID = "3ebb7aa9-8b52-45c4-8f9e-6bf88c98c2e2";

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ ok: false, message: "not found" }, { status: 404 });
  }
  const result = await regenerateFinalCombinedAiVerifiedLocallyAction(MILESTONE, EXPORT_ID);
  if (!result.ok) return NextResponse.json(result);
  return NextResponse.json({
    ok: true,
    exportId: result.exportId,
    count: result.count,
    promptVersion: result.promptVersion,
    materialVersion: result.materialVersion,
    materialFingerprint: result.materialFingerprint,
    productionWrite: false,
    studentBodiesReturned: false,
  });
}
