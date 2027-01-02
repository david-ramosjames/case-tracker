import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { AchievementCard, QuarterlyGoalChart } from "@/components/goals/goal-achievement-summary";
import { QuarterPerformanceTables } from "@/components/goals/quarter-performance-tables";
import { PersonSwitcher } from "@/components/performance/person-switcher";
import { PERSON_SWITCHER_ALL } from "@/lib/performance/person-switcher-all";
import { type ViewerContext } from "@/lib/auth/access";
import {
  getAttorneyCommissionQuarterRows,
  getAttorneyGoalProgress,
  getCurrentCommissionYearGoals,
  sum,
} from "@/lib/calculations";
import {
  formatCommissionYearPeriod,
  getCommissionYearStartMonthLabel,
} from "@/lib/commission-year";
import { getCurrentFirmOutperformGoal, isFirmOutperformGoal, partitionGoals } from "@/lib/firm-goals";
import { type AppUser, type AttorneyGoal, type CaseRecord } from "@/lib/types";
import { formatCurrency, percent } from "@/lib/utils";

export function GoalsView({
  records,
  goals,
  users,
  viewer,
  person,
}: {
  records: CaseRecord[];
  goals: AttorneyGoal[];
  users: AppUser[];
  viewer: ViewerContext;
  person?: string;
}) {
  const attorneyUsers = users.filter((user) => user.role === "attorney");
  const visibleAttorneyIds =
    viewer.isAttorney && viewer.contactId ? [viewer.contactId] : attorneyUsers.map((user) => user.id);

  const { attorneyGoals } = partitionGoals(goals);
  const scopedGoals = getCurrentCommissionYearGoals(attorneyGoals, visibleAttorneyIds);
  const scopedRecords =
    viewer.isAttorney && viewer.contactId
      ? records.filter((record) => record.shared.attorneyId === viewer.contactId)
      : records;

  const progress = getAttorneyGoalProgress(scopedRecords, attorneyGoals);
  const firmOutperformGoal = getCurrentFirmOutperformGoal(goals);
  const scopedProgress = progress.filter((item) =>
    scopedGoals.some((goal) => goal.attorneyId === item.goal.attorneyId && goal.year === item.goal.year),
  );
  const showFirmCombined =
    !viewer.isAttorney && (firmOutperformGoal != null || scopedProgress.length > 1);
  const attorneyGrossGoal = sum(scopedGoals.map((goal) => goal.annualGrossGoal));
  const attorneyFeesGoal = sum(scopedGoals.map((goal) => goal.annualRjlFeesGoal));

  const firmTotals = {
    annualGrossGoal: attorneyGrossGoal + (firmOutperformGoal?.annualGrossGoal ?? 0),
    annualRjlFeesGoal: attorneyFeesGoal + (firmOutperformGoal?.annualRjlFeesGoal ?? 0),
    grossDisbursed: sum(scopedProgress.map((item) => item.actualGrossDisbursed)),
    disbursedFees: sum(scopedProgress.map((item) => item.actualDisbursedFees)),
    yearElapsed:
      scopedProgress.length > 0
        ? scopedProgress.reduce((total, item) => total + item.yearElapsed, 0) / scopedProgress.length
        : 0,
  };
  const firmGrossProgress =
    firmTotals.annualGrossGoal > 0 ? (firmTotals.grossDisbursed / firmTotals.annualGrossGoal) * 100 : 0;
  const firmFeeProgress =
    firmTotals.annualRjlFeesGoal > 0 ? (firmTotals.disbursedFees / firmTotals.annualRjlFeesGoal) * 100 : 0;
  const firmPace = firmGrossProgress >= firmTotals.yearElapsed ? "ahead" : "behind";
  const firmGoalYear = firmOutperformGoal?.year ?? scopedGoals[0]?.year;
  const attorneysWithGoals = scopedProgress
    .map((item) => users.find((user) => user.id === item.goal.attorneyId))
    .filter((user): user is AppUser => Boolean(user))
    .sort((a, b) => a.name.localeCompare(b.name));
  const canFilterPeople = !viewer.isAttorney && attorneysWithGoals.length > 1;
  const viewingAll = canFilterPeople && person === PERSON_SWITCHER_ALL;
  const selectedAttorney =
    attorneysWithGoals.find((attorney) => attorney.id === person) ?? attorneysWithGoals[0] ?? null;
  const visibleProgress =
    canFilterPeople && !viewingAll && selectedAttorney
      ? scopedProgress.filter((item) => item.goal.attorneyId === selectedAttorney.id)
      : scopedProgress;

  return (
    <div className="space-y-10">
      {canFilterPeople ? (
        <PersonSwitcher
          people={attorneysWithGoals}
          selectedId={selectedAttorney?.id ?? null}
          basePath="/goals"
          label="Attorney"
          includeAll
          allSelected={viewingAll}
        />
      ) : null}
      {showFirmCombined ? (
        <section className="space-y-4">
          <Card>
            <CardHeader>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <CardTitle>
                    {firmOutperformGoal ? "Total Firm (attorney + outperform)" : "Firm overall"}
                  </CardTitle>
                  <CardDescription>
                    {firmOutperformGoal
                      ? `Combined attorney targets plus Outperform for the ${firmGoalYear} commission year. Actuals sum each attorney's disbursements in their commission year.`
                      : `Combined totals across ${scopedProgress.length} attorneys for the current commission year.`}
                  </CardDescription>
                </div>
                <Badge variant={firmPace === "ahead" ? "success" : "warning"}>
                  {firmPace === "ahead" ? "Ahead" : "Behind"}
                </Badge>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <AchievementCard
                  label="Gross disbursements"
                  achievedPercent={firmGrossProgress}
                  actual={firmTotals.grossDisbursed}
                  goal={firmTotals.annualGrossGoal}
                />
                <AchievementCard
                  label="RJL attorney fees"
                  achievedPercent={firmFeeProgress}
                  actual={firmTotals.disbursedFees}
                  goal={firmTotals.annualRjlFeesGoal}
                />
                <GoalStat label="Year elapsed" value={percent(firmTotals.yearElapsed)} />
              </div>
            </CardContent>
          </Card>
        </section>
      ) : null}

      {scopedProgress.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{viewer.isAttorney ? "No goals set for you yet" : "No attorney goals for the current commission year"}</CardTitle>
            <CardDescription>
              {viewer.isAttorney
                ? "Ask an admin to add your fee goals in Settings → Attorney goals. Until then, this page stays empty so you do not see another attorney’s targets."
                : "Add goals in Settings → Attorney goals for each attorney’s current commission year."}
            </CardDescription>
          </CardHeader>
        </Card>
      ) : null}

      {visibleProgress.map((item) => {
        if (isFirmOutperformGoal(item.goal)) return null;
        const attorney = users.find((user) => user.id === item.goal.attorneyId);
        const attorneyRecords = scopedRecords.filter((record) => record.shared.attorneyId === item.goal.attorneyId);
        const commissionPeriod = formatCommissionYearPeriod(item.goal.year, item.goal.commissionYearStartMonth);
        const startMonthLabel = getCommissionYearStartMonthLabel(item.goal.commissionYearStartMonth);
        const grossRows = getAttorneyCommissionQuarterRows(attorneyRecords, item.goal, "gross");
        const feeRows = getAttorneyCommissionQuarterRows(attorneyRecords, item.goal, "fees");

        return (
          <section key={item.goal.id} className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <CardTitle>{attorney?.name ?? "Attorney"}</CardTitle>
                    <CardDescription>
                      {item.goal.year} commission year · {commissionPeriod} · starts {startMonthLabel}
                      {" · "}
                      Actuals count disbursements in the commission year for each attorney only.
                    </CardDescription>
                  </div>
                  <Badge variant={item.pace === "ahead" ? "success" : "warning"}>
                    {item.pace === "ahead" ? "Ahead" : "Behind"} pace
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <AchievementCard
                    label="Gross disbursements"
                    achievedPercent={item.annualProgress}
                    actual={item.actualGrossDisbursed}
                    goal={item.goal.annualGrossGoal}
                  />
                  <AchievementCard
                    label="RJL attorney fees"
                    achievedPercent={item.feeProgress}
                    actual={item.actualDisbursedFees}
                    goal={item.goal.annualRjlFeesGoal}
                  />
                  <GoalStat
                    label="Commission threshold"
                    value={item.thresholdMet ? "Met" : formatCurrency(item.goal.commissionThreshold)}
                  />
                  <GoalStat label="Year elapsed" value={percent(item.yearElapsed)} />
                </div>

                <div className="grid gap-4 xl:grid-cols-2">
                  <QuarterlyGoalChart title="Gross disbursements by quarter" rows={grossRows} />
                  <QuarterlyGoalChart title="RJL attorney fees by quarter" rows={feeRows} />
                </div>
              </CardContent>
            </Card>

            <QuarterPerformanceTables
              grossRows={grossRows}
              feeRows={feeRows}
              description={`${commissionPeriod} — CY Q1–Q4 are three-month periods from ${startMonthLabel}, not calendar quarters.`}
            />
          </section>
        );
      })}
    </div>
  );
}

function GoalStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-white p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tracking-tight text-navy-950">{value}</p>
    </div>
  );
}
