import { NextResponse } from "next/server";
import { storeFinalCombinedAiRebuildLocallyAction } from "@/app/v2/actions/finalCombinedEvaluation";

export const dynamic = "force-dynamic";

const MILESTONE = "2b03f0ab-850a-4ff9-a104-4fd57f71e43a";

export async function GET() {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json({ ok: false, message: "not found" }, { status: 404 });
  }
  const result = await storeFinalCombinedAiRebuildLocallyAction(MILESTONE);
  return NextResponse.json(result);
}
