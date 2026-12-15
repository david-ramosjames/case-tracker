import { StageSuggestionsPanel } from "@/components/dashboard/stage-suggestions-panel";
import { LivePulse } from "@/components/dashboard/live-pulse";
import { PageHeader } from "@/components/layout/page-header";
import { loadViewerCaseBundle } from "@/lib/data/viewer-data";

export const dynamic = "force-dynamic";

export default async function StageSuggestionsPage() {
  const { records, users, viewer } = await loadViewerCaseBundle();

  return (
    <>
      <PageHeader
        eyebrow="Workflow"
        title="Stage suggestions"
        description={
          viewer.isAttorney
            ? "Review new Slack developments on your cases as they arrive. Confirm or dismiss each suggestion."
            : "Filter by attorney and review new Slack developments as they arrive. Stages change only after confirmation."
        }
      />
      <LivePulse />
      <StageSuggestionsPanel records={records} users={users} viewer={viewer} showEmpty />
    </>
  );
}
