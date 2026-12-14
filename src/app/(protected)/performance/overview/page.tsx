import { redirect } from "next/navigation";
import { OverviewView } from "@/components/performance/overview-view";
import { requireSessionUser } from "@/lib/auth/session";
import {
  canViewFirmOverviewDetailTables,
  canViewPerformanceOverview,
} from "@/lib/performance/access";
import { getPerformanceAssumptions } from "@/lib/performance/assumptions";
import {
  buildJonFeeProjection,
  buildSignedPacingFromCount,
  countSignedCasesBySigningDate,
  intakeSignedInMonth,
  listIntakeSignedLeads,
  pendingSignedCases,
  signedCaseTargets,
} from "@/lib/performance/overview-data";
import { chicagoTodayYmd } from "@/lib/performance/weeks";
import {
  ATTORNEY_FEES_QUARTER_METRIC,
  calendarQuarterStartYmd,
  listPerformanceTargets,
  resolveTargetValue,
} from "@/lib/performance/targets";
import { chicagoDateParts } from "@/lib/performance/weeks";
import { loadViewerCaseBundle } from "@/lib/data/viewer-data";

export const dynamic = "force-dynamic";

export default async function PerformanceOverviewPage() {
  const sessionUser = await requireSessionUser();
  if (!canViewPerformanceOverview(sessionUser.role)) redirect("/performance/identify");

  const parts = chicagoDateParts();
  const quarter = Math.floor((parts.month - 1) / 3) + 1;
  const monthlyOnDate = `${parts.year}-${String(parts.month).padStart(2, "0")}-01`;
  const quarterlyOnDate = calendarQuarterStartYmd(parts.year, quarter);

  const [{ allRecords, records, users }, assumptions, targets] = await Promise.all([
    loadViewerCaseBundle(),
    getPerformanceAssumptions(),
    listPerformanceTargets(),
  ]);

  const monthlyGoal = resolveTargetValue({
    targets,
    metricKey: "signed_case",
    onDate: monthlyOnDate,
    periodGrain: "month",
  });
  const quarterlyFeeGoal = resolveTargetValue({
    targets,
    metricKey: ATTORNEY_FEES_QUARTER_METRIC,
    onDate: quarterlyOnDate,
    periodGrain: "quarter",
  });

  const usersById = new Map(users.map((u) => [u.id, u.name]));

  // Summary charts: always firm-wide (same numbers for every role).
  const today = chicagoTodayYmd();
  const intakeLeads = await listIntakeSignedLeads();
  const signedMtd = countSignedCasesBySigningDate(
    allRecords,
    intakeLeads,
    parts.year,
    parts.month,
    today,
  );
  const pending = pendingSignedCases(
    intakeSignedInMonth(intakeLeads, parts.year, parts.month, today),
    signedCaseTargets(allRecords),
  );
  const signed = buildSignedPacingFromCount(signedMtd + pending.length, monthlyGoal || 40);

  // Tables below: firm-wide for admins / Ryan / Lyliana; otherwise the viewer's cases.
  const tablesFirmWide = canViewFirmOverviewDetailTables(sessionUser.role);
  const tableRecords = tablesFirmWide ? allRecords : records;

  // One projection when tables are firm-wide; otherwise charts + tables need separate scans.
  const firmProjection = buildJonFeeProjection({
    records: allRecords,
    usersById,
    lagDays: assumptions.settlementToDisburseLagDays,
    quarterlyGoal: quarterlyFeeGoal,
  });
  const tableProjection = tablesFirmWide
    ? firmProjection
    : buildJonFeeProjection({
        records: tableRecords,
        usersById,
        lagDays: assumptions.settlementToDisburseLagDays,
        quarterlyGoal: quarterlyFeeGoal,
      });

  return (
    <OverviewView
      signed={signed}
      signedPending={pending}
      feeProjection={firmProjection.projection}
      settledUndisbursed={tableProjection.settledUndisbursed}
      expectedThisQuarter={tableProjection.expectedThisQuarter}
      tablesFirmWide={tablesFirmWide}
      agingTargetDays={assumptions.agingTargetDays}
      agingWarnDays={assumptions.agingWarnDays}
      quarterLabel={`${firmProjection.bounds.year} Q${firmProjection.bounds.quarter}`}
    />
  );
}
