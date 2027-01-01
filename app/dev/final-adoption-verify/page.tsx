import { notFound } from "next/navigation";
import FinalAdoptionVerifyWorkspace from "@/components/v2/assessment/FinalAdoptionVerifyWorkspace";
import { isRelatedDiagramEvalDemoEnabled } from "@/lib/v2/relatedDiagram/evalDemo/evalDemoGuard";

export const dynamic = "force-dynamic";

export default function FinalAdoptionVerifyPage() {
  if (!isRelatedDiagramEvalDemoEnabled()) {
    notFound();
  }
  return <FinalAdoptionVerifyWorkspace />;
}
