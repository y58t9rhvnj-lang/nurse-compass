import { notFound } from "next/navigation";
import RelatedDiagramEvalDemoWorkspace from "@/components/v2/relatedDiagram/RelatedDiagramEvalDemoWorkspace";
import { isRelatedDiagramEvalDemoEnabled } from "@/lib/v2/relatedDiagram/evalDemo/evalDemoGuard";

/**
 * Local confirmation of related-diagram submit → review → return.
 * Uses real editor / review / feedback components against in-memory data.
 * Production builds 404. Does not call Supabase.
 */
export const dynamic = "force-dynamic";

export default function RelatedDiagramEvalDemoPage() {
  if (!isRelatedDiagramEvalDemoEnabled()) {
    notFound();
  }
  return <RelatedDiagramEvalDemoWorkspace />;
}
