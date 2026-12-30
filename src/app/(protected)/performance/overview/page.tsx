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
  buildSignedPacingForMonth,
  countSignedCasesBySigningDate,
  intakeSignedInMonth,
  listIntakeSignedLeads,
  pendingSignedCases,
  signedCaseTargets,
} from "@/lib/performance/overview-data";
import {
  currentMonthPeriod,
  currentQuarterPeriod,
  monthEndYmd,
  monthLabel,
  monthStartYmd,
  overviewMonthOptions,
  overviewQuarterOptions,
  parseMonthKey,
  parseQuarterKey,
  quarterLabel,
  quarterStartYmd,
  throughYmdForMonth,
} from "@/lib/performance/overview-periods";
import {
  ATTORNEY_FEES_QUARTER_METRIC,
  listPerformanceTargets,
  resolveTargetValue,
} from "@/lib/performance/targets";
import { chicagoTodayYmd } from "@/lib/performance/weeks";
import { loadViewerCaseBundle } from "@/lib/data/viewer-data";

export const dynamic = "force-dynamic";

export default async function PerformanceOverviewPage({
  searchParams,
}: {
  searchParams?: Promise<{ month?: string | string[]; quarter?: string | string[] }>;
}) {
  const sessionUser = await requireSessionUser();
  if (!canViewPerformanceOverview(sessionUser.role)) redirect("/performance/identify");

  const params = searchParams ? await searchParams : {};
  const monthParam = Array.isArray(params.month) ? params.month[0] : params.month;
  const quarterParam = Array.isArray(params.quarter) ? params.quarter[0] : params.quarter;
  const today = chicagoTodayYmd();

  const [{ allRecords, records, users }, assumptions, targets] = await Promise.all([
    loadViewerCaseBundle(),
    getPerformanceAssumptions(),
    listPerformanceTargets(),
  ]);

  const monthOptions = overviewMonthOptions(today, targets);
  const quarterOptions = overviewQuarterOptions(today, targets);
  const currentMonth = currentMonthPeriod(today);
  const currentQuarter = currentQuarterPeriod(today);
  const requestedMonth = parseMonthKey(monthParam, currentMonth);
  const requestedQuarter = parseQuarterKey(quarterParam, currentQuarter);
  const month = monthOptions.some((option) => option.key === requestedMonth.key) ? requestedMonth : currentMonth;
  const quarter = quarterOptions.some((option) => option.key === requestedQuarter.key)
    ? requestedQuarter
    : currentQuarter;

  const monthlyGoal = resolveTargetValue({
    targets,
    metricKey: "signed_case",
    onDate: monthStartYmd(month.year, month.month),
    periodGrain: "month",
  });
  const quarterlyFeeGoal = resolveTargetValue({
    targets,
    metricKey: ATTORNEY_FEES_QUARTER_METRIC,
    onDate: quarterStartYmd(quarter.year, quarter.quarter),
    periodGrain: "quarter",
  });

  const usersById = new Map(users.map((u) => [u.id, u.name]));

  // Summary charts: always firm-wide (same numbers for every role).
  const intakeLeads = await listIntakeSignedLeads();
  const through = throughYmdForMonth(month, today);
  const monthStarted = today >= monthStartYmd(month.year, month.month);
  const signedMtd = monthStarted
    ? countSignedCasesBySigningDate(allRecords, intakeLeads, month.year, month.month, through)
    : 0;
  const pending = monthStarted
    ? pendingSignedCases(
        intakeSignedInMonth(intakeLeads, month.year, month.month, through),
        signedCaseTargets(allRecords),
      )
    : [];
  const signed = buildSignedPacingForMonth({
    signedMtd: signedMtd + pending.length,
    monthlyGoal: monthlyGoal || 40,
    year: month.year,
    month1to12: month.month,
    todayYmd: today,
  });

  // Tables below: firm-wide for admins / Ryan / Lyliana; otherwise the viewer's cases.
  const tablesFirmWide = canViewFirmOverviewDetailTables(sessionUser.role);
  const tableRecords = tablesFirmWide ? allRecords : records;

  // One projection when tables are firm-wide; otherwise charts + tables need separate scans.
  const firmProjection = buildJonFeeProjection({
    records: allRecords,
    usersById,
    lagDays: assumptions.settlementToDisburseLagDays,
    quarterlyGoal: quarterlyFeeGoal,
    year: quarter.year,
    quarter: quarter.quarter,
    todayYmd: today,
  });
  const tableProjection = tablesFirmWide
    ? firmProjection
    : buildJonFeeProjection({
        records: tableRecords,
        usersById,
        lagDays: assumptions.settlementToDisburseLagDays,
        quarterlyGoal: quarterlyFeeGoal,
        year: quarter.year,
        quarter: quarter.quarter,
        todayYmd: today,
      });

  const monthComplete = today > monthEndYmd(month.year, month.month);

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
      quarterLabel={quarterLabel(quarter)}
      monthKey={month.key}
      monthLabel={monthLabel(month)}
      monthComplete={monthComplete}
      quarterClosed={firmProjection.closed}
      monthOptions={monthOptions.map((option) => ({ value: option.key, label: monthLabel(option) }))}
      quarterOptions={quarterOptions.map((option) => ({ value: option.key, label: quarterLabel(option) }))}
      quarterKey={quarter.key}
    />
  );
}
