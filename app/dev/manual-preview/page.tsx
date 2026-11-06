import { notFound } from "next/navigation";
import ManualViewer from "@/components/v2/manual/ManualViewer";
import { chaptersForAudience } from "@/lib/v2/manual/catalog";

export const dynamic = "force-dynamic";

/** DEV only. Used to verify guide scroll without touching production auth. */
export default function ManualPreviewPage() {
  if (process.env.NODE_ENV !== "development") {
    notFound();
  }
  return (
    <div
      data-manual-scroll-root="preview"
      className="h-dvh overflow-y-auto overscroll-contain"
      style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y" }}
    >
      <ManualViewer
        audience="student"
        chapters={chaptersForAudience("student")}
        backHref="/v2/login"
        backLabel="← ログイン"
      />
    </div>
  );
}
