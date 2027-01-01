import { CaseTable } from "@/components/cases/case-table";
import { PageHeader } from "@/components/layout/page-header";
import { type CasePipelineFilter } from "@/lib/auth/access";
import { canUseFilteredCaseTotals } from "@/lib/auth/constants";
import { parseCaseListQualityFilter } from "@/lib/case-list-filters";
import { loadViewerCaseBundle } from "@/lib/data/viewer-data";

export const dynamic = "force-dynamic";

function parsePipelineStatus(
  value: string | undefined,
  _qualityFilter: ReturnType<typeof parseCaseListQualityFilter>,
): CasePipelineFilter {
  if (value === "all" || value === "Active" || value === "Closed" || value === "Historical") {
    return value;
  }
  return "Active";
}

export default async function CasesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; filter?: string; status?: string }>;
}) {
  const { q, filter, status } = await searchParams;
  const qualityFilter = parseCaseListQualityFilter(filter);
  const { records, users, settings, goals, viewer, sessionUser } = await loadViewerCaseBundle();

  return (
    <>
      <PageHeader
        eyebrow="Case List"
        title={viewer.isAttorney ? "Your case pipeline" : "Active case pipeline"}
        description={
          viewer.isAttorney
            ? "Your assigned cases only. Score is Case Tracker Score (completeness + 90-day freshness). Disbursed cases from prior commission years are archived; active cases stay visible until disbursed."
            : "Sort and filter shared case records with tracker-specific forecasts, Case Tracker Score (completeness + freshness), missing info flags, and quick access to case detail."
        }
      />
      <CaseTable
        records={records}
        users={users}
        settings={settings}
        goals={goals}
        viewer={viewer}
        initialSearch={q?.trim() ?? ""}
        initialStatus={parsePipelineStatus(status, qualityFilter)}
        initialQualityFilter={qualityFilter}
        canUseFilteredTotals={canUseFilteredCaseTotals(sessionUser.email)}
      />
    </>
  );
}
